import {
  waitForEvenAppBridge,
  TextContainerProperty,
  CreateStartUpPageContainer,
  RebuildPageContainer,
  TextContainerUpgrade,
  OsEventTypeList,
} from '@evenrealities/even_hub_sdk'
import { api, backendBase } from './api'
import { MOCK_INBOX, MOCK_MEETING, fit } from './data'
import {
  loadDisplay, saveDisplay, resetDisplay, displayFromHash, displaySettings,
  ruleChar, markerPair, glowColors, frameProps, px, paceWords,
} from './display'

// Width budgets scale with the print setting (large print = fewer chars/line).
const fitPx = (s: string, n = 200): string => fit(s, px(n))

// ---------- Companion (phone WebView) helpers — not on glasses ----------
function wireCompanion() {
  // Companion listeners are UI wiring: register exactly once even across
  // hot-reloads, or one click would fire N handlers (phantom double input).
  const w = window as unknown as { __wbWired?: boolean }
  if (w.__wbWired) return
  w.__wbWired = true
  const pingBtn = document.getElementById('pingBtn')
  const pingOut = document.getElementById('pingOut')
  pingBtn?.addEventListener('click', async () => {
    try {
      const r = await fetch(`${backendBase()}/health`)
      const j = await r.json()
      if (pingOut) pingOut.textContent = `OK: ${JSON.stringify(j)}`
    } catch (e) {
      if (pingOut) pingOut.textContent = `Unreachable — using mock data. Start: npm run server (${String(e)})`
    }
  })
  document.getElementById('pairBtn')?.addEventListener('click', () => {
    const code = (document.getElementById('pairCode') as HTMLInputElement)?.value ?? ''
    localStorage.setItem('g2_pair', code)
    alert(code.trim().length >= 4 ? `Paired as ${code}` : 'Enter any demo code (e.g. DEMO-1234)')
  })
  document.getElementById('askBtn')?.addEventListener('click', async () => {
    const q = (document.getElementById('q') as HTMLInputElement)?.value ?? ''
    const box = document.getElementById('answer')
    if (!q.trim() || !box) return
    box.textContent = 'Asking…'
    const res = await api.agent(q)
    const text = (res as { text: string }).text
    box.textContent = text
    ;(window as unknown as { __wbAsk?: (r: unknown) => void }).__wbAsk?.({ q, answer: text, citation: null })
  })
  document.getElementById('vqBtn')?.addEventListener('click', async () => {
    const q = (document.getElementById('vq') as HTMLInputElement)?.value ?? ''
    const box = document.getElementById('vqOut')
    if (!q.trim() || !box) return
    box.textContent = 'Thinking…'
    try {
      const r = await fetch(`${backendBase()}/api/voice/answer?thread=phone-test`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: q }),
      })
      const j = await r.json()
      box.textContent = `Heard: ${j.transcript} → ${j.answer}`
      const wb = window as unknown as {
        __wbAsk?: (r: unknown) => void
        __wbCatchup?: (items: unknown[], allMail: unknown[]) => void
        __wbDetail?: (item: unknown) => void
        __wbCaptured?: (r: unknown) => void
      }
      if ((j.type === 'digest' || j.type === 'collection' || j.type === 'related') && Array.isArray(j.items)) {
        wb.__wbCatchup?.(j.items, j.allItems || j.items)
        if (j.title) { collectionTitle = String(j.title); schedulePush() }
      } else if (j.type === 'detail' && j.item) wb.__wbDetail?.(j.item)
      else if (Array.isArray(j.staged) && j.staged.length) wb.__wbCaptured?.(j)
      else if (j.answer) wb.__wbAsk?.({ q: j.transcript || q, answer: j.answer, citation: j.citation || (j.hits && j.hits[0]) || null })
    } catch (e) {
      box.textContent = `Offline — mock only (${String(e).slice(0, 60)})`
    }
  })
  async function loadFocus() {
    const out = document.getElementById('focusOut')
    try {
      const r = await fetch(`${backendBase()}/api/focus`).then((x) => x.json())
      if (out) out.textContent = `People: ${(r.vip || []).join(', ') || 'none'} · Words: ${(r.keywords || []).join(', ') || 'none'} · Quiet ${r.quiet ? 'on' : 'off'}`
      const q = document.getElementById('focusQuiet')
      if (q) q.textContent = r.quiet ? 'Quiet: ON' : 'Quiet: focus only'
    } catch {
      if (out) out.textContent = 'Focus rules offline. Start the backend.'
    }
  }
  void loadFocus()
  document.getElementById('focusAdd')?.addEventListener('click', async () => {
    const type = (document.getElementById('focusType') as HTMLSelectElement)?.value || 'keyword'
    const value = (document.getElementById('focusValue') as HTMLInputElement)?.value || ''
    if (!value.trim()) return
    await fetch(`${backendBase()}/api/focus`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, value }),
    }).catch(() => null)
    await loadFocus()
  })
  document.getElementById('focusQuiet')?.addEventListener('click', async () => {
    try {
      const cur = await fetch(`${backendBase()}/api/focus`).then((x) => x.json())
      await fetch(`${backendBase()}/api/focus`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quiet: !cur.quiet }),
      })
    } catch { /* offline */ }
    await loadFocus()
  })
  document.getElementById('loopBtn')?.addEventListener('click', async () => {
    const person = (document.getElementById('loopPerson') as HTMLInputElement)?.value || ''
    const dueText = (document.getElementById('loopDue') as HTMLSelectElement)?.value || ''
    const box = document.getElementById('loopOut')
    if (!person.trim() || !box) return
    box.textContent = 'Tracking...'
    try {
      const r = await fetch(`${backendBase()}/api/loops/remind`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ person, dueText }),
      }).then((x) => x.json())
      box.textContent = `Reminder set for ${r.loop?.who || person}: ${r.loop?.topic || ''} · ${r.loop?.dueLabel || dueText || '48h'}`
    } catch (e) {
      box.textContent = `Offline - start backend (${String(e).slice(0, 50)})`
    }
  })

  document.getElementById('outcomeBtn')?.addEventListener('click', async () => {
    const text = (document.getElementById('outcomeText') as HTMLInputElement)?.value || ''
    const box = document.getElementById('outcomeOut')
    if (!text.trim() || !box) return
    box.textContent = 'Staging...'
    try {
      const r = await fetch(`${backendBase()}/api/outcome`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      }).then((x) => x.json())
      box.textContent = `Staged task + follow-up: ${r.parsed?.taskTitle || text}`
      ;(window as unknown as { __wbCaptured?: (r: unknown) => void }).__wbCaptured?.(r)
    } catch (e) {
      box.textContent = `Offline - start backend (${String(e).slice(0, 50)})`
    }
  })

  document.getElementById('digestBtn')?.addEventListener('click', async () => {
    const box = document.getElementById('digestOut')
    if (!box) return
    box.textContent = 'Summarizing...'
    try {
      const r = await fetch(`${backendBase()}/api/catchup`).then((x) => x.json())
      box.textContent = `${r.text} ${(r.items || []).map((i: { sourceLabel?: string; topic: string }, n: number) => `${n + 1}. ${i.sourceLabel || 'Mail'}: ${i.topic}`).join(' · ')}`
      ;(window as unknown as { __wbCatchup?: (items: unknown[], allMail: unknown[]) => void }).__wbCatchup?.(r.items || [], r.allMail || [])
    } catch (e) {
      box.textContent = `Offline - start backend (${String(e).slice(0, 50)})`
    }
  })
  document.getElementById('detailBtn')?.addEventListener('click', async () => {
    const target = (document.getElementById('detailTarget') as HTMLInputElement)?.value || ''
    const box = document.getElementById('digestOut')
    if (!target.trim() || !box) return
    box.textContent = 'Opening detail...'
    try {
      const r = await fetch(`${backendBase()}/api/voice/answer?thread=phone-detail`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: `Tell me more about ${target}` }),
      }).then((x) => x.json())
      box.textContent = r.answer || 'Nothing found.'
      if (r.item) (window as unknown as { __wbDetail?: (item: unknown) => void }).__wbDetail?.(r.item)
    } catch (e) {
      box.textContent = `Offline - start backend (${String(e).slice(0, 50)})`
    }
  })

  async function pushCollection(url: string, label: string) {
    const box = document.getElementById('viewsOut')
    if (box) box.textContent = `Loading ${label}...`
    try {
      const r = await fetch(`${backendBase()}${url}`).then((x) => x.json())
      if (box) box.textContent = r.text || `${label}: ${r.items?.length || 0} items`
      if (Array.isArray(r.items) && r.items.length) {
        missed = r.items
        missedAll = r.allItems || r.items
        collectionTitle = String(r.title || label)
        showUpdates = false
        summaryIdx = 0
        triageDone = 0
        detailItem = null
        detailPage = 0
        view = 'inbox'
        schedulePush()
      }
    } catch (e) {
      if (box) box.textContent = `Offline - start backend (${String(e).slice(0, 50)})`
    }
  }
  document.getElementById('personBtn')?.addEventListener('click', () => {
    const name = (document.getElementById('personName') as HTMLInputElement)?.value || ''
    if (name.trim()) void pushCollection(`/api/views/person?name=${encodeURIComponent(name.trim())}`, `From ${name.trim()}`)
  })
  document.getElementById('calViewBtn')?.addEventListener('click', () => void pushCollection('/api/views/calendar', 'Calendar'))
  document.getElementById('notionViewBtn')?.addEventListener('click', () => void pushCollection('/api/views/notion', 'Notion'))
  document.getElementById('slackViewBtn')?.addEventListener('click', () => void pushCollection('/api/views/slack', 'Slack'))
  document.getElementById('relViewBtn')?.addEventListener('click', () => {
    const cur = detailItem || displayMissed()[summaryIdx % Math.max(1, displayMissed().length)]
    if (cur) void pushCollection(`/api/views/related?id=${encodeURIComponent(cur.id)}`, 'Links')
  })
  document.getElementById('researchBtn')?.addEventListener('click', () => {
    const q = (document.getElementById('researchQ') as HTMLInputElement)?.value || ''
    if (q.trim()) void pushCollection(`/api/views/research?q=${encodeURIComponent(q.trim())}`, `Research ${q.trim()}`)
  })

  document.querySelectorAll('[data-disp]').forEach((el) => {
    el.addEventListener('click', () => {
      const [k, v] = String((el as HTMLElement).dataset.disp || '').split(':')
      const box = document.getElementById('dispOut')
      if (!k || !v) return
      try {
        ;(window as unknown as { __wbDisplay?: (next: Record<string, string>) => void }).__wbDisplay?.({ [k]: v })
        if (box) box.textContent = `Display: ${k} = ${v} — look at the glasses.`
      } catch {
        if (box) box.textContent = 'Display change failed — reload the app.'
      }
    })
  })

  async function simAct(path: 'approve' | 'reject' | 'snap') {
    const box = document.getElementById('simOut')
    try {
      if (path === 'snap') {
        const s = await fetch(`${backendBase()}/api/snapshot`).then((r) => r.json())
        if (box) box.textContent = `${s.fresh ? 'fresh' : 'stale'} ${s.at || ''} · ${s.digest || ''} · queue ${s.queue ?? 0}`
        return
      }
      const q = await fetch(`${backendBase()}/api/queue`).then((r) => r.json())
      const top = (q.pending || [])[0]
      if (!top) {
        if (box) box.textContent = 'Queue empty — rules stage items on snapshot refresh.'
        return
      }
      const done = await fetch(`${backendBase()}/api/queue/${top.id}/${path}`, { method: 'POST' }).then((r) => r.json())
      if (box) box.textContent = `${path}d ${top.kind}: ${JSON.stringify(done.result || done.status || '').slice(0, 120)}`
    } catch (e) {
      if (box) box.textContent = `Offline — start server: npm run server (${String(e).slice(0, 50)})`
    }
  }
  document.getElementById('simApprove')?.addEventListener('click', () => void simAct('approve'))
  document.getElementById('simReject')?.addEventListener('click', () => void simAct('reject'))
  document.getElementById('simSnap')?.addEventListener('click', () => void simAct('snap'))
}
wireCompanion()

