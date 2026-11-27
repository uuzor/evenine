// Dynamic view templates: voice-named collections over mail + calendar +
// Notion + Slack, each item pre-summarized so the glasses never wait on an LLM.
// Relations link any item to the others via person / keyword overlap.
import {
  listUnread, getMessageDetail, listNextEvents, listNotionRecent,
  listSlackRecent, searchMail, searchWorkspace, searchSlack,
} from './integrations.mjs'
import { summarizeMail, inboxDigest } from './work.mjs'
import { askAgent } from './agent.mjs'
import { MOCK } from './tools.mjs'

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim()
const STOP = new Set(['what', 'which', 'when', 'with', 'from', 'that', 'this', 'have', 'about', 'show', 'emails', 'email', 'mail', 'inbox', 'summary', 'summarize', 'digest', 'notes', 'note', 'meeting', 'meetings', 'calendar', 'slack', 'notion', 'related', 'relation', 'between', 'there', 'their', 'please', 'today', 'tomorrow'])

export function keywordsOf(s) {
  return clean(s).toLowerCase().split(/[^a-z0-9@.]+/)
    .filter((w) => w.length > 3 && !STOP.has(w))
    .slice(0, 12)
}

function slackItem(m) {
  const text = clean(m.text)
  return {
    id: 'slack:' + m.id, threadId: 'slack:' + m.id, kind: 'slack', sourceLabel: 'Slack',
    who: clean(m.from), topic: `${clean(m.channel)}: ${text.slice(0, 60)}`,
    summary: text.slice(0, 160), ask: 'Reply in Slack (staged)',
    draft: '', reason: 'Slack mention', important: true, date: m.ts || '',
  }
}

function calItem(ev) {
  return {
    id: 'cal:' + (ev.key || ev.title), kind: 'calendar', sourceLabel: 'Calendar',
    who: 'Calendar', topic: `${ev.time} ${clean(ev.title)}`.slice(0, 90),
    summary: `With ${clean(ev.with)}${ev.location ? ' · ' + clean(ev.location) : ''}. ${clean(ev.description)}`.slice(0, 180),
    ask: 'Prep or move this meeting', reason: 'Next meeting', important: true, draft: '',
  }
}

function notionItem(n) {
  return {
    id: 'notion:' + n.title, kind: 'notion', sourceLabel: 'Notion',
    who: 'Notion', topic: clean(n.title).slice(0, 90),
    summary: clean(n.text).slice(0, 160), ask: 'Make a task from this',
    reason: 'Notion update', important: true, draft: '',
  }
}

// "Show me emails from Jane" -> every Jane thread, each with its summary.
export async function personView(name, limit = 8) {
  const who = clean(name).replace(/[.!?]+$/, '')
  if (!who) return { title: 'Nobody named', items: [], text: 'Say a name: show me emails from Jane.' }
  const [mail, slack, cal, notion] = await Promise.all([
    inboxDigest(15, true).catch(() => ({ allItems: [] })),
    listSlackRecent(12).catch(() => ({ data: [] })),
    listNextEvents(8).catch(() => ({ data: [] })),
    listNotionRecent(6).catch(() => ({ data: [] })),
  ])
  const needle = who.toLowerCase().split(/\s+/)[0]
  const mails = (mail.allItems || []).filter((m) =>
    `${m.who} ${m.topic}`.toLowerCase().includes(needle))
  const slacks = (slack.data || []).filter((m) =>
    `${m.from} ${m.text}`.toLowerCase().includes(needle)).map(slackItem)
  const cals = (cal.data || []).filter((e) =>
    `${e.title} ${e.with}`.toLowerCase().includes(needle)).map(calItem)
  const notions = (notion.data || []).filter((n) =>
    `${n.title} ${n.text}`.toLowerCase().includes(needle)).map(notionItem)
  // Live Gmail search as a second net for names the digest window missed.
  if (!mails.length) {
    try {
      const found = await searchMail(`from:${who}`, 5)
      for (const h of found.data || []) {
        if (!h.id) continue
        mails.push({
          id: h.id, threadId: h.threadId || h.id, who: clean(h.from), topic: clean(h.title),
          summary: clean(h.text).slice(0, 140), ask: 'Needs your reply',
          category: 'needs-reply', reason: `From ${who}`, important: true,
          draft: 'Thanks — will follow up.', kind: 'mail', sourceLabel: 'Mail',
        })
      }
    } catch { /* digest results are enough */ }
  }
  const items = [...mails.map((m) => ({ ...m, kind: m.kind || 'mail', sourceLabel: m.sourceLabel || 'Mail' })), ...slacks, ...cals, ...notions].slice(0, limit)
  if (!items.length) {
    return { title: `Nothing from ${who}`, items: [], text: `Nothing from ${who} in mail, Slack, calendar, or Notion.` }
  }
  const lines = items.slice(0, 3).map((i, n) => `${n + 1}. ${i.sourceLabel}: ${i.topic}`)
  return {
    title: `From ${who} · ${items.length}`,
    items,
    allItems: items,
    text: `${items.length} from ${who}. ${lines.join(' ')}`,
  }
}

