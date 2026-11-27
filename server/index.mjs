// G2 Work Brief backend — Mastra harness + Nvidia, mock-first.
//   npm run server  -> http://localhost:8787
// Keys live here only (server/.env). Glasses app talks to these endpoints;
// app.json whitelists http://localhost:8787.
import http from 'node:http'
import { MODEL_ID, GEN_OPTS, threadFor, askAgent, workBriefAgent } from './mastra/agent.mjs'
import { MOCK, getBriefTool, getInboxTool, searchNotesTool, queueActionTool } from './mastra/tools.mjs'
import { runSnapshot, readSnapshot, snapshotFresh } from './mastra/briefing.mjs'
import { listQueue, decide, enqueue, listOutbox, cancelOutbox, cancelLatestOutbox, rearmOutbox } from './mastra/queue.mjs'
import { getCloseout } from './mastra/day.mjs'
import { addRecurring, parseRecurring, listRecurring } from './mastra/loops.mjs'
import { matchCategory, addCustomCategory, listCustomCategories } from './mastra/categories.mjs'
import { getMeetingContext, unifiedSearch, parseOutcome, inboxDigest, inboxDetail, combinedCatchup } from './mastra/work.mjs'
import { personView, calendarSummary, notionSummary, slackSummary, relatedFor, prefillBrief, researchTopic } from './mastra/views.mjs'
import { syncLoops, listLoops, loopAction, createUserLoop } from './mastra/loops.mjs'
import { getFocusRules, addFocusRule, setQuiet } from './mastra/focus.mjs'
import { triageMail } from './mastra/triage.mjs'

const PORT = Number(process.env.PORT || 8787)

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
  res.end(JSON.stringify(obj))
}

function readBody(req) {
  return new Promise((resolve) => {
    let s = ''
    req.on('data', (c) => (s += c))
    req.on('end', () => {
      try { resolve(JSON.parse(s || '{}')) } catch { resolve({}) }
    })
  })
}