// ---------- Glasses state ----------
// Six jobs, one flow: ASK (streamed answers) -> BRIEF (the glance) ->
// MEET (this meeting) -> CHASE (who owes you) -> INBOX (one message +
// its rule) -> ACT (say it, see what's staged). Modal states
// (actions/detail/review/receipt/captured) keep their parent card's dot.
// Swipe moves (cards/options), Press picks the > default, Double-press exits,
// Long-press jumps to ACT (hold-to-talk).
type View = 'ask' | 'brief' | 'meet' | 'chase' | 'loopActions' | 'inbox' | 'detail' | 'review' | 'receipt' | 'act' | 'captured'
const flow: View[] = ['ask', 'brief', 'meet', 'chase', 'inbox', 'act']
let view: View = 'brief'
let briefIdx = 0
// ASK: the answer streams in word by word at the reader's pace.
// Full text is kept; the card shows the tail so slow readers land on fresh words.
let askQ = ''
let askFull = ''
let askWords: string[] = []
let askShown = 0
let askStreaming = false
let askCitation: { source?: string; title?: string } | null = null
let itemIdx = 0
let loopIdx = 0
let loopOption = 0
let summaryIdx = 0
let detailOption = 0
let askIdx = 0
let triageDone = 0
let lastAction = ''
let digest = ''
let capturedIds: string[] = []
let capturedText = ''
let capturedDone = false
let micFrames = 0
// Voice query buffer: raw PCM frames collected while on ACT.
let pcmChunks: Uint8Array[] = []
let pcmBytes = 0
let voiceBusy = false
const PCM_CAP = 160000 // ~5s @ 16kHz mono 16-bit

let meeting = MOCK_MEETING
let inbox = MOCK_INBOX
let queueN = 0

type QueueItem = {
  id: string
  kind: string
  why?: string
  payload?: Record<string, string>
}
let queueItems: QueueItem[] = []

type LoopItem = {
  id: string; who: string; topic: string; ageDays?: number; kind?: string; draft: string
  source?: string; dueLabel?: string; state?: string; level?: number; dueAt?: number
}
let loops: LoopItem[] = []
let contextPack: { goal: string; lastDecision: string; openLoop: string; sources?: { source?: string; title?: string }[] } | null = null

type MissedItem = { id: string; who: string; topic: string; summary: string; ask: string; category: string; draft: string; date?: string; body?: string; important?: boolean; reason?: string; kind?: string; sourceLabel?: string }
let missed: MissedItem[] = []
let missedAll: MissedItem[] = []
let showUpdates = false
let detailItem: MissedItem | null = null
// Voice-named collections ("From Jane", "Slack", "Links") reuse the
// Catch up cards: the title says which template is showing.
let collectionTitle = ''
// Detail is two pages (watch-style): read first, then the draft + actions.
let detailPage: 0 | 1 = 0

// Review -> hold -> receipt. Nothing leaves without a visible countdown.
type Receipt = {
  phase: 'sending' | 'held' | 'sent' | 'dry' | 'undone' | 'failed'
  to: string
  subject: string
  holdMs: number
  startedAt: number
  note?: string
}
let reviewItem: QueueItem | null = null
let reviewParent: 'detail' | 'loopActions' = 'detail'
let receipt: Receipt | null = null
let lastHeard = ''
let offline = false
let lastSyncAt = ''
let srcLive: boolean | null = null // true = all sources live, false = sample data, null = unknown yet
function allLive(l: unknown): boolean | null {
  if (!l || typeof l !== 'object') return null
  const o = l as Record<string, unknown>
  if (!('calendar' in o) && !('gmail' in o) && !('notion' in o)) return null
  return Boolean(o.calendar && o.gmail && o.notion)
}
const HOLD_MS_DEFAULT = 15000

function displayMissed(): MissedItem[] {
  return showUpdates ? missedAll : missed
}

async function fetchQueue(): Promise<QueueItem[]> {
  try {
    const r = await fetch(`${backendBase()}/api/queue`, { signal: AbortSignal.timeout(8000) }).then((x) => x.json())
    return (r.pending || []) as QueueItem[]
  } catch {
    return []
  }
}

async function refresh() {
  let reachable = false
  try {
    // Snapshot-first: precomputed glance renders instantly; live refresh behind.
    const s = await fetch(`${backendBase()}/api/snapshot`).then((r) => r.json()).catch(() => null)
    let snapshotMails = false
    let snapshotCatchup = false
    if (s) {
      reachable = true
      if (s.at) lastSyncAt = hhmm(s.at)
      if (s.live !== undefined) srcLive = allLive(s.live)
    }
    if (s?.meeting || (s?.mails && s.mails.length)) {
      if (s.meeting) meeting = s.meeting
      if (s.mails?.length) { inbox = s.mails; snapshotMails = true }
      if (s.loops) loops = s.loops
      // Never clobber an open voice-named collection with the default feed.
      if (!collectionTitle) {
        if (s.mailDigest) missed = s.mailDigest
        if (s.mailDigestAll) missedAll = s.mailDigestAll
        if (s.catchupItems?.length) { missed = s.catchupItems; snapshotCatchup = true }
        triageDone = 0
      }
      if (s.context) contextPack = s.context
      if (s.digest) digest = String(s.digest)
      schedulePush()
    }
    const [b, m] = await Promise.all([
      api.brief().catch(() => null),
      api.inbox().catch(() => null),
    ])
    if (b) reachable = true
    if ((b as { meeting: typeof meeting } | null)?.meeting) meeting = (b as { meeting: typeof meeting }).meeting
    if (!snapshotMails && (m as { mails: typeof inbox } | null)?.mails) inbox = (m as { mails: typeof inbox }).mails
    if (!contextPack || !loops.length || !snapshotCatchup) {
      const [lp, cx, cu] = await Promise.all([
        fetch(`${backendBase()}/api/loops`).then((r) => r.json()).catch(() => null),
        fetch(`${backendBase()}/api/meeting/context`).then((r) => r.json()).catch(() => null),
        fetch(`${backendBase()}/api/catchup`).then((r) => r.json()).catch(() => null),
      ])
      if (lp?.loops) loops = lp.loops
      if (cx?.context) contextPack = cx.context
      // Provenance comes from the snapshot (the audited 15-min pass) only:
      // a single flaky 30s poll must not strobe LIVE<->SAMPLE on the rail.
      if (!collectionTitle && cu?.items) {
        missed = cu.items
        missedAll = [...(cu.allMail || []), ...cu.items.filter((i: MissedItem) => i.kind && i.kind !== 'mail')]
        triageDone = 0
      }
    }
    if (reachable) {
      queueItems = await fetchQueue()
      queueN = queueItems.length
    }
  } catch { /* mocks already set */ }
  offline = !reachable
}

const VIEW_LABEL: Record<View, string> = {
  ask: 'Ask', brief: 'Brief', meet: 'Meet', chase: 'Chase', loopActions: 'Actions',
  inbox: 'Inbox', detail: 'Detail', review: 'Review', receipt: 'Receipt',
  act: 'Act', captured: 'Captured',
}
function viewLabel(): string {
  return VIEW_LABEL[view]
}

