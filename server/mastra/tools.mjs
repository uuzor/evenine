// Mastra tools: harness + memory live in agent.mjs; these are the
// Track-04 integrations (Calendar/Gmail/Notion/actions). Mock-first via
// integrations.mjs (env-gated live vs mock) so the simulator demo works
// with zero keys; wire real APIs behind the creds checks there.
import { createTool } from '@mastra/core/tools'
import { z } from 'zod'
import { getCalendarEvent, listUnread, searchWorkspace } from './integrations.mjs'
import { getOpenLoops, unifiedSearch } from './work.mjs'

export const MOCK = {
  meeting: {
    time: '10:30',
    title: 'Sync w/ Aisha',
    with: 'Aisha + 2',
    note: 'AI: bring Q3 report? Say YES to confirm prep.',
  },
  mails: [
    { id: 'm1', from: 'Aisha', subj: 'Q3 report final?', snippet: 'Need sign-off by noon', draft: 'Yes — approved, ship it.' },
    { id: 'm2', from: 'TVM', subj: 'Demo Day slot', snippet: 'Dec 3, 14:00 confirm?', draft: 'Confirmed, remote demo.' },
    { id: 'm3', from: 'Notion', subj: 'Pricing doc comment', snippet: '@you: pick tier?', draft: 'Going with usage-based.' },
  ],
  notes: [
    { title: 'Pricing decision', text: 'Usage-based, $0.02/action. Decided Nov 12.' },
    { title: 'Demo script', text: '60s: brief -> inbox -> voice reply.' },
  ],
  slack: [
    { id: 'sl1', from: 'Aisha', channel: '#proj-q3', text: 'Q3 report draft is in Notion — need your sign-off by noon', ts: '' },
    { id: 'sl2', from: 'TVM', channel: '#demo-day', text: 'Demo Day slot Dec 3, 14:00 — can you confirm remote demo?', ts: '' },
  ],
}

export const getBriefTool = createTool({
  id: 'get-brief',
  description: 'Get the next calendar meeting (mock unless GOOGLE_* is set).',
  inputSchema: z.object({}),
  outputSchema: z.object({
    time: z.string(), title: z.string(), with: z.string(), note: z.string(),
    live: z.boolean().optional().describe('True when read from the live calendar, false for bundled sample data.'),
  }),
  execute: async () => {
    const r = await getCalendarEvent()
    return { ...r.data, live: r.live }
  },
})

export const getInboxTool = createTool({
  id: 'get-inbox',
  description: 'Get unread inbox threads with AI reply drafts (mock unless Gmail is wired).',
  inputSchema: z.object({ limit: z.number().optional().describe('Max threads, default 3') }),
  outputSchema: z.object({
    mails: z.array(z.object({
      id: z.string(), from: z.string(), subj: z.string(), snippet: z.string(), draft: z.string(),
      focus: z.boolean().optional(), action: z.boolean().optional(), score: z.number().optional(), why: z.string().optional(),
    })),
    live: z.boolean().optional().describe('True when read from live Gmail, false for bundled sample data.'),
  }),
  execute: async ({ limit }) => {
    const r = await listUnread(limit ?? 3)
    return { mails: r.data, live: r.live }
  },
})

export const searchNotesTool = createTool({
  id: 'search-notes',
  description: 'Search Notion/notes for an answer (mock unless NOTION_TOKEN is set).',
  inputSchema: z.object({ q: z.string().describe('Question to answer from notes') }),
  outputSchema: z.object({
    answer: z.string(),
    hits: z.array(z.object({ title: z.string(), text: z.string() })),
  }),
  execute: async ({ q }) => {
    const r = await searchWorkspace(q)
    const use = r.data || []
    if (!use.length) return { answer: `Nothing found in Notion for "${q}".`, hits: [] }
    const tag = r.live ? 'live notion' : 'mock — set NOTION_TOKEN for live'
    return { answer: `${q} → ${use[0].text} (${tag})`, hits: use }
  },
})

export const getOpenLoopsTool = createTool({
  id: 'get-open-loops',
  description: 'Get sent threads with no reply for 2+ days and unfulfilled requests, with ping drafts.',
  inputSchema: z.object({}),
  outputSchema: z.object({
    loops: z.array(z.object({
      id: z.string(), who: z.string(), topic: z.string(), ageDays: z.number(), kind: z.string(), draft: z.string(),
    })),
  }),
  execute: async () => {
    const r = await getOpenLoops()
    return { loops: r.loops }
  },
})

export const searchAllTool = createTool({
  id: 'search-all',
  description: 'Search Gmail, Notion, and Calendar together. Returns source-labelled hits.',
  inputSchema: z.object({ q: z.string().describe('Question or search terms') }),
  outputSchema: z.object({
    answer: z.string(),
    hits: z.array(z.object({ source: z.string(), title: z.string(), text: z.string() })),
  }),
  execute: async ({ q }) => unifiedSearch(q),
})

export const queueActionTool = createTool({
  id: 'queue-action',
  description: 'Stage a write action for user tap-confirm: reply | task | move. Always stages to the approval queue, never sends directly.',
  inputSchema: z.object({
    kind: z.enum(['reply', 'task', 'move']).describe('Action type'),
    payload: z.string().describe('JSON-encoded action detail, e.g. {"id":"m1","text":"..."}'),
  }),
  outputSchema: z.object({ ok: z.boolean(), kind: z.string(), queued: z.boolean(), id: z.string() }),
  execute: async ({ kind, payload }) => {
    const { enqueue } = await import('./queue.mjs')
    let parsed = {}
    try {
      parsed = JSON.parse(payload)
    } catch {
      parsed = { text: payload }
    }
    const item = enqueue(kind, parsed, 'agent proposal')
    return { ok: true, kind, queued: true, id: item.id }
  },
})