async function runTool(tool, input) {
  try {
    // createTool execute(inputData, context)
    return await tool.execute(input, {})
  } catch (e) {
    return { _error: String(e?.message || e) }
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Allow-Headers': '*' })
    return res.end()
  }
  const url = new URL(req.url, 'http://x')
  const thread = threadFor(req)

  if (url.pathname === '/health') {
    return json(res, 200, {
      ok: true, mock: true, harness: 'mastra', memory: 'libsql:.mastra.db',
      model: MODEL_ID, hasNvidia: Boolean(process.env.NVIDIA_API_KEY),
    })
  }

  if (url.pathname === '/api/brief' && req.method === 'GET') {
    const meeting = await runTool(getBriefTool, {})
    return json(res, 200, { meeting: meeting.time ? meeting : MOCK.meeting, source: meeting._error ? 'mock' : 'tool' })
  }

  if (url.pathname === '/api/inbox' && req.method === 'GET') {
    const out = await runTool(getInboxTool, { limit: Number(url.searchParams.get('limit') || 5) })
    return json(res, 200, { mails: out.mails || MOCK.mails, source: out._error ? 'mock' : 'tool' })
  }

  if (url.pathname === '/api/catchup' && req.method === 'GET') {
    return json(res, 200, await combinedCatchup())
  }

  if (url.pathname === '/api/inbox/digest' && req.method === 'GET') {
    return json(res, 200, await inboxDigest(Number(url.searchParams.get('limit') || 10)))
  }

  const dm = url.pathname.match(/^\/api\/inbox\/([^/]+)\/detail$/)
  if (dm && req.method === 'GET') {
    return json(res, 200, await inboxDetail(decodeURIComponent(dm[1])))
  }

  if (url.pathname === '/api/loops' && req.method === 'GET') {
    const out = url.searchParams.get('fast') === '1' ? { loops: listLoops() } : await syncLoops()
    return json(res, 200, out)
  }

  if (url.pathname === '/api/loops/remind' && req.method === 'POST') {
    const { person, dueText, topic } = await readBody(req)
    if (!person) return json(res, 400, { error: 'person required' })
    const loop = await createUserLoop({ person: String(person), dueText: String(dueText || ''), topic: String(topic || '') })
    return json(res, 200, { loop })
  }

  const lm = url.pathname.match(/^\/api\/loops\/([^/]+)\/action$/)
  if (lm && req.method === 'POST') {
    const { action, days } = await readBody(req)
    const loop = loopAction(decodeURIComponent(lm[1]), String(action || 'done'), Number(days || 1))
    if (!loop) return json(res, 404, { error: 'loop not found' })
    return json(res, 200, { loop, loops: listLoops() })
  }

  if (url.pathname === '/api/meeting/context' && req.method === 'GET') {
    const snap = readSnapshot()
    const meeting = snap?.meeting || (await runTool(getBriefTool, {}))
    const context = await getMeetingContext(meeting)
    return json(res, 200, { meeting, context })
  }

  if (url.pathname === '/api/ask' && req.method === 'POST') {
    const { q } = await readBody(req)
    const out = await unifiedSearch(String(q || ''))
    return json(res, 200, { ...out, source: 'gmail+notion+calendar' })
  }

  if (url.pathname === '/api/focus' && req.method === 'GET') {
    return json(res, 200, getFocusRules())
  }

  if (url.pathname === '/api/focus' && req.method === 'POST') {
    const { type, value, quiet } = await readBody(req)
    if (quiet !== undefined) return json(res, 200, setQuiet(Boolean(quiet)))
    return json(res, 200, addFocusRule(String(type || 'keyword'), String(value || '')))
  }

  if (url.pathname === '/api/outcome' && req.method === 'POST') {
    const { text, meetingTitle } = await readBody(req)
    const parsed = parseOutcome(String(text || ''), String(meetingTitle || readSnapshot()?.meeting?.title || 'Meeting'))
    const task = enqueue('task', { title: parsed.taskTitle, decision: parsed.decision, owner: parsed.owner, deadline: parsed.deadline }, 'meeting outcome')
    const mail = enqueue('reply', { subject: 'Re: ' + String(meetingTitle || readSnapshot()?.meeting?.title || 'Meeting'), text: parsed.followup }, 'meeting outcome')
    return json(res, 200, { parsed, staged: [task.id, mail.id] })
  }

  if (url.pathname === '/api/inbox/triage' && req.method === 'POST') {
    const { id, action } = await readBody(req)
    const saved = triageMail(String(id || ''), String(action || 'defer'))
    if (!saved) return json(res, 400, { error: 'id required' })
    return json(res, 200, { ok: true, id, action: saved.action })
  }

  if (url.pathname === '/api/notes/search' && req.method === 'POST') {
    const { q } = await readBody(req)
    const query = String(q || 'What needs me before my next meeting?')
    // Fast path first (live Notion, no LLM) — glasses can't wait 90s+.
    const toolOut = await runTool(searchNotesTool, { q: query })
    const fast = { answer: toolOut.answer, hits: toolOut.hits || MOCK.notes, source: toolOut._error ? 'mock' : 'live-notion' }
    if (url.searchParams.get('agent') !== '1') return json(res, 200, fast)
    try {
      const text = await askAgent(
        `Use search-notes for: "${query}". Then answer in <25 words for 576x288 glasses, ending with the suggested tap action.`,
        thread,
      )
      return json(res, 200, { answer: text, hits: fast.hits, source: 'mastra+nvidia' })
    } catch (e) {
      return json(res, 200, { ...fast, source: 'mock', error: String(e?.message || e).slice(0, 200) })
    }
  }

  if (url.pathname === '/api/ai/brief' && req.method === 'POST') {
    const { text } = await readBody(req)
    const input = String(text || '3 unread, 1 meeting at 10:30')
    try {
      const summary = await askAgent(
        `Summarize for G2 glasses in <25 words (one fact + one action): ${input}`,
        thread,
      )
      return json(res, 200, { summary, source: 'mastra+nvidia' })
    } catch (e) {
      return json(res, 200, { summary: `Brief: ${input.slice(0, 120)}… (ai error, mock fallback)`, source: 'mock', error: String(e?.message || e).slice(0, 200) })
    }
  }

  if (url.pathname === '/api/agent/generate' && req.method === 'POST') {
    const { prompt, debug } = await readBody(req)
    try {
      const gen = await workBriefAgent.generate(String(prompt || 'Say hi in <15 words.'), {
        ...GEN_OPTS,
        memory: { resource: 'g2-user', thread },
      })
      const out = { text: gen.text, model: MODEL_ID, source: 'mastra+nvidia' }
      if (debug) {
        out.finishReason = gen.finishReason
        out.steps = (gen.steps || []).map((s) => ({ finish: s.finishReason, text: (s.text || '').slice(0, 200), tools: (s.toolCalls || []).map((t) => t?.payload?.toolName || t?.toolName) }))
        out.toolCalls = (gen.toolCalls || []).length
        out.usage = gen.usage
      }
      return json(res, 200, out)
    } catch (e) {
      return json(res, 500, { error: String(e?.message || e).slice(0, 300) })
    }
  }

  if (url.pathname === '/api/snapshot' && req.method === 'GET') {
    let snap = readSnapshot()
    if (!snap || !snapshotFresh(15)) {
      // Stale-while-revalidate: serve what we have, refresh in background.
      runSnapshot(snap ? 'refresh' : 'cold-start').catch((e) =>
        console.warn('[snapshot] background failed:', String(e?.message || e).slice(0, 100)),
      )
    }
    if (!snap) return json(res, 200, { at: null, digest: 'Warming up — TAP to browse live.', queue: 0, mails: [], meeting: null })
    return json(res, 200, { ...snap, fresh: snapshotFresh(15) })
  }

  if (url.pathname === '/api/queue' && req.method === 'GET') {
    return json(res, 200, { pending: listQueue() })
  }

  if (url.pathname === '/api/outbox' && req.method === 'GET') {
    return json(res, 200, { pending: listOutbox() })
  }

  if (url.pathname === '/api/outbox/cancel' && req.method === 'POST') {
    const { id } = await readBody(req)
    const done = id ? cancelOutbox(String(id)) : cancelLatestOutbox()
    if (!done) return json(res, 404, { error: 'nothing to undo' })
    return json(res, 200, { cancelled: done.id, kind: done.kind })
  }

  if (url.pathname === '/api/mail/categories' && req.method === 'GET') {
    const dg = await inboxDigest(10)
    const counts = {}
    for (const i of dg.allMail || []) counts[i.bucketLabel || i.category || 'FYI'] = (counts[i.bucketLabel || i.category || 'FYI'] || 0) + 1
    return json(res, 200, { counts, custom: listCustomCategories() })
  }

  if (url.pathname.startsWith('/api/mail/category/') && req.method === 'GET') {
    const name = decodeURIComponent(url.pathname.replace('/api/mail/category/', ''))
    const dg = await inboxDigest(10)
    const cat = matchCategory(name)
    const items = cat ? dg.allMail.filter((i) => i.bucket === cat.id || i.bucketLabel === cat.label) : []
    return json(res, 200, { category: cat, items, text: items.length ? `${items.length} in ${cat.label}. 1. ${items[0].who}: ${items[0].topic}` : `Nothing filed under ${name}.` })
  }

  if (url.pathname === '/api/mail/category' && req.method === 'POST') {
    const { name, terms } = await readBody(req)
    if (!name) return json(res, 400, { error: 'name required' })
    return json(res, 200, { custom: addCustomCategory(String(name), String(terms || '')) })
  }

  if (url.pathname === '/api/reminders/recurring' && req.method === 'GET') {
    return json(res, 200, { rules: listRecurring() })
  }

  if (url.pathname === '/api/reminders/recurring' && req.method === 'POST') {
    const { text, person } = await readBody(req)
    const rule = parseRecurring(String(text || ''), String(person || ''))
    if (!rule) return json(res, 400, { error: 'say like "every Friday ping Ada"' })
    return json(res, 200, { rule: addRecurring(rule) })
  }

  if (url.pathname === '/api/reminders/recurring/delete' && req.method === 'POST') {
    const { id } = await readBody(req)
    const { removeRecurring } = await import('./mastra/loops.mjs')
    return json(res, 200, { rules: removeRecurring(String(id || '')) })
  }

  if (url.pathname === '/api/day/closeout' && req.method === 'GET') {
    return json(res, 200, getCloseout())
  }

  if (url.pathname === '/api/outbox' && req.method === 'GET') {
    return json(res, 200, { pending: listOutbox() })
  }

  if (url.pathname === '/api/outbox/cancel' && req.method === 'POST') {
    const { id } = await readBody(req)
    const done = id ? cancelOutbox(String(id)) : cancelLatestOutbox()
    if (!done) return json(res, 404, { error: 'nothing to undo' })
    return json(res, 200, { cancelled: done.id, kind: done.kind })
  }

  if (url.pathname === '/api/mail/categories' && req.method === 'GET') {
    const dg = await inboxDigest(10)
    const counts = {}
    for (const i of dg.allMail || []) counts[i.bucketLabel || i.category || 'FYI'] = (counts[i.bucketLabel || i.category || 'FYI'] || 0) + 1
    return json(res, 200, { counts, custom: (await import('./mastra/categories.mjs')).listCustomCategories() })
  }

  if (url.pathname.startsWith('/api/mail/category/') && req.method === 'GET') {
    const name = decodeURIComponent(url.pathname.replace('/api/mail/category/', ''))
    const dg = await inboxDigest(10)
    const cat = matchCategory(name)
    const items = cat ? dg.allMail.filter((i) => i.bucket === cat.id || i.bucketLabel === cat.label) : []
    return json(res, 200, { category: cat, items, text: items.length ? `${items.length} in ${cat.label}. 1. ${items[0].who}: ${items[0].topic}` : `Nothing filed under ${name}.` })
  }

  if (url.pathname === '/api/mail/category' && req.method === 'POST') {
    const { name, terms } = await readBody(req)
    if (!name) return json(res, 400, { error: 'name required' })
    return json(res, 200, { custom: addCustomCategory(String(name), String(terms || '')) })
  }

  if (url.pathname === '/api/reminders/recurring' && req.method === 'GET') {
    return json(res, 200, { rules: listRecurring() })
  }

  if (url.pathname === '/api/day/closeout' && req.method === 'GET') {
    return json(res, 200, getCloseout())
  }

  // ---- Dynamic view templates: voice-named collections over every source ----
  if (url.pathname === '/api/views/person' && req.method === 'GET') {
    const v = await personView(String(url.searchParams.get('name') || ''))
    return json(res, 200, { ...v, briefs: prefillBrief(v.items) })
  }

  if (url.pathname === '/api/views/calendar' && req.method === 'GET') {
    const v = await calendarSummary(Number(url.searchParams.get('limit') || 5))
    return json(res, 200, { ...v, briefs: prefillBrief(v.items) })
  }

  if (url.pathname === '/api/views/notion' && req.method === 'GET') {
    const v = await notionSummary(Number(url.searchParams.get('limit') || 4))
    return json(res, 200, { ...v, briefs: prefillBrief(v.items) })
  }

  if (url.pathname === '/api/views/slack' && req.method === 'GET') {
    const v = await slackSummary(String(url.searchParams.get('filter') || ''))
    return json(res, 200, { ...v, briefs: prefillBrief(v.items) })
  }

  if (url.pathname === '/api/views/related' && req.method === 'GET') {
    const v = await relatedFor(String(url.searchParams.get('id') || ''))
    return json(res, 200, { ...v, briefs: prefillBrief(v.items) })
  }

  if (url.pathname === '/api/views/research' && req.method === 'GET') {
    const v = await researchTopic(String(url.searchParams.get('q') || ''))
    return json(res, 200, { ...v, briefs: prefillBrief(v.items) })
  }

  const qm = url.pathname.match(/^\/api\/queue\/([^/]+)\/(approve|reject)$/)
  if (qm && req.method === 'POST') {
    const item = await decide(qm[1], qm[2] === 'approve')
    if (!item) return json(res, 404, { error: 'not pending' })
    return json(res, 200, item)
  }

  if (url.pathname.startsWith('/api/actions/') && req.method === 'POST') {
    const kind = url.pathname.split('/').pop()
    const body = await readBody(req)
    const out = await runTool(queueActionTool, { kind, payload: JSON.stringify(body).slice(0, 1000) })
    return json(res, 200, { ...out, source: 'mastra-tool' })
  }

  // ---- Voice: PCM s16le 16k mono from glasses -> Deepgram STT ----
  async function transcribe(pcmB64) {
    const key = process.env.DEEPGRAM_API_KEY
    if (!key) throw new Error('no DEEPGRAM_API_KEY — set server/.env')
    const pcm = Buffer.from(String(pcmB64 || ''), 'base64')
    if (!pcm.length) throw new Error('empty audio')
    const r = await fetch('https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&encoding=linear16&sample_rate=16000&channels=1', {
      method: 'POST',
      headers: { Authorization: 'Token ' + key, 'Content-Type': 'audio/l16;rate=16000;channels=1' },
      body: pcm,
    })
    if (r.status === 401) throw new Error('deepgram 401 — bad key')
    if (!r.ok) throw new Error('deepgram ' + r.status)
    const j = await r.json()
    return j?.results?.channels?.[0]?.alternatives?.[0]?.transcript || ''
  }

  if (url.pathname === '/api/stt' && req.method === 'POST') {
    const { pcm_b64 } = await readBody(req)
    try {
      const text = await transcribe(pcm_b64)
      return json(res, 200, { text, source: 'deepgram:nova-2' })
    } catch (e) {
      return json(res, 500, { error: String(e?.message || e).slice(0, 200) })
    }
  }

  if (url.pathname === '/api/voice/answer' && req.method === 'POST') {
    const { pcm_b64, text } = await readBody(req)
    try {
      // Glasses send PCM; phone UI / tests can send text directly.
      const transcript = text || await transcribe(pcm_b64)
      if (!transcript.trim()) return json(res, 200, { transcript: '', answer: 'Did not catch that — tap and try again.', source: 'stt-empty' })

      // Voice command router: deterministic commands stage safely, no LLM wait.
      const said = transcript.trim()
      const flag = said.match(/always flag\s+(.+)/i)
      if (flag) {
        const value = flag[1].replace(/[.!?]+$/, '').trim()
        const rules = addFocusRule(/person|people|from/i.test(said) || !/\s/.test(value) ? 'person' : 'keyword', value)
        return json(res, 200, { transcript, answer: `Focus on ${value}. I will flag it.`, rules, source: 'focus-rule' })
      }
      const recurring = said.match(/every\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|day|weekday|week|morning)\b/i)
      const recurringWho = said.match(/(?:ping|remind|reply to|check in (?:with|on)?)\s+([A-Za-z][A-Za-z .'-]*?)(?:\s+every|\s+in\s|\s+tomorrow|\s+by\s|[.!?]|$)/i)
      if (recurring) {
        const rule = parseRecurring(said, (recurringWho?.[1] || '').trim())
        if (rule) {
          addRecurring(rule)
          return json(res, 200, { transcript, answer: `Weekly reminder set: ${rule.person !== 'anyone' ? rule.person + ', ' : ''}every ${recurring[1].toLowerCase()}.`, rule, source: 'voice-recurring' })
        }
      }
      const showCat = said.match(/show me\s+(?:my\s+)?(.+?)(?:\s+mail|\s+emails)?\s*$/i)
      if (showCat && !/\b(reply to|remind me)\b/i.test(said)) {
        const dg = await inboxDigest(10)
        const cat = matchCategory(showCat[1])
        const items = cat ? dg.allMail.filter((i) => i.bucket === cat.id || i.bucketLabel === cat.label) : []
        if (cat && items.length) {
          return json(res, 200, { transcript, answer: `${items.length} in ${cat.label}. 1. ${items[0].who}: ${items[0].topic}`, items, allItems: dg.allMail, type: 'digest', source: 'voice-category' })
        }
        if (cat) return json(res, 200, { transcript, answer: `Nothing filed under ${cat.label}.`, items: [], source: 'voice-category' })
      }
      const replyTo = said.match(/remind me to reply to\s+([A-Za-z][A-Za-z ]*?)(?:\s+in\s+\d+\s*(?:days?|weeks?|hours?)|\s+tomorrow|\s+by\s+\w+|[.!?]|$)/i)
      if (replyTo) {
        const loop = await createUserLoop({ person: replyTo[1].trim(), dueText: said })
        return json(res, 200, { transcript, answer: `Reminder set: reply to ${loop.who}. ${loop.dueLabel || ''}`, loop, source: 'voice-loop' })
      }
      if (/^undo( that)?\.?$/i.test(said)) {
        const undone = cancelLatestOutbox()
        return json(res, 200, { transcript, answer: undone ? `Undone. Nothing sent.` : `Nothing to undo.`, source: 'voice-undo' })
      }
      const closed = said.match(/what did i (close|finish|do)( today)?/i)
      if (closed) {
        const c = getCloseout()
        return json(res, 200, { transcript, answer: c.text, closeout: c, source: 'voice-closeout' })
      }
      const remind = said.match(/(?:remind me to|add (?:a )?task:?|task:?)\s+(.+)/i)
      if (remind && !/decision/i.test(said)) {
        const item = enqueue('task', { title: remind[1].trim() }, 'voice capture')
        return json(res, 200, { transcript, answer: `Task staged: ${remind[1].trim().slice(0, 60)}`, staged: item.id, source: 'voice-task' })
      }
      const note = said.match(/^note:?\s+(.+)/i)
      if (note) {
        const item = enqueue('task', { title: 'Note: ' + note[1].trim() }, 'voice note')
        return json(res, 200, { transcript, answer: `Note staged: ${note[1].trim().slice(0, 60)}`, staged: item.id, source: 'voice-note' })
      }
      if (/\b(decision|decided|owns?|outcome)\b/i.test(said)) {
        const meetingTitle = readSnapshot()?.meeting?.title || 'Meeting'
        const parsed = parseOutcome(said, meetingTitle)
        const task = enqueue('task', { title: parsed.taskTitle, decision: parsed.decision, owner: parsed.owner, deadline: parsed.deadline }, 'meeting outcome')
        const mail = enqueue('reply', { subject: 'Re: ' + meetingTitle, text: parsed.followup }, 'meeting outcome')
        return json(res, 200, { transcript, answer: `Outcome staged: ${parsed.taskTitle.slice(0, 70)}`, parsed, staged: [task.id, mail.id], source: 'voice-outcome' })
      }

      // ---- Agent research: "research Q4 budget" gathers cited evidence ----
      const research = said.match(/(?:research|look into|dig into)\s+(.+)/i)
      if (research && !/\b(related|relat\w+)\b/i.test(said)) {
        const v = await researchTopic(research[1].trim())
        if (v.items?.length) {
          return json(res, 200, { transcript, answer: v.text.slice(0, 240), type: 'collection', title: v.title, items: v.items, allItems: v.items, briefs: prefillBrief(v.items), synthesis: v.synthesis, source: 'voice-research' })
        }
        return json(res, 200, { transcript, answer: v.text.slice(0, 220), items: [], source: 'voice-research' })
      }
      // ---- Dynamic templates: "show me emails from Jane" etc. ----
      const fromWho = said.match(/show me\s+(?:emails?|mail|messages?)(?:\s+from)?\s+([A-Za-z][A-Za-z .'-]*?)(?:[.!?]|$)/i)
      if (fromWho && !/\b(receipts?|newsletters?|promos?|updates?|digests?|all|important)\b/i.test(fromWho[1])) {
        const v = await personView(fromWho[1].trim())
        if (v.items.length) {
          return json(res, 200, { transcript, answer: v.text.slice(0, 220), type: 'collection', title: v.title, items: v.items, allItems: v.allItems || v.items, briefs: prefillBrief(v.items), source: 'voice-person' })
        }
        return json(res, 200, { transcript, answer: v.text.slice(0, 220), items: [], source: 'voice-person' })
      }
      if (/\b(calendar|schedule|today'?s meetings?|what'?s (on|next)|day summary)\b/i.test(said) && /summar|what|show|next|today|upcoming|calendar|schedule/i.test(said)) {
        const v = await calendarSummary(5)
        return json(res, 200, { transcript, answer: v.text.slice(0, 220), type: 'collection', title: v.title, items: v.items, allItems: v.items, briefs: prefillBrief(v.items), source: 'voice-calendar' })
      }
      if (/\bnotion\b/i.test(said) && /\bsummar|updates?|show|digest|notes?\b/i.test(said)) {
        const v = await notionSummary(4)
        return json(res, 200, { transcript, answer: v.text.slice(0, 220), type: 'collection', title: v.title, items: v.items, allItems: v.items, briefs: prefillBrief(v.items), source: 'voice-notion' })
      }
      const slackAsk = said.match(/slack\s+(?:from\s+)?([A-Za-z][A-Za-z .'-]*?)?(?:[.!?]|$)/i)
      if (/\bslack\b/i.test(said)) {
        const v = await slackSummary(slackAsk?.[1] && !/summary|show|recent|messages?/i.test(slackAsk[1]) ? slackAsk[1].trim() : '')
        return json(res, 200, { transcript, answer: v.text.slice(0, 220), type: 'collection', title: v.title, items: v.items, allItems: v.items, briefs: prefillBrief(v.items), source: 'voice-slack' })
      }
      const relAsk = said.match(/(?:related to|relations?(?: for| of)?|connects? to|how .* (?:connect|relat\w+))\s+(.+)/i)
      if (relAsk || /\brelated\b/i.test(said)) {
        const target = (relAsk?.[1] || said.replace(/\brelated\b/i, '')).replace(/[.!?]+$/, '').trim()
        const v = await relatedFor(target)
        if (v.ref) {
          return json(res, 200, { transcript, answer: v.text.slice(0, 240), type: 'related', title: `Links · ${v.ref.topic}`.slice(0, 60), ref: v.ref, items: v.items, allItems: v.items, briefs: prefillBrief(v.items), source: 'voice-related' })
        }
      }
      // Agentic mail: summarize missed first; details only when asked.
      if (/\b(what did i miss|catch me up|catch up|summar)/i.test(said)) {
        const digest = await combinedCatchup()
        return json(res, 200, { transcript, answer: digest.text.slice(0, 220), type: 'digest', items: digest.items, allItems: digest.allMail, counts: digest.counts, source: 'work-catchup' })
      }
      const more = said.match(/(?:tell me more about|more about|open)\s+(.+)/i)
      if (more) {
        const target = more[1].replace(/[.!?]+$/, '').trim().toLowerCase()
        const digest = await inboxDigest(10, true)
        const byIndex = /^\d+$/.test(target) ? digest.items[Number(target) - 1] : null
        const hit = byIndex || digest.items.find((i) => `${i.who} ${i.topic}`.toLowerCase().includes(target) || target.includes(i.who.toLowerCase().split(/\s+/)[0]))
        if (hit) {
          const detail = await inboxDetail(hit.id)
          return json(res, 200, { transcript, answer: `${detail.item.who}: ${detail.item.summary} Ask: ${detail.item.ask}`.slice(0, 260), type: 'detail', item: detail.item, source: 'inbox-detail' })
        }
        // Fall back to the other sources (calendar / Notion / Slack) so
        // "tell me more" works on any collection, not just mail.
        const [calV, notV, slV] = await Promise.all([calendarSummary(5), notionSummary(4), slackSummary('')])
        const pool = [...calV.items, ...notV.items, ...slV.items]
        const other = /^\d+$/.test(target)
          ? pool[Number(target) - 1]
          : pool.find((i) => `${i.who} ${i.topic}`.toLowerCase().includes(target))
        if (other) {
          return json(res, 200, { transcript, answer: `${other.sourceLabel}: ${other.topic} — ${other.summary}`.slice(0, 260), type: 'detail', item: other, source: 'view-detail' })
        }
      }

      // Unified Ask: Gmail + Notion + Calendar with source labels (fast path).
      if (/\b(what|which|when|find|search|decide|decision|notes?|meeting|mail|email)\b/i.test(said)) {
        const found = await unifiedSearch(said)
        if (found.hits.length) return json(res, 200, { transcript, answer: found.answer.slice(0, 220), hits: found.hits, source: 'unified-search' })
      }

      const answer = await askAgent(
        `Voice query from G2 glasses: "${transcript}". Use tools if needed, then answer in <25 words for 576x288 display.`,
        thread,
      )
      return json(res, 200, { transcript, answer, model: MODEL_ID, source: 'deepgram+mastra+nvidia' })
    } catch (e) {
      return json(res, 500, { error: String(e?.message || e).slice(0, 300) })
    }
  }

  return json(res, 404, { error: 'not found' })
})

server.listen(PORT, () => {
  rearmOutbox()
  console.log(`work-brief + mastra :${PORT} model=${MODEL_ID} writes=${process.env.LIVE_WRITES === 'true' ? 'LIVE' : 'dry-run'}`)
  // Snapshot workflow: boot warm + every 15 min. Slow agent work happens here,
  // never on the glasses hot path.
  runSnapshot('boot').catch((e) => console.warn('[snapshot] boot failed:', String(e?.message || e).slice(0, 100)))
  setInterval(() => runSnapshot('schedule').catch(() => {}), 15 * 60000)
})
