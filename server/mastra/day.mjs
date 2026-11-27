// Daily close-out: what did I actually finish today?
// Reads the three local stores (no LLM): approved queue items, triage
// actions, and loops/notes closed. Used by voice + companion.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const readJson = (name, fallback) => {
  try { return JSON.parse(fs.readFileSync(path.join(dir, '..', 'data', name), 'utf8')) } catch { return fallback }
}

export function getCloseout(dayIso) {
  const day = dayIso || new Date().toISOString().slice(0, 10)
  const queue = Array.isArray(readJson('queue.json', [])) ? readJson('queue.json', []) : []
  const triage = readJson('triage.json', {})
  const loops = readJson('loops.json', { loops: {} }).loops || {}
  const sent = queue.filter((i) => i.status === 'approved' && String(i.decidedAt || '').startsWith(day))
  const done = Object.values(triage).filter(Boolean)
  const triagedToday = Object.entries(triage).filter(([, v]) => String(v.at || '').startsWith(day))
  const loopsClosed = Object.values(loops).filter((l) => String(l.status || '').startsWith('closed') && String(l.updatedAt || '').startsWith(day))
  const loopsDone = Object.values(loops).filter((l) => l.status === 'done' && String(l.updatedAt || '').startsWith(day))
  const staged = queue.filter((i) => i.status === 'pending')
  return {
    day,
    sent: sent.map((i) => ({ kind: i.kind, to: i.payload?.to || i.payload?.who || i.payload?.title || i.kind })),
    triaged: triagedToday.length,
    loopsClosed: loopsClosed.length + loopsDone.length,
    staged: staged.length,
    text: sent.length || triagedToday.length || loopsClosed.length || loopsDone.length
      ? `Today: ${sent.length} sent, ${triagedToday.length} triaged, ${loopsClosed.length + loopsDone.length} loops closed. ${staged.length} still staged.`
      : `Nothing closed yet today. ${staged.length} staged.`,
  }
}