// Position markers: filled = current main card. Number + name always pair
// with the dots, so position is never carried by shape alone.
// Modals keep their parent card's dot (Actions<-Chase, Detail<-Inbox, send<-Act).
function parentFlowIdx(): number {
  if (view === 'loopActions') return flow.indexOf('chase')
  if (view === 'detail') return flow.indexOf('inbox')
  if (view === 'review' || view === 'receipt' || view === 'captured') return flow.indexOf('act')
  return Math.max(0, flow.indexOf(view))
}
function headerText(): string {
  const idx = parentFlowIdx()
  const [on, off] = markerPair()
  const dots = flow.map((_, i) => (i === idx ? on : off)).join('')
  const label = view === 'loopActions' ? 'CHASE > ACTIONS'
    : view === 'detail' ? (detailPage === 0 ? 'INBOX > STORY' : 'INBOX > DRAFT')
    : view === 'review' ? 'ACT > REVIEW'
    : view === 'receipt' ? (receipt?.phase === 'held' && Date.now() < receipt.startedAt + receipt.holdMs ? 'ACT > HOLD' : 'ACT > RECEIPT')
    : view === 'captured' ? 'ACT > STAGED'
    : viewLabel().toUpperCase()
  return `${offline ? 'OFF ' : ''}${idx + 1}/${flow.length} ${label} ${dots}`
}

// Accessible markup for a text-only green display:
//   >  = the one action ▲ will run
//   ●○ = position, always paired with a number such as 1/4
//   ─  = section divider
//   ▲/▼ = always paired with the words Yes/More, never icon-only.
// Keep body lines short and front-load the important word.
function rule(n = 26): string {
  return ruleChar().repeat(Math.max(1, px(n)))
}

