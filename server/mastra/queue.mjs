// Approval queue: every write (reply/task/event) stages here first.
// Glasses approve with one tap (UP). File-persisted; dry-run unless LIVE_WRITES=true.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sendMail, createCalEvent, createNotionTask } from './integrations.mjs'

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'queue.json')
const load = () => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return []
  }
}
const save = (q) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(q.slice(-100), null, 1))
}

export function enqueue(kind, payload, why = '') {
  const q = load()
  const dup = q.find(
    (i) => i.status === 'pending' && i.kind === kind && JSON.stringify(i.payload) === JSON.stringify(payload),
  )
  if (dup) return dup
  const item = { id: 'q' + Date.now().toString(36), kind, payload, why, status: 'pending', at: new Date().toISOString() }
  q.push(item)
  save(q)
  return item
}

export function listQueue() {
  return load().filter((i) => i.status === 'pending')
}

export async function decide(id, ok) {
  const q = load()
  const item = q.find((i) => i.id === id)
  if (!item || item.status !== 'pending') return null
  item.status = ok ? 'approved' : 'rejected'
  item.decidedAt = new Date().toISOString()
  save(q)
  if (ok) item.result = await executeWrite(item)
  save(q)
  return item
}

const HOLD_MS = Number(process.env.OUTBOX_HOLD_MS || 15000)
const outboxFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'outbox.json')
const loadOutbox = () => {
  try { return JSON.parse(fs.readFileSync(outboxFile, 'utf8')) } catch { return [] }
}
const saveOutbox = (o) => {
  fs.mkdirSync(path.dirname(outboxFile), { recursive: true })
  fs.writeFileSync(outboxFile, JSON.stringify(o.slice(-50), null, 1))
}

export function listOutbox() {
  return loadOutbox().filter((o) => o.status === 'held')
}

export function cancelOutbox(id) {
  const all = loadOutbox()
  const item = all.find((o) => o.id === id && o.status === 'held')
  if (!item) return null
  item.status = 'cancelled'
  item.decidedAt = new Date().toISOString()
  if (item.timer) clearTimeout(item.timer)
  saveOutbox(all.filter((o) => o.id !== id).concat([item]))
  return item
}

export function cancelLatestOutbox() {
  const held = listOutbox().sort((a, b) => new Date(b.at) - new Date(a.at))
  return held.length ? cancelOutbox(held[0].id) : null
}

async function flushOutbox(id) {
  const all = loadOutbox()
  const item = all.find((o) => o.id === id)
  if (!item || item.status !== 'held') return null
  try {
    let result
    if (item.kind === 'reply') result = await sendMail(item.payload)
    else if (item.kind === 'move' || item.kind === 'event') result = await createCalEvent(item.payload)
    else if (item.kind === 'task') result = await createNotionTask(item.payload)
    else result = { sent: false, error: 'unknown kind' }
    item.status = result.sent ? 'sent' : 'failed'
    item.result = result
  } catch (e) {
    item.status = 'failed'
    item.result = { sent: false, error: String(e?.message || e).slice(0, 200) }
  }
  item.decidedAt = new Date().toISOString()
  saveOutbox(all)
  return item
}

function armFlush(id, delayMs) {
  const t = setTimeout(() => void flushOutbox(id), delayMs)
  if (t.unref) t.unref()
}

// On boot: re-arm timers for held sends, send ones that already expired.
export function rearmOutbox() {
  const all = loadOutbox()
  let changed = false
  for (const o of all) {
    if (o.status !== 'held') continue
    const wait = new Date(o.at).getTime() + HOLD_MS - Date.now()
    if (wait <= 0) { void flushOutbox(o.id); changed = true }
    else armFlush(o.id, wait)
  }
  if (changed) saveOutbox(loadOutbox())
}

// Dry-run by default: stages + logs. LIVE_WRITES=true holds the send in the
// outbox for a few seconds so "undo" can still cancel it.
async function executeWrite(item) {
  if (process.env.LIVE_WRITES !== 'true') {
    console.log(`[dry-run:${item.kind}]`, JSON.stringify(item.payload).slice(0, 200))
    return { sent: false, dryRun: true }
  }
  const all = loadOutbox()
  const held = { id: 'o' + Date.now().toString(36), kind: item.kind, payload: item.payload, why: item.why || item.id, status: 'held', at: new Date().toISOString() }
  all.push(held)
  saveOutbox(all)
  armFlush(held.id, HOLD_MS)
  return { sent: false, held: true, outboxId: held.id, holdMs: HOLD_MS }
}
