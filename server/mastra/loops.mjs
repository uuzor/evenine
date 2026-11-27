// Real reminder loops: a thread becomes a loop only when a human is waiting.
// Sources: (1) you sent last and no reply, (2) they asked and you have not
// replied, (3) an explicit commitment with a due date, (4) user said
// "remind me to reply to Ada". State persists in data/loops.json.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { listSentThreads, listInboundThreads, getThreadState, searchMail } from './integrations.mjs'
import { enqueue } from './queue.mjs'

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'loops.json')
const DAY = 86400000

const load = () => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return { loops: {}, ignoredSenders: {} } }
}
const save = (s) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(s, null, 1))
}

const BAD_SENDER = /(no-?reply|do-?not-?reply|notifications?|newsletter|digest|updates?|mailer-daemon|postmaster|bounce|alerts?@|news@|marketing)/i
const ASK = /(\?|please|can you|could you|would you|let me know|any update|follow up|deadline|need your|waiting for|by (mon|tue|wed|thu|fri|tomorrow|eod))/i
const COMMIT = /\b(i'?ll|i will)\s+(send|share|get|reply|follow up|finish|prepare)\b/i

export function isHumanAsk(t) {
  if (!t || t.bulk) return false
  if (!t.topic || t.topic === '(no subject)') return false
  const id = `${t.who || ''} ${t.email || ''}`
  if (BAD_SENDER.test(id)) return false
  if (!String(t.email || '').includes('@')) return false
  if (t.ownEmail && String(t.email).includes(t.ownEmail)) return false
  return ASK.test(`${t.topic || ''} ${t.snippet || ''}`)
}

export function parseDue(text, base = Date.now()) {
  const s = String(text || '').toLowerCase()
  const inN = s.match(/in\s+(\d+)\s*(day|days|hour|hours|week|weeks)/)
  if (inN) {
    const n = Number(inN[1])
    return base + n * (inN[2].startsWith('hour') ? 3600000 : inN[2].startsWith('week') ? 7 * DAY : DAY)
  }
  if (/tomorrow/.test(s)) return base + DAY
  if (/today|tonight|eod/.test(s)) return base + 6 * 3600000
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  const hit = days.findIndex((d) => s.includes(d))
  if (hit >= 0) {
    const d = new Date(base)
    let add = (hit - d.getDay() + 7) % 7
    if (add === 0) add = 7
    return base + add * DAY
  }
  return base + 2 * DAY // default clock: 48h
}

function dueInfo(loop, now = Date.now()) {
  const dueAt = loop.snoozedUntil && loop.snoozedUntil > now ? loop.snoozedUntil : loop.dueAt
  const diff = dueAt - now
  return {
    dueAt,
    overdue: diff < 0,
    dueLabel: diff < 0
      ? `Due ${Math.max(1, Math.round(-diff / DAY))}d ago`
      : diff < DAY ? `Due in ${Math.max(1, Math.round(diff / 3600000))}h` : `Due in ${Math.round(diff / DAY)}d`,
  }
}

function nudgeDraft(loop, level) {
  const first = String(loop.who || '').split(/\s+/)[0] || 'there'
  if (loop.source === 'inbound-ask') return `Reply draft: Thanks ${first} - on it, will follow up shortly.`
  if (level >= 2) return `Hi ${first}, following up again on ${loop.topic}. Could you reply by tomorrow so I can close this out?`
  return `Hi ${first}, quick nudge on ${loop.topic} when you get a moment.`
}

function quietNow(now = new Date()) {
  const start = Number(process.env.QUIET_START || 22)
  const end = Number(process.env.QUIET_END || 8)
  const h = now.getHours()
  return start > end ? h >= start || h < end : h >= start && h < end
}

export function listLoops() {
  const s = load()
  const now = Date.now()
  return Object.values(s.loops)
    .filter((l) => l.status === 'open' || l.status === 'snoozed')
    .filter((l) => !s.ignoredSenders[String(l.email || l.who || '').toLowerCase()])
    .map((l) => ({ ...l, ...dueInfo(l, now), state: dueInfo(l, now).overdue ? (l.level >= 2 ? 'final' : 'due') : 'quiet' }))
    .sort((a, b) => a.dueAt - b.dueAt)
}

const recurFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'recurring.json')
const loadRecur = () => {
  try { return JSON.parse(fs.readFileSync(recurFile, 'utf8')) } catch { return [] }
}
const saveRecur = (r) => {
  fs.mkdirSync(path.dirname(recurFile), { recursive: true })
  fs.writeFileSync(recurFile, JSON.stringify(r, null, 1))
}

