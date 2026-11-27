// P0/P1 work intelligence: open loops, meeting context, unified ask.
// Deterministic and fast first; the agent only narrates when needed.
import { getCalendarEvent, searchMail, searchWorkspace, listUnread, getMessageDetail, listNextEvents, listNotionRecent, searchSlack } from './integrations.mjs'
import { syncLoops } from './loops.mjs'
import { scoreMail } from './focus.mjs'
import { hiddenMailIds } from './triage.mjs'
import { classifyMail, classifyRule } from './categories.mjs'

const MOCK_LOOPS = [
  { id: 'loop-aisha-q3', who: 'Aisha', topic: 'Q3 report', ageDays: 3, kind: 'no-reply', draft: 'Quick ping: any update on Q3?' },
  { id: 'loop-tvm-demo', who: 'TVM', topic: 'Demo Day slot', ageDays: 2, kind: 'unfulfilled', draft: 'Quick ping: can we confirm the slot?' },
]

export async function getOpenLoops() {
  const out = await syncLoops()
  if (out.loops.length) return out
  if (!out.live) return { ...out, loops: MOCK_LOOPS.map((l) => ({ ...l, dueAt: Date.now() - l.ageDays * 86400000, level: 1, state: 'due', dueLabel: `Due ${l.ageDays}d ago` })) }
  return out
}

function termsFor(meeting) {
  const stop = new Set(['sync', 'with', 'meeting', 'call', 'the', 'and'])
  const fromTitle = String(meeting?.title || '').split(/[^a-z0-9]+/i).filter((w) => w.length > 2 && !stop.has(w.toLowerCase()))
  const fromWho = String(meeting?.with || '').split(/[^a-z0-9@.]+/i).filter((w) => w.length > 2)
  return [...new Set([...fromTitle, ...fromWho])].slice(0, 4)
}

export async function getMeetingContext(meeting, knownLoops = null) {
  if (!meeting) return { goal: 'No meeting scheduled', lastDecision: 'Nothing found', openLoop: 'Nothing waiting' }
  const terms = termsFor(meeting)
  const q = terms.join(' ') || meeting.title
  const [notes, mail, loops] = await Promise.all([
    searchWorkspace(q).catch(() => ({ data: [] })),
    searchMail(q, 3).catch(() => ({ data: [] })),
    knownLoops ? Promise.resolve({ loops: knownLoops }) : getOpenLoops().catch(() => ({ loops: [] })),
  ])
  const note = notes.data?.[0]
  const mailHit = mail.data?.[0]
  const loop = (loops.loops || []).find((l) =>
    terms.some((t) => `${l.who} ${l.topic}`.toLowerCase().includes(t.toLowerCase())),
  ) || loops.loops?.[0]
  return {
    goal: String(meeting.note || `Discuss ${meeting.title}`).replace(/^AI:\s*/i, '').slice(0, 180),
    lastDecision: note ? `${note.title}: ${note.text}`.slice(0, 220) : mailHit ? mailHit.text.slice(0, 220) : 'Nothing found yet',
    openLoop: loop ? `${loop.who} - ${loop.topic} - ${loop.ageDays}d` : 'Nothing waiting',
    sources: [
      ...(note ? [{ source: 'Notion', title: note.title }] : []),
      ...(mailHit ? [{ source: 'Gmail', title: mailHit.title }] : []),
    ],
  }
}

export async function unifiedSearch(q) {
  const query = String(q || '').trim()
  const wantsMeeting = /next|meeting|calendar|schedule|when/i.test(query)
  const [notes, mail, cal, slack] = await Promise.all([
    searchWorkspace(query).catch(() => ({ live: false, data: [] })),
    searchMail(query, 3).catch(() => ({ live: false, data: [] })),
    wantsMeeting ? getCalendarEvent().catch(() => ({ data: null })) : Promise.resolve({ data: null }),
    searchSlack(query, 3).catch(() => ({ live: false, data: [] })),
  ])
  let hits = []
  if (cal.data) hits.push({ source: 'Calendar', title: `${cal.data.time} ${cal.data.title}`, text: `With ${cal.data.with}. ${cal.data.note}` })
  for (const n of notes.data || []) hits.push({ source: 'Notion', title: n.title, text: n.text })
  for (const m of mail.data || []) hits.push(m)
  for (const s of slack.data || []) hits.push(s)
  const stop = new Set(['what', 'which', 'when', 'find', 'search', 'the', 'and', 'for', 'with', 'from', 'that', 'this', 'have', 'about', 'notes', 'note', 'mail', 'email'])
  const terms = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !stop.has(w))
  if (terms.length && !wantsMeeting) {
    const relevant = hits.filter((h) => terms.some((t) => `${h.source} ${h.title} ${h.text}`.toLowerCase().includes(t)))
    hits = relevant.length ? relevant : hits.filter((h) => h.source === 'Calendar')
  }
  const top = hits[0]
  return {
    hits: hits.slice(0, 5),
    // Cited answer: the note's title IS the citation, always attached.
    citation: top ? { source: top.source, title: top.title } : null,
    answer: top ? `"${top.title}" (${top.source}) — ${String(top.text).slice(0, 140)}` : 'Nothing found in Gmail, Notion, Slack, or Calendar.',
  }
}