function plain(s: string): string {
  return String(s || '')
    .replace(/[\u034F\u200B-\u200F\uFEFF]/g, '') // invisible/format chars the firmware font lacks (U+034F etc. warn in LVGL)
    .replace(/\*\*/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

// Wrap to N lines at a character budget — the G2 font is close enough to
// fixed-width that a character count is a reliable width proxy.
function wrapText(s: string, w: number, maxLines: number): string {
  const width = px(w)
  const words = plain(s).split(' ').filter(Boolean)
  const out: string[] = []
  let line = ''
  for (const w of words) {
    const next = line ? `${line} ${w}` : w
    if (next.length > width && line) {
      out.push(line)
      line = w
      if (out.length >= maxLines) break
    } else line = next
  }
  if (line && out.length < maxLines) out.push(line)
  return out.join('\n')
}

function hhmm(iso?: string | null): string {
  if (!iso) return 'unknown'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? 'unknown' : d.toTimeString().slice(0, 5)
}

function holdSeconds(): number {
  if (!receipt || receipt.phase !== 'held') return 0
  return Math.max(0, Math.ceil((receipt.startedAt + receipt.holdMs - Date.now()) / 1000))
}

function describeQueue(item?: QueueItem): string {
  if (!item) return 'Nothing waiting'
  const p = item.payload || {}
  if (item.kind === 'reply') return `Reply to ${plain(p.to || p.from || 'mail')}`
  if (item.kind === 'task') return `Task: ${plain(p.title || p.text || 'Follow up')}`
  if (item.kind === 'move') return `Move: ${plain(p.meeting || p.title || 'meeting')}`
  if (item.kind === 'event') return `Event: ${plain(p.title || 'New event')}`
  return plain(item.kind)
}

const LOOP_OPTIONS = ['Draft a nudge', 'Snooze 1 day', 'Done', 'Not waiting'] as const
const DETAIL_OPTIONS = ['Draft reply', 'See related', 'Snooze 1 day', 'Done', 'Back'] as const
const CAL_OPTIONS = ['Prep task', 'See related', 'Move +15m', 'Back'] as const
const NOTE_OPTIONS = ['Make task', 'See related', 'Back'] as const
const SLACK_OPTIONS = ['See related', 'Snooze 1 day', 'Done', 'Back'] as const
function detailOptions(item?: MissedItem | null): readonly string[] {
  if (item?.kind === 'calendar') return CAL_OPTIONS
  if (item?.kind === 'notion') return NOTE_OPTIONS
  if (item?.kind === 'slack') return SLACK_OPTIONS
  return DETAIL_OPTIONS
}

function optionList(options: readonly string[], selected: number): string {
  return options.map((o, i) => `${i === selected ? '>' : ' '} ${o}`).join('\n')
}

// Right rail: the same glance on every card — next meeting, the three
// counts, what's staged, sync age. Six short lines; plain words only.
// The left pane never repeats these numbers.
function railCounts(): { waitingFor: number; youOwe: number; tasks: number } {
  return {
    waitingFor: loops.filter((l) => l.source === 'sent-no-reply').length,
    youOwe: loops.filter((l) => l.source === 'inbound-ask' || l.source === 'user').length,
    tasks: queueItems.filter((q) => q.kind === 'task').length + loops.filter((l) => l.source === 'commitment').length,
  }
}
function railWhen(): string {
  const mins = (meeting as { minutesTo?: number | null }).minutesTo
  if (typeof mins !== 'number') return plain(meeting.time || '--:--')
  if (mins > 60) return `IN ${Math.floor(mins / 60)}H ${mins % 60}M`
  if (mins > 0) return `IN ${mins}M`
  return 'NOW'
}

// The glance, ranked: next meeting, top loop, top important mail.
// The swipe cursor picks one; the rail previews it; press opens it.
type BriefItem =
  | { kind: 'meeting' }
  | { kind: 'loop'; loop: LoopItem }
  | { kind: 'mail'; item: MissedItem }
export function briefItems(): BriefItem[] {
  const out: BriefItem[] = []
  if (meeting) out.push({ kind: 'meeting' })
  const due = loops.find((l) => l.state === 'due' || l.state === 'final' || (l.dueAt && l.dueAt <= Date.now()))
  if (due) out.push({ kind: 'loop', loop: due })
  else if (loops[0]) out.push({ kind: 'loop', loop: loops[0] })
  const topMail = (showUpdates ? missedAll : missed).filter((i) => i.kind === 'mail' || !i.kind)[0]
  if (topMail) out.push({ kind: 'mail', item: topMail })
  return out.slice(0, 3)
}

function briefLine(b: BriefItem): string {
  if (b.kind === 'meeting') return `MTG ${plain(meeting.time || '')} ${plain(meeting.title)}`
  if (b.kind === 'loop') return `CHASE ${plain(b.loop.who)}: ${plain(b.loop.topic)}`
  return `MAIL ${plain(b.item.who)}: ${plain(b.item.topic)}`
}

function railPreview(): string {
  const list = briefItems()
  const b = list[Math.min(briefIdx, Math.max(0, list.length - 1))]
  if (!b) return 'All caught up\nNothing due'
  if (b.kind === 'meeting') {
    return (
      `${fitPx(railWhen(), 15)}\n` +
      `${fitPx(plain(meeting.title), 15)}\n` +
      `${fitPx('with ' + plain(meeting.with), 15)}\n` +
      `${fitPx(plain(meeting.note || 'ready'), 15)}`
    )
  }
  if (b.kind === 'loop') {
    const l = b.loop
    return (
      `VIA Gmail\n` +
      `${fitPx(plain(l.who), 15)}\n` +
      `${fitPx(plain(l.topic), 15)}\n` +
      `${fitPx(plain(l.draft), 15)}`
    )
  }
  const m = b.item
  return (
    `${fitPx(plain(m.sourceLabel || 'Mail'), 15)}\n` +
    `${fitPx(plain(m.who), 15)}\n` +
    `${fitPx(plain(m.topic), 15)}\n` +
    `${fitPx(plain(m.reason || m.ask), 15)}`
  )
}

function renderRail(): string {
  const c = railCounts()
  const liveLine = offline ? 'OFFLINE' : srcLive === true ? `LIVE ${lastSyncAt || '--:--'}` : srcLive === false ? 'SAMPLE' : `SYNC ${lastSyncAt || '--:--'}`
  // Every card except Brief shows the steady dashboard; Brief's rail
  // previews the cursor item instead (tap nothing — swipe moves it).
  if (view === 'brief' && briefItems().length) return railPreview()
  if (view === 'chase') {
    const loop = loops[loopIdx % Math.max(1, loops.length)]
    if (!loop) return `WAITING 0\nYOU OWE 0\nTASKS ${c.tasks}\n${liveLine}`
    return (
      `VIA Gmail\n` +
      `${fitPx(plain(loop.who), 15)}\n` +
      `${fitPx(plain(loop.topic), 15)}\n` +
      `${fitPx(plain(loop.draft), 15)}\n` +
      `${liveLine}`
    )
  }
  if (view === 'inbox') {
    const list = displayMissed()
    const item = list[summaryIdx % Math.max(1, list.length)]
    if (!item) return `WAITING ${c.waitingFor}\nYOU OWE ${c.youOwe}\nTASKS ${c.tasks}\n${liveLine}`
    return (
      `${fitPx(plain(item.sourceLabel || 'Mail'), 15)}\n` +
      `${fitPx(plain(item.who), 15)}\n` +
      `${fitPx(plain(item.topic), 15)}\n` +
      `${fitPx(plain(item.reason || item.ask), 15)}\n` +
      `${liveLine}`
    )
  }
  if (view === 'ask') {
    const citeTitle = askCitation?.title
      || (askFull ? fitPx(plain(askWords.slice(0, 4).join(' ')), 15) + '…' : '')
      || 'no answer yet'
    return (
      `${fitPx('FROM ' + (askCitation?.source || '—'), 15)}\n` +
      `${fitPx(plain(citeTitle), 15)}\n` +
      `${fitPx('PACE ' + displaySettings().pace, 15)}\n` +
      `${liveLine}`
    )
  }
  if (view === 'act') {
    const staged = queueItems.slice(0, 3).map((q) => fitPx(describeQueue(q), 15)).join('\n')
    return (
      `STAGED ${queueItems.length}\n` +
      (staged ? staged + '\n' : '') +
      `${liveLine}`
    )
  }
  if (view === 'meet') {
    const srcs = Array.from(new Set([
      'Cal',
      ...(contextPack?.sources || []).map((s: { source?: string }) => String(s.source || '')).filter(Boolean),
    ])).filter(Boolean).slice(0, 3).join('+')
    return (
      `${fitPx(railWhen(), 15)}\n` +
      `${fitPx('with ' + plain(meeting.with), 15)}\n` +
      `${fitPx('FROM ' + (srcs || 'Cal'), 15)}\n` +
      `${liveLine}`
    )
  }
  return (
    `${fitPx(railWhen(), 15)}\n` +
    `${fitPx(plain(meeting.title), 15)}\n` +
    `WAITING ${c.waitingFor}\n` +
    `YOU OWE ${c.youOwe}\n` +
    `TASKS ${c.tasks}\n` +
    `${liveLine}`
  )
}

function renderBody(): string {
  if (view === 'brief') {
    if (offline) {
      return (
        `No connection\n` +
        `Last sync ${lastSyncAt || 'unknown'}\n` +
        `Nothing is sent offline\n` +
        `${queueN} staged · retries when back\n` +
        `> Retry now`
      )
    }
    const list = briefItems()
    if (!list.length) {
      return (
        `All caught up\n` +
        `No replies waiting\n` +
        `No tasks due\n` +
        `> See meeting`
      )
    }
    if (briefIdx >= list.length) briefIdx = 0
    return list.map((b, i) => `${i === briefIdx % list.length ? '>' : ' '} ${fitPx(briefLine(b), 25)}`).join('\n')
  }

  if (view === 'meet') {
    const pack = contextPack || { goal: plain(meeting.note), lastDecision: 'Nothing found yet', openLoop: 'Nothing waiting' }
    const topLoop = loops[0]
    return (
      `${fitPx(plain(meeting.title), 22)} · meet\n` +
      `Goal    ${fitPx(plain(pack.goal), 21)}\n` +
      `Last    ${fitPx(plain(pack.lastDecision), 21)}\n` +
      `Waiting ${fitPx(plain(pack.openLoop), 21)}\n` +
      `> ${topLoop ? `Nudge ${fitPx(plain(topLoop.who), 18)}` : 'Prep ready'}` +
      (lastAction ? `\nDone: ${fitPx(plain(lastAction), 24)}` : '')
    )
  }

  if (view === 'chase') {
    if (!loops.length) return 'Chase\nNo one owes you\nAll caught up\n> See inbox'
    const loop = loops[loopIdx % loops.length]
    const source = loop.source === 'inbound-ask' ? `${loop.who} is waiting for your reply`
      : loop.source === 'commitment' ? 'You promised this'
      : loop.source === 'user' ? 'You asked to be reminded'
      : `${loop.who} has not replied`
    return (
      `Chase ${loopIdx % loops.length + 1} of ${loops.length}\n` +
      `${fitPx(plain(loop.who), 13)} · ${fitPx(plain(loop.topic), 13)}\n` +
      `${fitPx(source, 28)} · ${plain(loop.dueLabel || '')}\n` +
      `Draft: ${fitPx(plain(loop.draft), 28)}\n` +
      `> Draft a nudge` +
      (lastAction ? `\nDone: ${fitPx(plain(lastAction), 24)}` : '')
    )
  }

  if (view === 'loopActions') {
    const loop = loops[loopIdx % loops.length]
    if (!loop) return 'Actions\nNothing selected\n> Back'
    return (
      `${fitPx(plain(loop.who), 13)} · ${fitPx(plain(loop.topic), 13)}\n` +
      optionList(LOOP_OPTIONS, loopOption) +
      `\nSwipe move · Press pick`
    )
  }

  if (view === 'inbox') {
    const list = displayMissed()
    const updates = Math.max(0, missedAll.length - missed.length)
    const head = collectionTitle || `Inbox · ${showUpdates ? `${list.length} updates` : `${list.length} important`}`
    if (!list.length) {
      return missedAll.length
        ? `${head}\n\nNo important mail\n${updates} updates hidden\n\n> Show updates`
        : `${head}\n\nNothing here\nAll caught up\n\n> Ask a question`
    }
    const item = list[summaryIdx % list.length]
    // Six lines, no blanks: the 196px body clips anything taller.
    const base = collectionTitle ? `${list.length} shown` : updates ? `${updates} hidden` : 'All shown'
    const did = triageDone ? ` · Did ${triageDone}` : ''
    return (
      `${fitPx(head, 27)}\n` +
      `${base}${did}\n` +
      `${summaryIdx % list.length + 1}. ${fitPx(plain(item.sourceLabel || 'Mail'), 8)}: ${fitPx(plain(item.topic), 16)}\n` +
      `${fitPx(plain(item.summary), 24)}\n` +
      `${fitPx(plain(item.reason || item.ask), 24)}\n` +
      `> More detail`
    )
  }

  if (view === 'detail') {
    const item = detailItem || displayMissed()[summaryIdx % displayMissed().length]
    if (!item) return 'Detail\nNothing selected\n> Back'
    const options = detailOptions(item)
    const kind = item.kind || 'mail'
    const pos = displayMissed().length
    if (detailPage === 0) {
      return (
        `${fitPx(plain(item.sourceLabel || 'Mail'), 10)} · ${summaryIdx % Math.max(1, pos) + 1} of ${pos}\n` +
        `${fitPx(plain(item.who), 22)}\n` +
        `${fitPx(plain(item.topic), 22)}\n` +
        `${wrapText(item.summary, 30, 2)}\n` +
        `Ask: ${fitPx(plain(item.ask), 24)}\n` +
        `> ${kind === 'mail' ? 'Read draft' : 'See actions'}`
      )
    }
    // One-line draft preview: the full text lives on the Review card,
    // which is mandatory before anything sends. Keeps all options visible.
    const draft = plain(item.draft || item.body || '')
    return (
      `${kind === 'mail' ? `Draft to ${fitPx(plain(item.who), 20)}` : 'Actions'}\n` +
      (kind === 'mail' ? `${fitPx(draft, 27)}\n` : `${fitPx(plain(item.topic), 27)}\n`) +
      optionList(options, detailOption % options.length)
    )
  }

  // Review: the one screen that shows what will actually leave the device.
  if (view === 'review') {
    const q = reviewItem
    if (!q) return 'Review\nNothing staged\n> Back'
    const p = q.payload || {}
    const isMail = q.kind === 'reply'
    const to = plain(p.to || p.from || p.who || 'unknown')
    const subject = plain(p.subject || p.title || 'No subject')
    const text = plain(p.text || p.body || p.draft || '')
    const secs = Math.round(HOLD_MS_DEFAULT / 1000)
    return (
      `Review · ${isMail ? 'send' : q.kind}\n` +
      `To   ${fitPx(to, 26)}\n` +
      `Subj ${fitPx(subject, 26)}\n` +
      (text ? `${rule(20)}\n${wrapText(text, 30, 2)}\n` : '') +
      `> ${isMail ? `Hold ${secs}s & send` : 'Approve & stage'}`
    )
  }

  // Receipt: countdown while held, then a plain statement of what happened.
  if (view === 'receipt') {
    const r = receipt
    if (!r) return 'Receipt\n\nNothing sent\n\n> Done'
    // The hold expires on its own — the card must flip to "Sent" without a press.
    const expired = r.phase === 'held' && Date.now() >= r.startedAt + r.holdMs
    const phase = expired ? 'sent' : r.phase
    const secs = holdSeconds()
    const head = phase === 'sending' ? 'Sending...'
      : phase === 'held' ? (secs > 0 ? `Sending in ${secs}s` : 'Sending...')
      : phase === 'sent' ? `Sent · ${hhmm(new Date(r.startedAt + r.holdMs).toISOString())}`
      : phase === 'undone' ? 'Undone · nothing sent'
      : phase === 'dry' ? 'Staged · test mode'
      : 'Send failed'
    const foot = phase === 'held' ? `> Undo send\nPress cancels · still on device`
      : phase === 'dry' ? `> Done\nNothing left this phone`
      : phase === 'failed' ? `> Back\n${fitPx(r.note || 'Check connection', 26)}`
      : phase === 'undone' ? `> Done\nNothing was sent`
      : phase === 'sending' ? `> Please wait`
      : `> Done\nUndo window closed`
    return (
      `${head}\n` +
      `To   ${fitPx(r.to, 26)}\n` +
      `Subj ${fitPx(r.subject, 26)}\n` +
      `${rule(20)}\n` +
      foot
    )
  }

  if (view === 'captured') {
    if (!capturedIds.length && !capturedDone) return 'Captured\nNothing staged yet\nSpeak or stage first'
    return (
      `Captured · ${capturedIds.length} actions\n` +
      `${fitPx(plain(capturedText || 'Outcome staged for approval'), 27)}\n` +
      (capturedDone
        ? `Closed · Done\n${lastAction ? `${fitPx(plain(lastAction), 27)}\n` : ''}> Back to brief`
        : `> Approve all`)
    )
  }

  // ASK: the answer streams in word by word at your pace.
  // Citation lives in the rail; the card is pure reading.
  if (view === 'ask') {
    if (!askFull) {
      return (
        `Ask anything\n` +
        `Long-press to talk\n` +
        `> Talk now`
      )
    }
    const shown = askWords.slice(0, askShown).join(' ')
    const lines = wrapText(shown, 30, 99).split('\n')
    const tail = lines.slice(-4).join('\n')
    const done = askShown >= askWords.length
    if (done) askStreaming = false
    return (
      `${fitPx(plain(askQ || 'answer'), 27)}\n` +
      `${tail}\n` +
      (done ? `> Talk more` : askStreaming ? `··· Press pauses` : `II Paused · press go`)
    )
  }

  // ACT: say it, see what's staged. Mic buffers while you're here;
  // press finishes capture, or opens the staged list for approval.
  // (Staged count + first items live in the rail — no duplication here.)
  const recSecs = Math.floor(pcmBytes / 32000)
  const mm = `${Math.floor(recSecs / 60)}:${String(recSecs % 60).padStart(2, '0')}`
  const heard = lastHeard ? `Heard: "${fitPx(lastHeard, 26)}"` : 'Say a command or question'
  return (
    `${heard}\n` +
    `Mic ${mm}\n` +
    `> ${(pcmBytes > 0 || voiceBusy) ? 'Done' : queueItems.length ? 'Review staged' : 'Done'}` +
    (lastAction ? `\n${fitPx(plain(lastAction), 27)}` : '')
  )
}

const PAGER_ACTION: Record<View, string> = {
  ask: 'Press Talk', brief: 'Press Open', meet: 'Press Prep', chase: 'Press Actions', loopActions: 'Press Pick',
  inbox: 'Press Detail', detail: 'Press Open', review: 'Press Send', receipt: 'Press Undo',
  act: 'Press Done', captured: 'Press Approve',
}
// The pager must name the action the body's `>` line will actually run.
function pressHint(): string {
  if (view === 'ask') return askStreaming ? 'Press Pause' : 'Press Talk'
  if (view === 'brief') return briefItems().length ? 'Press Open' : 'Press Meet'
  if (view === 'meet') return loops.length ? 'Press Nudge' : 'Press Prep'
  if (view === 'chase') return loops.length ? 'Press Actions' : 'Press Inbox'
  if (view === 'inbox') return displayMissed().length ? 'Press Detail' : 'Press Updates'
  if (view === 'act') return (pcmBytes > 0 || voiceBusy) ? 'Press Done' : queueItems.length ? 'Press Review' : 'Press Done'
  if (view === 'captured') return capturedDone ? (pendingOutboxId ? 'Press Undo' : 'Press Back') : 'Press Approve'
  return PAGER_ACTION[view]
}
function pagerText(): string {
  if (view === 'detail') {
    return detailPage === 0
      ? `Inbox · Swipe items · Press ${detailItem?.kind && detailItem.kind !== 'mail' ? 'actions' : 'draft'}`
      : 'Draft · Swipe choice · Press pick'
  }
  if (view === 'loopActions') return 'Actions · Swipe choice · Press pick'
  if (view === 'review') return 'Review · Swipe back · Press send'
  if (view === 'receipt') {
    const live = receipt?.phase === 'held' && Date.now() < receipt.startedAt + receipt.holdMs
    return live ? 'Receipt · Swipe back · Press Undo' : 'Receipt · Swipe back · Press Done'
  }
  return `${viewLabel()} · Swipe next · ${pressHint()}`
}

// ---------- Push plumbing (declared before boot so nothing races it) ----------
let timer: number | null = null
const lastPushed = { hdr: '', body: '', rail: '', pager: '' }
async function pushPart(id: number, name: string, content: string, key: 'hdr' | 'body' | 'rail' | 'pager', color?: number) {
  if (content === lastPushed[key]) return
  const arg = { containerID: id, containerName: name, content, ...(color !== undefined ? { textColor: color } : {}) }
  // Mark pushed only AFTER success: a failed send (e.g. mid-rebuild) must
  // retry on the next push instead of going stale.
  await bridge.textContainerUpgrade(new TextContainerUpgrade(arg as never))
  lastPushed[key] = content
}
async function push() {
  const g = glowColors()
  await pushPart(1, 'hdr', headerText(), 'hdr', g.hdr) // dim orientation strip
  await pushPart(2, 'body', renderBody(), 'body', g.body)
  await pushPart(4, 'rail', renderRail(), 'rail', g.body)
  await pushPart(3, 'pager', pagerText(), 'pager', g.pager) // dim secondary hints
}
function schedulePush() {
  if (timer !== null) return
  timer = window.setTimeout(() => { timer = null; void push() }, 120) // BLE queue is slow — debounce
}

// ---------- Boot glasses UI ----------
const bridge = await waitForEvenAppBridge()

// Display studio loads first: frame/glow shape the containers themselves.
await loadDisplay(bridge as never)
if (new URLSearchParams(location.hash.replace(/^#/, '')).get('fresh') !== null) {
  await resetDisplay(bridge as never)
}
const hashDisplay = displayFromHash()
if (hashDisplay) await saveDisplay(hashDisplay, bridge as never)

// Paint first, network second: a slow or dead backend must never mean a black
// screen. Snapshot/mock content renders now; live data pushes in when it lands.
// The hash collection (if any) loads after, so the default feed can't win the race.
void refresh().then(() => { schedulePush(); void loadHashCollection() })

// Demo/test hook: #person=Jane, #view=calendar|notion|slack,
// #related=<id> loads that collection on boot (deep-link for video + sim).
async function loadHashCollection() {
  try {
    const h = new URLSearchParams(location.hash.replace(/^#/, ''))
    // Live studio test: #apply=classic|soft|heavy|none rebuilds the frame
    // a few seconds after boot (exercises rebuildPageContainer on device).
    const apply = h.get('apply')
    if (apply) {
      window.setTimeout(() => { void applyDisplaySetting({ frame: apply as never }) }, 4000)
    }
    // Audit hook: #go=ask|brief|meet|chase|inbox|act jumps straight to
    // a card (detail opens the first item when the list is non-empty).
    const go = h.get('go')
    const goViews = [...(flow as string[]), 'loopActions', 'detail']
    // Research hook: #research=query loads an agent research collection.
    const res = h.get('research')
    if (res) {
      try {
        const r = await fetch(`${backendBase()}/api/views/research?q=${encodeURIComponent(res)}`).then((x) => x.json())
        if (Array.isArray(r.items) && r.items.length) {
          missed = r.items
          missedAll = r.allItems || r.items
          collectionTitle = String(r.title || `Research · ${res}`)
          showUpdates = false
          summaryIdx = 0
          triageDone = 0
          detailItem = null
          detailPage = 0
          view = 'inbox'
          schedulePush()
          return
        }
      } catch { /* fall through to go */ }
    }
    // Ask hook: #askq=question streams the agent answer on ASK (demo + sim).
    const askq = h.get('askq')
    if (askq) {
      try {
        const r = await fetch(`${backendBase()}/api/voice/answer?thread=hash-ask`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: askq }),
        }).then((x) => x.json())
        const answer = String(r.answer || '')
        if (answer) {
          const cit = r.citation || (r.hits && r.hits[0]) || null
          startAsk(String(r.transcript || askq), answer, cit)
          return
        }
      } catch { /* fall through to go */ }
    }
    if (go && goViews.includes(go)) {
      if (go === 'detail' && !detailItem && displayMissed().length) {
        detailItem = displayMissed()[0]
        detailPage = 0
      }
      view = go as View
      schedulePush()
    }
    const person = h.get('person')
    const riv = h.get('view')
    const rel = h.get('related')
    const load = person ? `/api/views/person?name=${encodeURIComponent(person)}`
      : riv === 'calendar' ? '/api/views/calendar'
      : riv === 'notion' ? '/api/views/notion'
      : riv === 'slack' ? '/api/views/slack'
      : rel ? `/api/views/related?id=${encodeURIComponent(rel)}` : null
    if (!load) return
    const r = await fetch(`${backendBase()}${load}`).then((x) => x.json())
    if (Array.isArray(r.items) && r.items.length) {
      missed = r.items
      missedAll = r.allItems || r.items
      collectionTitle = String(r.title || '')
      showUpdates = false
      summaryIdx = 0
      detailItem = null
      detailPage = 0
      view = 'inbox'
      schedulePush()
    }
  } catch { /* hash hook is best-effort */ }
}

// Geometry: full-width header strip + pager; the middle is split into two
// bordered boxes — left is the flow (the single event-capture target),
// right is a persistent glance rail. The gutter between the boxes is the
// demarcation; both boxes share the Display-studio frame.
function containerDefs(): [TextContainerProperty, TextContainerProperty, TextContainerProperty, TextContainerProperty] {
  const f = frameProps()
  const header = new TextContainerProperty({
    xPosition: 8, yPosition: 0, width: 560, height: 30,
    borderWidth: 0, borderColor: 5, paddingLength: 4,
    containerID: 1, containerName: 'hdr',
    content: headerText(),
  })
  const body = new TextContainerProperty({
    xPosition: 8, yPosition: 36, width: 352, height: 196,
    borderWidth: f.borderWidth, borderColor: f.borderColor,
    borderRadius: f.borderRadius, paddingLength: f.paddingLength,
    containerID: 2, containerName: 'body',
    content: renderBody(),
    isEventCapture: 1, // the single input target
  })
  const rail = new TextContainerProperty({
    xPosition: 368, yPosition: 36, width: 200, height: 196,
    borderWidth: f.borderWidth, borderColor: f.borderColor,
    borderRadius: f.borderRadius, paddingLength: f.paddingLength,
    containerID: 4, containerName: 'rail',
    content: renderRail(),
  })
  const pager = new TextContainerProperty({
    xPosition: 0, yPosition: 240, width: 576, height: 40,
    borderWidth: 0, borderColor: 5, paddingLength: 4,
    containerID: 3, containerName: 'pager',
    content: pagerText(),
  })
  return [header, body, rail, pager]
}
const [header, body, rail, pager] = containerDefs()

const rc = await bridge.createStartUpPageContainer(
  new CreateStartUpPageContainer({ containerTotalNum: 4, textObject: [header, body, rail, pager] }),
)
if (rc !== 0) console.error('createStartUpPageContainer failed:', rc)

void push()

// Display studio apply: frame changes need a rebuild (brief flicker);
// glow/rule/marker/print apply flicker-free through the next push.
async function applyDisplaySetting(next: Partial<import('./display').DisplaySettings>): Promise<void> {
  const before = frameProps()
  await saveDisplay(next, bridge as never)
  const after = frameProps()
  if (before.borderWidth !== after.borderWidth || before.borderRadius !== after.borderRadius
    || before.borderColor !== after.borderColor || before.paddingLength !== after.paddingLength) {
    const [h, b, r, p] = containerDefs()
    await bridge.rebuildPageContainer(new RebuildPageContainer({
      containerTotalNum: 4, textObject: [h, b, r, p],
    }) as never)
  }
  for (const k of ['hdr', 'body', 'rail', 'pager'] as const) lastPushed[k] = ''
  schedulePush()
}
;(window as unknown as { __wbDisplay?: (next: Partial<import('./display').DisplaySettings>) => void }).__wbDisplay =
  (next) => { void applyDisplaySetting(next) }

// (Deep-link collections load via loadHashCollection after first refresh.)

// Companion buttons mirror the card flow for simulator/accessibility testing.
// Guarded: a hot-reload re-run must not stack duplicate click handlers.
if (!(window as unknown as { __wbGoWired?: boolean }).__wbGoWired) {
  ;(window as unknown as { __wbGoWired?: boolean }).__wbGoWired = true
  document.querySelectorAll('[data-go]').forEach((el) => {
    el.addEventListener('click', () => {
      const idx = Number((el as HTMLElement).dataset.go || 0)
      goView(flow[idx] || 'brief')
    })
  })
}

// Tick registry: module top-level re-runs on every hot-reload, so intervals
// must be singletons or timers (and streaming pace) multiply per reload.
const __tickIds: number[] = (window as unknown as { __wbTickIds?: number[] }).__wbTickIds || []
;((window as unknown as { __wbTickIds?: number[] }).__wbTickIds = __tickIds)
function every(ms: number, fn: () => void): void {
  __tickIds.push(window.setInterval(fn, ms))
}
function clearTicks(): void {
  while (__tickIds.length) window.clearInterval(__tickIds.pop() as number)
}
clearTicks()
;(window as unknown as { __wbCatchup?: (items: MissedItem[], allMail: MissedItem[]) => void }).__wbCatchup = (items, allMail) => {
  missed = items
  missedAll = [...allMail, ...items.filter((i) => i.kind && i.kind !== 'mail')]
  showUpdates = false
  collectionTitle = ''
  summaryIdx = 0
  triageDone = 0
  view = 'inbox'
  schedulePush()
}
;(window as unknown as { __wbDigest?: (items: MissedItem[]) => void }).__wbDigest = (items) => {
  missedAll = items
  missed = items.filter((i) => i.important !== false)
  showUpdates = false
  summaryIdx = 0
  triageDone = 0
  view = 'inbox'
  schedulePush()
}
;(window as unknown as { __wbDetail?: (item: MissedItem) => void }).__wbDetail = (item) => {
  detailItem = item
  detailOption = 0
  detailPage = 0
  view = 'detail'
  schedulePush()
}
;(window as unknown as { __wbCaptured?: (r: { staged?: string[]; parsed?: { decision?: string; taskTitle?: string } }) => void }).__wbCaptured = (r) => {
  if (!r?.staged?.length) return
  capturedIds = r.staged
  capturedDone = false
  capturedText = r.parsed?.taskTitle
    ? `Decision: ${r.parsed.decision || r.parsed.taskTitle}\nTask: ${r.parsed.taskTitle}\nMail: Follow-up staged`
    : 'Outcome staged for approval'
  view = 'captured'
  schedulePush()
}
;(window as unknown as { __wbAsk?: (r: { q?: string; answer?: string; citation?: { source?: string; title?: string } }) => void }).__wbAsk = (r) => {
  startAsk(String(r.q || ''), String(r.answer || ''), r.citation || null)
}
every(30000, () => { if (!timersPaused) void refresh().then(schedulePush) })
// 1s tick so the hold countdown counts down on the glasses.
every(1000, () => {
  if (!timersPaused && view === 'receipt' && receipt?.phase === 'held') schedulePush()
})
// Streaming tick: reveal the answer at the reader's pace while ASK is up.
every(250, () => {
  if (timersPaused || view !== 'ask' || !askStreaming || !askWords.length) return
  if (askShown < askWords.length) {
    askShown = Math.min(askWords.length, askShown + paceWords())
    schedulePush()
  } else askStreaming = false
})

// Mic live — PCM arrives on event.audioEvent. Wire STT here:
// POST PCM to backend /api/stt (Whisper/Deepgram) — see server/index.mjs TODO.
try { await bridge.audioControl(true) } catch (e) { console.warn('mic off in sim?', e) }

// Correct envelope check: CLICK=0 is omitted on the wire, so default
// INSIDE the envelope. Never `event.sysEvent?.eventType ?? CLICK`.
function eventTypeOf(e?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!e) return null
  return e.eventType ?? OsEventTypeList.CLICK_EVENT
}

// Lifecycle: timers pause in background (no BLE churn while unworn),
// resume + repaint on return. Exit paths stop hardware and unsubscribe.
let timersPaused = false

function pcmToB64(): string {
  const total = new Uint8Array(pcmBytes)
  let off = 0
  for (const c of pcmChunks) { total.set(c, off); off += c.length }
  let s = ''
  for (let i = 0; i < total.length; i += 8192) s += String.fromCharCode(...total.subarray(i, i + 8192))
  return btoa(s)
}

async function askVoice() {
  if (voiceBusy) return
  if (!pcmBytes) { lastAction = 'No audio. Speak, then press Done.'; schedulePush(); return }
  voiceBusy = true
  lastAction = 'Thinking...'
  schedulePush()
  try {
    const r = await fetch(`${backendBase()}/api/voice/answer?thread=g2-voice`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pcm_b64: pcmToB64() }),
    })
    const j = await r.json()
    if (j.transcript) lastHeard = String(j.transcript)
    if ((j.type === 'digest' || j.type === 'collection' || j.type === 'related') && Array.isArray(j.items)) {
      missed = j.items
      missedAll = Array.isArray(j.allItems) ? j.allItems : j.items
      collectionTitle = String(j.title || '')
      showUpdates = false
      summaryIdx = 0
      triageDone = 0
      detailItem = null
      detailPage = 0
      lastAction = ''
      view = 'inbox'
    } else if (j.type === 'detail' && j.item) {
      detailItem = j.item
      detailOption = 0
      detailPage = 0
      lastAction = ''
      view = 'detail'
    } else if (Array.isArray(j.staged) && j.staged.length) {
      capturedIds = j.staged
      capturedDone = false
      capturedText = j.parsed?.taskTitle
        ? `Decision: ${j.parsed.decision || j.parsed.taskTitle}\nTask: ${j.parsed.taskTitle}\nMail: Follow-up staged`
        : String(j.answer || 'Outcome staged')
      lastAction = ''
      view = 'captured'
    } else if (
      j.answer && (j.source === 'unified-search' || j.source === 'deepgram+mastra+nvidia' ||
        j.citation || j.hits || j.source === 'voice-closeout' || j.type === 'research')
    ) {
      // A question was asked: stream the answer on ASK, citation in the rail.
      const cit = j.citation || (j.hits && j.hits[0]) || null
      startAsk(String(j.transcript || ''), String(j.answer), cit)
    } else {
      // A command ran: the result stays on ACT for approval/follow-up.
      view = 'act'
      lastAction = j.answer ? fitPx(String(j.answer), 60) : `Heard: ${fitPx(String(j.transcript || '?'), 60)}`
    }
  } catch (e) {
    view = 'act'
    lastAction = `Voice offline — mock only (${String(e).slice(0, 30)})`
  }
  pcmChunks = []; pcmBytes = 0; voiceBusy = false
  schedulePush()
}

