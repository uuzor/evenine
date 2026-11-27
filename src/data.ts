// Shared mock data — used when backend is unreachable so the
// simulator demo always works on Day 1 with zero keys.

export type Meeting = { time: string; title: string; with: string; note: string }
export type Mail = { id: string; from: string; subj: string; snippet: string; draft: string }
export type NoteHit = { title: string; text: string }

export const MOCK_MEETING: Meeting = {
  time: '10:30',
  title: 'Sync w/ Aisha',
  with: 'Aisha + 2',
  note: 'AI: bring Q3 report? Say YES to confirm prep.',
}

export const MOCK_INBOX: Mail[] = [
  { id: 'm1', from: 'Aisha', subj: 'Q3 report final?', snippet: 'Need sign-off by noon', draft: 'Yes — approved, ship it.' },
  { id: 'm2', from: 'TVM', subj: 'Demo Day slot', snippet: 'Dec 3, 14:00 confirm?', draft: 'Confirmed, remote demo.' },
  { id: 'm3', from: 'Notion', subj: 'Pricing doc comment', snippet: '@you: pick tier?', draft: 'Going with usage-based.' },
]

export const MOCK_NOTES: NoteHit[] = [
  { title: 'Pricing decision', text: 'Usage-based, $0.02/action. Decided Nov 12.' },
  { title: 'Demo script', text: '60s: brief -> inbox -> voice reply.' },
]

export function fit(s: string, n = 200): string {
  // ASCII ellipsis: the firmware font drops some Unicode punctuation.
  return s.length > n ? s.slice(0, Math.max(0, n - 3)) + '...' : s
}