export function listRecurring() {
  return loadRecur()
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

export function parseRecurring(text, person) {
  const s = String(text || '').toLowerCase()
  const m = s.match(/every\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|day|weekday|week|morning)/)
  if (!m) return null
  const w = m[1]
  return {
    id: 'recur:' + String(person || 'anyone').toLowerCase().replace(/[^a-z0-9]+/g, '-') + ':' + w,
    cadence: w === 'day' || w === 'morning' ? 'daily' : w === 'week' ? 'weekly' : 'weekly',
    weekday: WEEKDAYS.indexOf(w),
    person: person || 'anyone', topic: String(text).slice(0, 80),
    lastFired: null, createdAt: new Date().toISOString(),
  }
}

export function addRecurring(rule) {
  const all = loadRecur()
  if (!rule || !rule.id) return null
  if (!all.find((r) => r.id === rule.id)) all.push({ ...rule, enabled: true })
  saveRecur(all)
  return rule
}

export function removeRecurring(id) {
  const all = loadRecur().filter((r) => r.id !== id)
  saveRecur(all)
  return all
}

export function checkRecurring(now = new Date()) {
  const all = loadRecur()
  let changed = false
  const fired = []
  const dayKey = now.toISOString().slice(0, 10)
  const weekKey = `${now.getFullYear()}-w${Math.floor(now.getTime() / (7 * DAY))}`
  for (const r of all) {
    const key = r.cadence === 'daily' ? dayKey : r.cadence === 'weekly' && r.weekday < 0 ? dayKey : weekKey
    if (r.weekday >= 0 && r.cadence === 'weekly' && now.getDay() !== r.weekday) continue
    if (r.lastFired === key) continue
    r.lastFired = key
    changed = true
    fired.push(r)
  }
  if (changed) saveRecur(all)
  return fired
}

export function loopAction(id, action, days = 1) {
  const s = load()
  const loop = s.loops[id]
  if (!loop) return null
  if (action === 'done') loop.status = 'done'
  if (action === 'snooze') {
    loop.status = 'snoozed'
    loop.snoozedUntil = Date.now() + days * DAY
    loop.level = 0
  }
  if (action === 'not-loop') {
    loop.status = 'ignored'
    const key = String(loop.email || loop.who || '').toLowerCase()
    if (key) s.ignoredSenders[key] = { at: new Date().toISOString(), fromLoop: id }
  }
  loop.updatedAt = new Date().toISOString()
  save(s)
  return loop
}

export async function createUserLoop({ person, dueText = '', topic = '' }) {
  const s = load()
  let who = String(person || '').trim()
  let email = ''
  let threadId = `user:${who.toLowerCase()}`
  let foundTopic = topic
  try {
    const found = await searchMail(who, 5)
    const hit = (found.data || []).find((h) => isHumanAsk({ who: h.from, email: h.email, topic: h.title, snippet: h.text })) || found.data?.[0]
    if (hit) {
      threadId = hit.threadId || hit.id || threadId
      email = hit.email || ''
      who = hit.from || who
      foundTopic = foundTopic || hit.title
    }
  } catch { /* create the loop anyway; watching will attach later */ }
  const loop = {
    id: threadId, threadId, source: 'user', who, email,
    topic: foundTopic || `Reply to ${who}`,
    snippet: 'You asked to be reminded',
    createdAt: Date.now(), dueAt: parseDue(dueText), level: 0,
    status: 'open', draft: `Hi ${who.split(/\s+/)[0]}, quick follow-up when you get a moment.`,
  }
  s.loops[loop.id] = loop
  save(s)
  return { ...loop, ...dueInfo(loop) }
}

async function autoCloseStored(s) {
  // A reply arriving closes the loop with no user action.
  for (const loop of Object.values(s.loops)) {
    if (loop.status !== 'open' && loop.status !== 'snoozed') continue
    if (String(loop.id).startsWith('user:')) continue
    try {
      const t = await getThreadState(loop.threadId || loop.id)
      if (!t) continue
      if (!isHumanAsk(t)) loop.status = 'ignored-false'
      if (loop.source === 'sent-no-reply' && !t.lastFromMe) loop.status = 'closed-reply'
      if (loop.source === 'inbound-ask' && t.lastFromMe) loop.status = 'closed-reply'
      if (loop.status.startsWith('closed')) loop.updatedAt = new Date().toISOString()
    } catch { /* keep loop; next watch retries */ }
  }
}