// ASK entry: question in, paced answer out. The full text is kept so slow
// readers lose nothing; the card tails so they always land on fresh words.
function startAsk(q: string, answer: string, citation: { source?: string; title?: string } | null) {
  askQ = q
  askFull = answer
  askWords = plain(answer).split(' ').filter(Boolean)
  askShown = 0
  askStreaming = askWords.length > 0
  // No citation object (pure agent answer)? Say so — never "no answer yet"
  // while an answer sits on screen.
  askCitation = citation || (answer ? { source: 'Agent' } : null)
  lastAction = ''
  detailItem = null
  view = 'ask'
  schedulePush()
}

async function approveQueueItem(item: QueueItem): Promise<boolean> {
  try {
    const done = await fetch(`${backendBase()}/api/queue/${item.id}/approve`, { method: 'POST' }).then((r) => r.json())
    const res = (done?.result || {}) as { held?: boolean; sent?: boolean; dryRun?: boolean; holdMs?: number }
    if (res.held) {
      lastAction = `Holding ${Math.round((res.holdMs || HOLD_MS_DEFAULT) / 1000)}s`
      try {
        const ob = await fetch(`${backendBase()}/api/outbox`).then((r) => r.json())
        pendingOutboxId = (ob.pending || [])[0]?.id || null
      } catch { pendingOutboxId = null }
    } else if (res.sent) lastAction = 'Sent'
    else if (res.dryRun) lastAction = 'Staged (dry-run)'
    else lastAction = 'Approved'
    queueItems = queueItems.filter((q) => q.id !== item.id)
    queueN = queueItems.length
    return true
  } catch {
    lastAction = 'Approve failed. Try again.'
    return false
  }
}

