// Backend client. All secrets stay server-side.
// Glasses app only talks to the whitelisted backend in app.json.
import { MOCK_INBOX, MOCK_MEETING, MOCK_NOTES } from './data'

export function backendBase(): string {
  const el = document.getElementById('backendUrl') as HTMLInputElement | null
  const fromUi = el?.value?.trim()
  return (fromUi || 'http://localhost:8787').replace(/\/$/, '')
}

// Every request is time-boxed: a hung backend must never freeze the glasses.
const TIMEOUT_MS = 8000
function tfetch(url: string, init?: RequestInit): Promise<Response> {
  try {
    return fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    return fetch(url, init)
  }
}

async function get<T>(path: string, fallback: T): Promise<T> {
  try {
    const r = await tfetch(`${backendBase()}${path}`)
    if (!r.ok) throw new Error(String(r.status))
    return (await r.json()) as T
  } catch {
    return fallback
  }
}

async function post<T>(path: string, body: unknown, fallback: T): Promise<T> {
  try {
    const r = await tfetch(`${backendBase()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!r.ok) throw new Error(String(r.status))
    return (await r.json()) as T
  } catch {
    return fallback
  }
}

export const api = {
  brief: () => get('/api/brief', { meeting: MOCK_MEETING, source: 'mock' as const }),
  inbox: () => get('/api/inbox', { mails: MOCK_INBOX, source: 'mock' as const }),
  askNotes: (q: string) =>
    post('/api/notes/search', { q }, { hits: MOCK_NOTES, answer: `Mock: ${q} → usage-based, decided Nov 12.`, source: 'mock' as const }),
  act: (kind: 'reply' | 'task' | 'move', payload: Record<string, string>) =>
    post('/api/actions/' + kind, payload, { ok: true, queued: true, source: 'mock' as const }),
  agent: (prompt: string, thread = 'g2-default') =>
    post(`/api/agent/generate?thread=${encodeURIComponent(thread)}`, { prompt }, { text: '(offline mock)', source: 'mock' as const }),
}