export async function syncLoops({ extractCommitment, recurring = true } = {}) {
  if (recurring) {
    for (const r of checkRecurring()) {
      const s0 = load()
      const threadId = 'recur:' + r.id
      if (!s0.loops[threadId]) {
        s0.loops[threadId] = {
          id: threadId, threadId, source: r.person && r.person !== 'anyone' ? 'inbound-ask' : 'user',
          who: r.person || 'Someone', email: '', topic: r.topic || 'Weekly check-in',
          snippet: `Recurring: ${r.cadence}${r.weekday >= 0 ? ' ' + WEEKDAYS[r.weekday] : ''}`, createdAt: Date.now(),
          dueAt: Date.now(), level: 0, status: 'open', draft: `Quick check-in${r.person && r.person !== 'anyone' ? ' with ' + r.person : ''}?`,
        }
        save(s0)
      }
    }
  }
  const s = load()
  await autoCloseStored(s)
  const now = Date.now()
  const upsert = (cand) => {
    if (!cand?.id || s.ignoredSenders[String(cand.email || '').toLowerCase()]) return
    const prev = s.loops[cand.id]
    s.loops[cand.id] = {
      ...cand,
      dueAt: prev?.dueAt || cand.dueAt,
      level: prev?.level || 0,
      lastRemindedAt: prev?.lastRemindedAt || null,
      status: prev?.status && prev.status !== 'open' ? prev.status : 'open',
      updatedAt: new Date().toISOString(),
    }
  }

  let live = false
  try {
    const [sent, inbound] = await Promise.all([listSentThreads(10), listInboundThreads(10)])
    live = Boolean(sent.live || inbound.live)
    for (const t of sent.data || []) {
      if (!t.lastFromMe || !isHumanAsk(t)) continue
      const commitment = COMMIT.test(t.snippet || '')
      let dueAt = t.lastAt + 2 * DAY
      if (commitment) {
        dueAt = parseDue(t.snippet, t.lastAt)
        if (extractCommitment && !/(by\s|tomorrow|today|\d+\s*(day|week))/.test(String(t.snippet).toLowerCase())) {
          try {
            const extracted = await extractCommitment(t.snippet)
            const when = Date.parse(extracted || '')
            if (Number.isFinite(when)) dueAt = when
          } catch { /* deterministic due stays */ }
        }
      }
      upsert({
        id: t.id, threadId: t.id, source: commitment ? 'commitment' : 'sent-no-reply',
        who: t.who, email: t.email, topic: t.topic, snippet: t.snippet,
        createdAt: t.lastAt, dueAt, draft: nudgeDraft({ who: t.who, topic: t.topic, source: 'sent-no-reply' }, 1),
      })
    }
    for (const t of inbound.data || []) {
      if (t.lastFromMe || !isHumanAsk(t)) continue
      upsert({
        id: t.id, threadId: t.id, source: 'inbound-ask',
        who: t.who, email: t.email, topic: t.topic, snippet: t.snippet,
        createdAt: t.lastAt, dueAt: t.lastAt + 2 * DAY,
        draft: nudgeDraft({ who: t.who, topic: t.topic, source: 'inbound-ask' }, 1),
      })
    }
  } catch (e) {
    console.warn('[loops] watch failed:', String(e?.message || e).slice(0, 120))
  }
  save(s)

  // Escalation ladder: quiet mention -> staged nudge -> final tone.
  // Cap: at most one reminder per loop per day; quiet hours hold escalation.
  const staged = []
  const quiet = quietNow()
  const current = load()
  for (const loop of Object.values(current.loops)) {
    if (loop.status !== 'open' && loop.status !== 'snoozed') continue
    const info = dueInfo(loop, now)
    if (!info.overdue || quiet) continue
    if (loop.lastRemindedAt && now - loop.lastRemindedAt < DAY) continue
    loop.level = Math.min(2, (loop.level || 0) + 1)
    loop.lastRemindedAt = now
    loop.draft = nudgeDraft(loop, loop.level)
    const item = enqueue('reply', { loopId: loop.id, to: loop.who, subject: 'Re: ' + loop.topic, text: loop.draft }, `loop level ${loop.level}`)
    staged.push(item.id)
  }
  save(current)
  return { live, loops: listLoops(), staged, policy: { defaultHours: 48, capPerDay: 1, quietHours: `${process.env.QUIET_START || 22}:00-${process.env.QUIET_END || 8}:00`, quietNow: quiet } }
}