// Send path: review -> sending -> held (countdown + undo) -> sent.
// The receipt is the only place that states what actually happened.
async function sendReviewed() {
  const q = reviewItem
  if (!q) { goView('inbox'); return }
  const p = q.payload || {}
  receipt = {
    phase: 'sending',
    to: plain(p.to || p.from || p.who || 'unknown'),
    subject: plain(p.subject || p.title || 'No subject'),
    holdMs: HOLD_MS_DEFAULT,
    startedAt: Date.now(),
  }
  view = 'receipt'
  schedulePush()

  const ok = await approveQueueItem(q)
  if (!ok) {
    receipt = { ...receipt, phase: 'failed', note: lastAction }
    schedulePush()
    return
  }
  let held: { at?: string; id?: string } | null = null
  try {
    const ob = await fetch(`${backendBase()}/api/outbox`).then((r) => r.json())
    held = (ob.pending || [])[0] || null
  } catch { held = null }
  if (held) {
    pendingOutboxId = held.id || null
    receipt = {
      ...receipt,
      phase: 'held',
      startedAt: held.at ? new Date(held.at).getTime() : Date.now(),
    }
  } else {
    receipt = { ...receipt, phase: 'dry' }
  }
  schedulePush()
}

let pendingOutboxId: string | null = null
async function undoLatest() {
  try {
    const r = await fetch(`${backendBase()}/api/outbox/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }).then((x) => x.json())
    if (r.cancelled) {
      lastAction = 'Undone. Nothing sent.'
      pendingOutboxId = null
    } else lastAction = 'Nothing to undo.'
  } catch {
    lastAction = 'Undo failed. Try again.'
  }
  schedulePush()
}

async function stagePrep() {
  await api.act('task', { title: `Prep for ${meeting.title}` })
  lastAction = 'Prep task staged'
  queueItems = await fetchQueue()
  queueN = queueItems.length
}

async function triageMissed(action: 'defer' | 'archive') {
  const item = detailItem || missed[summaryIdx % missed.length]
  if (!item) return
  try {
    await fetch(`${backendBase()}/api/inbox/triage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, action }),
    })
  } catch { /* local removal still keeps the flow moving */ }
  missed = missed.filter((x) => x.id !== item.id)
  missedAll = missedAll.filter((x) => x.id !== item.id)
  inbox = inbox.filter((x) => x.id !== item.id)
  triageDone += 1
  if (summaryIdx >= displayMissed().length) summaryIdx = 0
  detailItem = null
  detailOption = 0
  view = 'inbox'
  lastAction = action === 'defer' ? 'Snoozed 1 day' : 'Done'
}

