// Local inbox triage: defer/hide choices from glasses or companion.
// This does not need Gmail modify scope; hidden ids are filtered from snapshots.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'triage.json')
const load = () => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return {} }
}

export function triageMail(id, action) {
  if (!id) return null
  const all = load()
  all[id] = { action, at: new Date().toISOString() }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(all, null, 1))
  return all[id]
}

export function hiddenMailIds() {
  const now = Date.now()
  return new Set(Object.entries(load()).filter(([, v]) => {
    if (v.action === 'archive' || v.action === 'done') return true
    if (v.action === 'defer') return now - new Date(v.at).getTime() < 24 * 3600000
    return false
  }).map(([id]) => id))
}