export async function calendarSummary(limit = 5) {
  const cal = await listNextEvents(limit).catch(() => ({ data: [] }))
  const items = (cal.data || []).map(calItem)
  if (!items.length) return { title: 'No meetings', items: [], text: 'Nothing on the calendar.' }
  const lines = items.slice(0, 3).map((i, n) => `${n + 1}. ${i.topic}`)
  return { title: `Next ${items.length} meetings`, items, allItems: items, text: `${items.length} upcoming. ${lines.join(' ')}` }
}

export async function notionSummary(limit = 4) {
  const n = await listNotionRecent(limit).catch(() => ({ data: [] }))
  const items = (n.data || []).map(notionItem)
  if (!items.length) return { title: 'No notes', items: [], text: 'No recent Notion updates.' }
  return { title: `${items.length} Notion updates`, items, allItems: items, text: `${items.length} Notion updates. 1. ${items[0].topic}` }
}

export async function slackSummary(filter = '', limit = 6) {
  const s = await listSlackRecent(12).catch(() => ({ data: [] }))
  const needle = clean(filter).toLowerCase().split(/\s+/).find((w) => w.length > 2) || ''
  const items = (s.data || [])
    .filter((m) => !needle || `${m.from} ${m.channel} ${m.text}`.toLowerCase().includes(needle))
    .slice(0, limit).map(slackItem)
  if (!items.length) return { title: 'No Slack', items: [], text: needle ? `Nothing in Slack matching ${filter}.` : 'Nothing new in Slack.' }
  return { title: needle ? `Slack · ${filter} · ${items.length}` : `Slack · ${items.length} recent`, items, allItems: items, text: `${items.length} Slack messages. 1. ${items[0].who}: ${items[0].topic}` }
}

function describe(item) {
  return `${item?.who || ''} ${item?.topic || ''} ${item?.summary || ''}`
}

// Relations: what else touches this item? Same person, shared keywords,
// same meeting title. Returns scored links with a plain-words reason.
export async function relatedFor(refId) {
  const id = String(refId || '')
  // Resolve the reference item from wherever it lives.
  let ref = null
  if (id.startsWith('cal:') || id.startsWith('notion:') || id.startsWith('slack:')) {
    const [cal, notion, slack] = await Promise.all([
      listNextEvents(8).catch(() => ({ data: [] })),
      listNotionRecent(6).catch(() => ({ data: [] })),
      listSlackRecent(12).catch(() => ({ data: [] })),
    ])
    const pool = [
      ...(cal.data || []).map(calItem),
      ...(notion.data || []).map(notionItem),
      ...(slack.data || []).map(slackItem),
    ]
    ref = pool.find((i) => i.id === id) || null
  }
  if (!ref && id) {
    try {
      const d = await getMessageDetail(id.replace(/^mail:/, ''))
      ref = {
        id, kind: 'mail', sourceLabel: 'Mail', who: d.detail.who, topic: d.detail.topic,
        summary: String(d.detail.body || '').slice(0, 200),
      }
    } catch { /* fall through to digest search */ }
  }
  if (!ref) {
    const dg = await inboxDigest(15, true).catch(() => ({ allItems: [] }))
    ref = (dg.allItems || []).find((i) => i.id === id || i.threadId === id)
      || (dg.allItems || []).find((i) => `${i.who} ${i.topic}`.toLowerCase().includes(id.toLowerCase().split(/\s+/)[0] || ''))
      || null
  }
  if (!ref) return { ref: null, items: [], text: 'Could not find that item — open it first, then ask for relations.' }
  const refTerms = new Set(keywordsOf(describe(ref)))
  const refWho = clean(ref.who).toLowerCase().split(/\s+/)[0]
  const [mail, cal, notion, slack] = await Promise.all([
    inboxDigest(15, true).catch(() => ({ allItems: [] })),
    listNextEvents(8).catch(() => ({ data: [] })),
    listNotionRecent(6).catch(() => ({ data: [] })),
    listSlackRecent(12).catch(() => ({ data: [] })),
  ])
  const pool = [
    ...(mail.allItems || []).filter((m) => m.id !== ref.id).map((m) => ({ ...m, kind: 'mail', sourceLabel: 'Mail' })),
    ...(cal.data || []).map(calItem),
    ...(notion.data || []).map(notionItem),
    ...(slack.data || []).map(slackItem),
  ].filter((i) => i.id !== ref.id)
  const scored = []
  for (const cand of pool) {
    const candTerms = new Set(keywordsOf(describe(cand)))
    const shared = [...refTerms].filter((t) => candTerms.has(t))
    const samePerson = refWho && refWho.length > 2 && describe(cand).toLowerCase().includes(refWho)
    const score = shared.length * 2 + (samePerson ? 3 : 0)
    if (!score) continue
    scored.push({
      ...cand,
      reason: samePerson && shared.length
        ? `Same person + ${shared.slice(0, 2).join(', ')}`
        : samePerson ? `Same person: ${ref.who}` : `Shares: ${shared.slice(0, 2).join(', ')}`,
      _score: score,
    })
  }
  scored.sort((a, b) => b._score - a._score)
  const items = scored.slice(0, 5).map(({ _score, ...rest }) => rest)
  const head = `${ref.sourceLabel || 'Item'}: ${ref.topic}`
  if (!items.length) return { ref, items: [], text: `${head} — nothing else connects to it yet.` }
  return {
    ref,
    items,
    allItems: items,
    text: `${head} connects to ${items.length}: 1. ${items[0].sourceLabel} ${items[0].topic} (${items[0].reason}).`,
  }
}