async function loadDetail(item: MissedItem) {
  detailItem = item
  detailOption = 0
  detailPage = 0
  view = 'detail'
  schedulePush()
  if (item.kind && item.kind !== 'mail') return // calendar/notion already carry detail
  try {
    const r = await fetch(`${backendBase()}/api/inbox/${encodeURIComponent(item.id)}/detail`).then((x) => x.json())
    if (r.item) detailItem = { ...item, ...r.item }
  } catch { /* summary detail stays on screen */ }
  schedulePush()
}

function goView(next: View) {
  view = next
  lastAction = ''
  if (next !== 'detail') detailPage = 0
  if (next !== 'review' && next !== 'receipt') reviewItem = null
  if (view === 'act') {
    pcmChunks = []
    pcmBytes = 0
  }
  schedulePush()
}

function flowStep(dir: 1 | -1) {
  const idx = flow.indexOf(view)
  const safe = idx >= 0 ? idx : 0
  const next = flow[(safe + dir + flow.length) % flow.length]
  if (next === 'inbox') collectionTitle = ''
  goView(next)
}

async function confirmCurrent() {
  // Press picks/runs the one > default shown on the card.
  if (view === 'ask') {
    if (askStreaming) { askStreaming = false; lastAction = ''; schedulePush(); return } // pause
    goView('act') // talk, or ask a follow-up
    return
  }
  if (view === 'brief') {
    if (offline) {
      lastAction = 'Reconnecting...'
      schedulePush()
      await refresh()
      lastAction = offline ? `Still offline · last ${lastSyncAt || 'unknown'}` : ''
      schedulePush()
      return
    }
    const list = briefItems()
    if (!list.length) { goView('meet'); return }
    const b = list[briefIdx % list.length]
    if (b.kind === 'meeting') { goView('meet'); return }
    if (b.kind === 'loop') {
      loopIdx = Math.max(0, loops.findIndex((l) => l.id === b.loop.id))
      loopOption = 0
      view = 'loopActions'
      lastAction = ''
      schedulePush()
      return
    }
    detailItem = b.item
    detailOption = 0
    detailPage = 0
    view = 'detail'
    schedulePush()
    if (!b.item.body && (!b.item.kind || b.item.kind === 'mail')) void loadDetail(b.item)
    return
  }

  if (view === 'meet') {
    if (loops.length) {
      const pack = contextPack
      const hit = pack ? loops.findIndex((l) => pack.openLoop.toLowerCase().includes(l.who.toLowerCase())) : -1
      loopIdx = hit >= 0 ? hit : 0
      goView('chase')
    } else await stagePrep()
  } else if (view === 'chase') {
    if (!loops.length) { goView('inbox'); return }
    loopOption = 0
    view = 'loopActions'
    lastAction = ''
  } else if (view === 'loopActions') {
    const loop = loops[loopIdx % loops.length]
    if (!loop) { goView('chase'); return }
    const choice = LOOP_OPTIONS[loopOption % LOOP_OPTIONS.length]
    if (choice === 'Draft a nudge') {
      queueItems = await fetchQueue()
      let hit = queueItems.find((i) => i.kind === 'reply' && i.payload?.loopId === loop.id)
      if (!hit) {
        await api.act('reply', { loopId: loop.id, to: loop.who, subject: 'Re: ' + loop.topic, text: loop.draft })
        queueItems = await fetchQueue()
        queueN = queueItems.length
        hit = queueItems.find((i) => i.kind === 'reply' && i.payload?.loopId === loop.id)
          || queueItems.find((i) => i.kind === 'reply')
      }
      if (hit) {
        reviewItem = hit
        reviewParent = 'loopActions'
        view = 'review'
        lastAction = ''
      } else {
        lastAction = 'Draft failed. Try again.'
        view = 'chase'
      }
    } else {
      // Snooze / done / not-a-loop persist server-side; not-a-loop also
      // teaches a sender-level ignore rule for future watches.
      const action = choice === 'Snooze 1 day' ? 'snooze' : choice === 'Done' ? 'done' : 'not-loop'
      try {
        const r = await fetch(`${backendBase()}/api/loops/${encodeURIComponent(loop.id)}/action`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, days: 1 }),
        }).then((x) => x.json())
        if (Array.isArray(r.loops)) loops = r.loops
        else loops = loops.filter((l) => l.id !== loop.id)
      } catch {
        loops = loops.filter((l) => l.id !== loop.id)
      }
      if (loopIdx >= loops.length) loopIdx = 0
      lastAction = choice === 'Snooze 1 day' ? 'Snoozed 1 day' : choice === 'Done' ? 'Done' : 'Will not remind again'
      view = 'chase'
    }
  } else if (view === 'inbox') {
    const list = displayMissed()
    const item = list[summaryIdx % list.length]
    if (!item) {
      if (!showUpdates && missedAll.length) {
        showUpdates = true
        summaryIdx = 0
        schedulePush()
      } else goView('act')
      return
    }
    void loadDetail(item)
    return
  } else if (view === 'detail') {
    const item = detailItem || displayMissed()[summaryIdx % displayMissed().length]
    if (!item) { goView('inbox'); return }
    if (detailPage === 0) { detailPage = 1; schedulePush(); return }
    const options = detailOptions(item)
    const choice = options[detailOption % options.length]
    if (choice === 'Back') { detailPage = 0; lastAction = '' }
    else if (item.kind === 'calendar' && choice === 'Prep task') {
      await stagePrep()
      view = 'inbox'
    } else if (item.kind === 'calendar' && choice === 'Move +15m') {
      await api.act('move', { meeting: meeting.title, delta: '+15m' })
      lastAction = 'Move +15m staged'
      queueItems = await fetchQueue(); queueN = queueItems.length
      view = 'inbox'
    } else if (item.kind === 'notion' && choice === 'Make task') {
      await api.act('task', { title: `Follow up: ${item.topic}` })
      lastAction = 'Task staged'
      queueItems = await fetchQueue(); queueN = queueItems.length
      view = 'inbox'
    }
    else if (choice === 'Snooze 1 day') await triageMissed('defer')
    else if (choice === 'Done') await triageMissed('archive')
    else if (choice === 'See related') {
      lastAction = 'Finding links...'
      schedulePush()
      try {
        const r = await fetch(`${backendBase()}/api/views/related?id=${encodeURIComponent(item.id)}`).then((x) => x.json())
        if (r.items?.length) {
          missed = r.items
          missedAll = r.allItems || r.items
          collectionTitle = String(r.ref ? `Links · ${r.ref.topic}`.slice(0, 40) : 'Links')
          summaryIdx = 0
          detailItem = null
          detailPage = 0
          view = 'inbox'
          lastAction = ''
        } else lastAction = r.text ? fitPx(String(r.text), 60) : 'No links found.'
      } catch {
        lastAction = 'Links offline. Try again.'
      }
    }
    else {
      // Draft reply stages first, then REVIEW — nothing leaves from this card.
      // Exact match only: never review somebody else's staged mail.
      try {
        queueItems = await fetchQueue()
        queueN = queueItems.length
        const matchId = (i: QueueItem) => i.kind === 'reply' && i.payload?.id === item.id
        let target = queueItems.find(matchId)
        if (!target) {
          await api.act('reply', { id: item.id, to: item.who, subject: 'Re: ' + item.topic, text: item.draft })
          queueItems = await fetchQueue()
          queueN = queueItems.length
          target = queueItems.find(matchId)
        }
        if (target) {
          reviewItem = target
          reviewParent = 'detail'
          view = 'review'
          lastAction = ''
        } else lastAction = 'Draft failed. Try again.'
      } catch {
        lastAction = 'Draft failed. Try again.'
      }
    }
  } else if (view === 'review') {
    await sendReviewed()
    return
  } else if (view === 'receipt') {
    if (receipt?.phase === 'held') {
      if (Date.now() >= receipt.startedAt + receipt.holdMs) {
        receipt = { ...receipt, phase: 'sent' }
        schedulePush()
        return
      }
      await undoLatest()
      if (receipt) receipt = { ...receipt, phase: 'undone' }
      schedulePush()
      return
    }
    if (receipt?.phase === 'sending') { lastAction = 'Still sending...'; schedulePush(); return }
    goView(reviewParent === 'loopActions' ? 'chase' : 'inbox')
    return
  } else if (view === 'captured') {
    if (capturedDone) {
      const extra = await fetch(`${backendBase()}/api/outbox`).then((r) => r.json()).catch(() => null)
      if (extra?.pending?.length) { await undoLatest(); capturedDone = false }
      else goView('brief')
      return
    }
    let ok = true
    for (const id of capturedIds) {
      try {
        const done = await fetch(`${backendBase()}/api/queue/${id}/approve`, { method: 'POST' }).then((r) => r.json())
        if (!done?.result?.sent && !done?.result?.held && !done?.result?.dryRun) ok = false
      } catch { ok = false }
    }
    capturedDone = ok
    queueItems = await fetchQueue()
    queueN = queueItems.length
    if (ok) {
      try {
        const ob = await fetch(`${backendBase()}/api/outbox`).then((r) => r.json())
        pendingOutboxId = (ob.pending || [])[0]?.id || null
      } catch { pendingOutboxId = null }
      lastAction = pendingOutboxId ? 'Queued. Press Undo?' : 'Done. Press Back to brief'
    } else lastAction = 'Approve failed. Try again.'
  } else if (view === 'act') {
    // Audio buffered → finish capture. Silent but staged → review the pile.
    if ((pcmBytes > 0 || voiceBusy) || !queueItems.length) {
      await askVoice()
      return
    }
    goView('captured')
    return
  } else {
    await askVoice()
    return
  }
  schedulePush()
}

