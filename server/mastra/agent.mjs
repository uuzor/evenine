// Mastra harness: one agent, tools for Track-04 apps, memory across turns.
// Model: Nvidia via model router string (needs NVIDIA_API_KEY).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Mastra } from '@mastra/core'
import { Agent } from '@mastra/core/agent'
import { Memory } from '@mastra/memory'
import { LibSQLStore } from '@mastra/libsql'
import { getBriefTool, getInboxTool, searchNotesTool, queueActionTool, getOpenLoopsTool, searchAllTool } from './tools.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))

// Minimal .env loader (no extra dep): reads server/.env, never overrides real env.
for (const p of [path.join(here, '..', '.env'), path.join(here, '.env')]) {
  try {
    const raw = fs.readFileSync(p, 'utf8')
    for (const line of raw.split('\n')) {
      const t = line.trim()
      if (!t || t.startsWith('#') || !t.includes('=')) continue
      const i = t.indexOf('=')
      const k = t.slice(0, i).trim()
      let v = t.slice(i + 1).trim()
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
      if (!(k in process.env)) process.env[k] = v
    }
    break
  } catch { /* no .env — rely on process env */ }
}

export const MODEL_ID = process.env.AI_MODEL || 'nvidia/mistralai/mistral-large-4-1t-a52b'

// Reasoning models (mistral-large et al. on NIM) burn tokens on thinking:
// keep effort low + headroom so `content` is actually emitted.
export const GEN_OPTS = {
  maxSteps: 3,
  modelSettings: { maxOutputTokens: 1024, temperature: 0.3 },
  providerOptions: {
    nvidia: { reasoning_effort: 'low', reasoningEffort: 'low' },
    openai: { reasoningEffort: 'low' },
  },
}

const RESOURCE = 'g2-user'

const storage = new LibSQLStore({ id: 'workbrief-storage', url: 'file:./.mastra.db' })

const memory = new Memory({ options: { lastMessages: 20 } })

export const workBriefAgent = new Agent({
  id: 'work-brief-agent',
  name: 'Work Brief Agent',
  instructions: `You run a G2 smart-glasses work brief (Track 04: Gmail/Calendar/Notion + AI).
Output must fit a 576x288 monochrome glance: under 25 words, one fact + one action.
Always prefer tools over guessing: get-brief for meetings, get-inbox for mail,
search-all for questions (Gmail+Notion+Calendar, cite the source), get-open-loops
for waiting-on follow-ups, queue-action to stage a reply/task/move for approval.
Never invent meeting times or email contents — call the tool first.`,
  model: MODEL_ID,
  tools: { getBriefTool, getInboxTool, searchNotesTool, queueActionTool, getOpenLoopsTool, searchAllTool },
  memory,
})

export const mastra = new Mastra({ storage, agents: { workBriefAgent } })

export async function askAgent(prompt, thread = 'g2-default', maxMs = 45000) {
  // Bounded: a hung model call must never wedge a request or the snapshot.
  const run = workBriefAgent.generate(prompt, {
    ...GEN_OPTS,
    memory: { resource: RESOURCE, thread },
  }).then((res) => res.text)
  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('agent timeout')), maxMs))
  return Promise.race([run, timeout])
}

export function threadFor(req, fallback = 'g2-default') {
  try {
    const u = new URL(req.url, 'http://x')
    return u.searchParams.get('thread') || req.headers['x-thread'] || fallback
  } catch {
    return fallback
  }
}