const cleanText = (s) => String(s || '').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const sentences = (s) => cleanText(s).split(/(?<=[.!?])\s+/).filter(Boolean)

const URGENT = /(urgent|failed|failure|security|payment|invoice|renewal|action required|deadline|expires?|destroy|suspend|overdue|balance)/i
const BULK_SENDER = /(digest|newsletter|job alerts?|linkedin|quora|daily\.dev|notion team|tokenrouter|figma|unstop|medium|substack|product hunt)/i

// Screen ranking: REPLY before ACTION before KEEP — a question decays while
// a document keeps until you batch it. Ties break on importance score.
const ACTION_RANK = { REPLY: 0, ACTION: 1, KEEP: 2, ARCHIVE: 3 }
export function compareImportance(a, b) {
  const ra = ACTION_RANK[a.action] ?? 2
  const rb = ACTION_RANK[b.action] ?? 2
  return ra - rb || (b.importance || 0) - (a.importance || 0)
}

export function summarizeMail(mail) {
  const scored = scoreMail(mail)
  const text = cleanText(mail.snippet || '')
  const askSentence = sentences(text).find((x) => /(\?|please|can you|could you|deadline|by\s|need|review|approve|confirm)/i.test(x))
  const bulk = BULK_SENDER.test(`${mail.from || ''} ${mail.email || ''} ${mail.subj || ''}`)
  const urgent = URGENT.test(`${mail.subj || ''} ${text}`)
  const receipt = /(transfer successful|receipt|payment received|transaction successful|order confirmed)/i.test(`${mail.subj || ''} ${text}`)
  const ruled = classifyRule({ ...mail, snippet: text })
  // A stated deadline outranks a plain ask: it decays fastest.
  const deadline = ruled.rule === 'ask+deadline' ? 3 : 0
  let importance = (scored.score || 0) + (urgent ? 4 : 0) + (bulk ? -6 : 0) + (receipt ? -6 : 0) + deadline
  const important = !bulk && (scored.focus || importance >= 4 || (scored.action && importance >= 2))
  const bucket = classifyMail({ ...mail, snippet: text })
  const filed = bucket.id !== 'fyi' && bucket.id !== 'ask'
  const why = scored.focus ? scored.why : filed ? `Filed: ${bucket.label}` : urgent ? 'Urgent: action needed' : scored.action ? 'Needs your reply' : 'Update only'
  // The rule name leads: the decision is auditable on the lens itself.
  const reason = `${ruled.rule} · ${why}`.slice(0, 90)
  return {
    id: mail.id, threadId: mail.threadId || mail.id, who: cleanText(mail.from), topic: cleanText(mail.subj),
    summary: (sentences(text)[0] || text).slice(0, 140),
    ask: (askSentence || (scored.action ? 'Needs your reply' : 'Update only')).slice(0, 140),
    category: important ? 'needs-reply' : 'update', bucket: bucket.id, bucketLabel: bucket.label,
    rule: ruled.rule, action: ruled.action,
    why: scored.why, reason, important, importance,
    draft: cleanText(mail.draft || 'Thanks - will follow up.').replace(/^Reply:\s*/i, ''),
  }
}

export async function inboxDigest(limit = 10, all = false) {
  const out = await listUnread(limit)
  const hidden = hiddenMailIds()
  const candidates = (out.data || []).filter((m) => !hidden.has(m.id)).map(summarizeMail)
    .sort(compareImportance)
  const importantItems = candidates.filter((i) => i.important)
  const items = all ? candidates : importantItems
  const updates = candidates.length - importantItems.length
  const lines = items.slice(0, 3).map((i, idx) => `${idx + 1}. ${i.who}: ${i.topic}`)
  return {
    live: out.live, total: items.length, checked: candidates.length, updates, needs: importantItems.length,
    items, allItems: candidates,
    text: items.length
      ? `${importantItems.length} important, ${updates} updates hidden. ${lines.join(' ')}`
      : `No important mail. ${updates} updates hidden.`,
  }
}