function swipe(dir: 1 | -1) {
  // Swipe moves within a card list first; at the edge it moves in the flow.
  lastAction = ''
  if (view === 'brief') {
    const n = briefItems().length
    if (!n) flowStep(dir)
    else if (dir > 0 && briefIdx < n - 1) briefIdx += 1
    else if (dir < 0 && briefIdx > 0) briefIdx -= 1
    else flowStep(dir) // edge: leave the card, like every other list
    schedulePush()
    return
  } else if (view === 'ask') {
    flowStep(dir) // leave; the answer keeps streaming
    return
  } else if (view === 'review') {
    view = reviewParent === 'loopActions' ? 'loopActions' : 'detail'
    detailPage = 1
    schedulePush()
    return
  }
  if (view === 'receipt') {
    if (receipt?.phase !== 'sending') goView(reviewParent === 'loopActions' ? 'chase' : 'inbox')
    return
  }
  if (view === 'loopActions') {
    const n = LOOP_OPTIONS.length
    if (dir > 0 && loopOption < n - 1) loopOption += 1
    else if (dir < 0 && loopOption > 0) loopOption -= 1
    else { goView('chase'); return } // edge: back out to the parent card
    schedulePush()
    return
  } else if (view === 'detail') {
    if (detailPage === 0) {
      const list = displayMissed()
      if (!list.length) goView('inbox')
      else if (dir > 0 && summaryIdx < list.length - 1) { summaryIdx += 1; void loadDetail(list[summaryIdx]) }
      else if (dir < 0 && summaryIdx > 0) { summaryIdx -= 1; void loadDetail(list[summaryIdx]) }
      else goView('inbox') // edge: back out to the parent card
    } else {
      const n = detailOptions(detailItem).length
      if (dir > 0 && detailOption < n - 1) detailOption += 1
      else if (dir < 0 && detailOption > 0) detailOption -= 1
      else { detailPage = 0; lastAction = '' } // edge: back to the story page
    }
    schedulePush()
    return
  }
  else if (view === 'chase') {
    if (!loops.length) flowStep(dir)
    else if (dir > 0 && loopIdx < loops.length - 1) loopIdx += 1
    else if (dir < 0 && loopIdx > 0) loopIdx -= 1
    else flowStep(dir)
  } else if (view === 'inbox') {
    const list = displayMissed()
    if (!list.length) flowStep(dir)
    else if (dir > 0 && summaryIdx < list.length - 1) summaryIdx += 1
    else if (dir < 0 && summaryIdx > 0) summaryIdx -= 1
    else flowStep(dir)
  } else if (view === 'captured') goView('brief')
  else flowStep(dir)
  schedulePush()
}

// One listener invariant: a hot-reload re-runs this module, so unsubscribe
// any previous generation first — otherwise one gesture fires N handlers
// and a single swipe looks like a double (the classic phantom input).
{
  const w = window as unknown as { __wbUnsub?: () => void }
  if (typeof w.__wbUnsub === 'function') { try { w.__wbUnsub() } catch { /* noop */ } }
  w.__wbUnsub = bridge.onEvenHubEvent((event) => {
  // 1) Audio first — buffer while on ACT, never falls to press handler.
  if (event.audioEvent?.audioPcm) {
    micFrames += 1
    if (view === 'act' && !voiceBusy && pcmBytes < PCM_CAP) {
      const c = event.audioEvent.audioPcm
      pcmChunks.push(c instanceof Uint8Array ? c : new Uint8Array(c))
      pcmBytes += (c as Uint8Array).length
      if (micFrames % 25 === 0) schedulePush() // ~1/s level meter
    }
    return
  }

  const sys = eventTypeOf(event.sysEvent)
  const txt = eventTypeOf(event.textEvent)

  // 2) Double-tap exits anywhere (QA requires mode 1 dialog).
  if (sys === OsEventTypeList.DOUBLE_CLICK_EVENT || txt === OsEventTypeList.DOUBLE_CLICK_EVENT) {
    bridge.shutDownPageContainer(1)
    return
  }
  // 2b) Long-press = hold-to-talk: jump straight to ACT (voice) from anywhere.
  if (sys === OsEventTypeList.LONG_PRESS_EVENT || txt === OsEventTypeList.LONG_PRESS_EVENT) {
    goView('act')
    return
  }
  // 3) Swipe = move, Press = pick. Explicit IDs first; CLICK is fallback last.
  if (sys === OsEventTypeList.SCROLL_TOP_EVENT || txt === OsEventTypeList.SCROLL_TOP_EVENT) {
    swipe(-1)
    return
  }
  if (sys === OsEventTypeList.SCROLL_BOTTOM_EVENT || txt === OsEventTypeList.SCROLL_BOTTOM_EVENT) {
    swipe(1)
    return
  }
  if (sys === OsEventTypeList.CLICK_EVENT || txt === OsEventTypeList.CLICK_EVENT) {
    void confirmCurrent()
    return
  }
  // Lifecycle, per the input skill: pause timers when backgrounded,
  // repaint + resume on return. Exits stop hardware and unsubscribe.
  if (sys === OsEventTypeList.FOREGROUND_EXIT_EVENT) {
    timersPaused = true
    return
  }
  if (sys === OsEventTypeList.FOREGROUND_ENTER_EVENT) {
    timersPaused = false
    schedulePush()
    return
  }
  if (sys === OsEventTypeList.SYSTEM_EXIT_EVENT || sys === OsEventTypeList.ABNORMAL_EXIT_EVENT) {
    try {
      const w = window as unknown as { __wbUnsub?: () => void }
      if (typeof w.__wbUnsub === 'function') w.__wbUnsub()
      w.__wbUnsub = undefined
    } catch { /* noop */ }
    try { void bridge.audioControl(false) } catch { /* noop */ }
  }
  }) // end onEvenHubEvent (single subscription — see guard above)
}