// Agent research: "research Q4 budget" gathers evidence across every source,
// then the agent compresses it to a cited brief. Evidence is deterministic
// (same query, same evidence); only the wording is the agent's job.
function mailEvidence(h, n) {
  return {
    id: h.id || `mail-ev:${n}`, threadId: h.threadId || h.id || `mail-ev:${n}`,
    kind: 'mail', sourceLabel: 'Mail', who: clean(h.from || h.email || 'Mail'),
    topic: clean(h.title).slice(0, 90), summary: clean(h.text).slice(0, 160),
    ask: 'Needs your reply', reason: `Evidence ${n}`, important: true, draft: '',
  }
}

export async function researchTopic(q, limit = 6) {
  const query = clean(q).replace(/[.!?]+$/, '')
  if (!query) return { title: 'Research what?', items: [], text: 'Say what to research: research Q4 budget.' }
  const terms = new Set(keywordsOf(query))
  const [mail, notes, slack, cal] = await Promise.all([
    searchMail(query, 5).catch(() => ({ data: [] })),
    searchWorkspace(query).catch(() => ({ data: [] })),
    searchSlack(query, 5).catch(() => ({ data: [] })),
    listNextEvents(8).catch(() => ({ data: [] })),
  ])
  const items = []
  for (const h of (mail.data || []).slice(0, 3)) items.push(mailEvidence(h, items.length + 1))
  for (const n of (notes.data || []).slice(0, 2)) {
    items.push({
      id: 'notion:' + n.title, kind: 'notion', sourceLabel: 'Notion', who: 'Notion',
      topic: clean(n.title).slice(0, 90), summary: clean(n.text).slice(0, 160),
      ask: 'Make a task from this', reason: `Evidence ${items.length + 1}`, important: true, draft: '',
    })
  }
  for (const m of (slack.data || []).slice(0, 2)) items.push({ ...slackItem(m), reason: `Evidence ${items.length + 1}` })
  for (const e of (cal.data || [])) {
    if (items.length >= limit) break
    const hay = `${e.title} ${e.with} ${e.description || ''}`.toLowerCase()
    if ([...terms].some((t) => hay.includes(t))) items.push({ ...calItem(e), reason: `Evidence ${items.length + 1}` })
  }
  const evidence = items.slice(0, limit)
  if (!evidence.length) {
    return { title: `Research · ${query}`.slice(0, 40), items: [], text: `Nothing on "${query}" in mail, notes, Slack, or calendar.` }
  }
  // Synthesis only: the agent compresses numbered evidence, never freelances.
  const numbered = evidence.map((e, n) => `[${n + 1}] ${e.sourceLabel}: ${e.topic} — ${e.summary}`).join('\n')
  let synthesis = evidence.slice(0, 2).map((e) => `${e.sourceLabel}: ${e.topic}`).join(' · ')
  try {
    const out = await askAgent(
      `Work research: "${query}". Using ONLY these notes, answer in <90 words, citing [n]:\n${numbered.slice(0, 1500)}`,
      'research',
    )
    if (String(out || '').trim()) synthesis = String(out).slice(0, 400)
  } catch { /* extractive fallback stands */ }
  return {
    title: `Research · ${query}`.slice(0, 40),
    items: evidence,
    allItems: evidence,
    synthesis,
    text: `${synthesis} 1. ${evidence[0].sourceLabel}: ${evidence[0].topic}`.slice(0, 240),
  }
}

// Agent prefill: one short brief line per item, computed once per collection so
// the glasses render instantly. Deterministic extractive fallback; the agent
// only narrates when the user asks "why does this matter".
export function prefillBrief(items) {
  return (items || []).map((i) => {
    const ask = clean(i.ask)
    const why = clean(i.reason || i.why)
    return { id: i.id, brief: `${i.sourceLabel || 'Item'}: ${clean(i.topic).slice(0, 60)} — ${ask || why || 'FYI'}`.slice(0, 140) }
  })
}

export { MOCK }
