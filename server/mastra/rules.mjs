// Focus rules -> approval-queue proposals.
// Rules are dynamic (env defaults + voice/companion additions in focus.mjs).
// In quiet mode only focus/action mail is proposed; otherwise VIP/keyword mail is.
import { enqueue } from './queue.mjs'
import { getFocusRules, scoreMail } from './focus.mjs'

export { scoreMail }

export function evaluateRules(mails) {
  const rules = getFocusRules()
  const proposed = []
  for (const raw of mails || []) {
    const m = raw.focus !== undefined ? raw : scoreMail(raw)
    const shouldStage = rules.quiet ? (m.focus || m.action) : m.focus
    if (!shouldStage) continue
    proposed.push(
      enqueue(
        'reply',
        { id: m.id, to: m.from, subject: 'Re: ' + m.subj, text: m.draft || 'Noted - will follow up.' },
        m.why || 'focus rule',
      ),
    )
  }
  return proposed
}