export async function inboxDetail(id) {
  const out = await getMessageDetail(id)
  const d = out.detail
  const parts = sentences(d.body)
  const asks = parts.filter((x) => /(\?|please|can you|could you|deadline|by\s|need|review|approve|confirm|send)/i.test(x)).slice(0, 3)
  return {
    live: out.live,
    item: {
      id: d.id, threadId: d.threadId || d.id, who: cleanText(d.who), topic: cleanText(d.topic), date: d.date || '',
      summary: parts.slice(0, 2).join(' ').slice(0, 300) || cleanText(d.body).slice(0, 300),
      ask: (asks.join(' ') || 'No clear ask. Update only.').slice(0, 240),
      draft: 'Thanks - I have it. I will follow up shortly.',
      body: cleanText(d.body).slice(0, 1200),
    },
  }
}

export async function combinedCatchup() {
  const [mail, cal, notion] = await Promise.all([
    inboxDigest(10).catch(() => ({ items: [], allItems: [], needs: 0, updates: 0, checked: 0 })),
    listNextEvents(5).catch(() => ({ data: [] })),
    listNotionRecent(3).catch(() => ({ data: [] })),
  ])
  const items = []
  for (const m of mail.items || []) items.push({ ...m, kind: 'mail', sourceLabel: 'Mail' })
  const next = (cal.data || [])[0]
  if (next) {
    items.push({
      id: 'cal:' + (next.key || next.title), kind: 'calendar', sourceLabel: 'Calendar',
      who: 'Calendar', topic: `${next.time} ${next.title}`,
      summary: `With ${next.with}${next.location ? ' · ' + next.location : ''}. ${next.description || ''}`.slice(0, 180),
      ask: 'Prep or move this meeting', reason: 'Next meeting', important: true, draft: '',
    })
  }
  for (const n of (notion.data || []).slice(0, 2)) {
    items.push({
      id: 'notion:' + n.title, kind: 'notion', sourceLabel: 'Notion',
      who: 'Notion', topic: n.title,
      summary: cleanText(n.text).slice(0, 160), ask: 'Make a task from this', reason: 'Notion update', important: true, draft: '',
    })
  }
  return {
    items,
    mailItems: mail.items || [], allMail: mail.allItems || [],
    counts: { mail: mail.needs || 0, calendar: cal.data?.length ? 1 : 0, notion: Math.min(2, notion.data?.length || 0), updates: mail.updates || 0 },
    live: { mail: mail.live === true, calendar: cal.live === true, notion: notion.live === true },
    text: `${mail.needs || 0} important mail, ${cal.data?.length ? '1 meeting next' : 'no meeting'}, ${(notion.data || []).length} Notion updates.`,
  }
}

export function parseOutcome(text, meetingTitle = 'Meeting') {
  const raw = String(text || '').trim()
  const owner = raw.match(/\b([A-Z][a-z]+)\s+owns?\b/i)?.[1] || raw.match(/\bowner[:\s]+([A-Za-z]+)/i)?.[1] || ''
  const deadline = raw.match(/\b(by\s+(?:tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|eod|noon)|tomorrow|friday|monday|next week)\b/i)?.[1] || ''
  let decision = raw.replace(/^.*?\bdecision(?:\s+is)?[:\s]+/i, '')
  const ownMatch = decision.match(/\b[A-Z][a-z]+\s+owns?\s+(.+)/i)
  if (ownMatch) decision = ownMatch[1]
  decision = decision
    .replace(/\bby\s+(?:tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|eod|noon)\b.*$/i, '')
    .trim() || raw
  return {
    decision: decision.slice(0, 180),
    owner,
    deadline,
    taskTitle: `${owner ? owner + ': ' : ''}${decision}${deadline ? ' (' + deadline + ')' : ''}`.slice(0, 180),
    followup: `Following up on ${meetingTitle}: ${decision}${owner ? ` Owner: ${owner}.` : ''}${deadline ? ` Due ${deadline}.` : ''}`.slice(0, 300),
  }
}
