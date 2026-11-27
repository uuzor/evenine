// Rule ordering tests: the value judgements are written down AND asserted.
// Run: node --test server/mastra/rules.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyRule } from './categories.mjs'
import { compareImportance, summarizeMail } from './work.mjs'

const mail = (over) => ({ id: 't', from: 'Ada', email: 'ada@x.com', subj: '', snippet: '', ...over })

test('noise outranks ask: a newsletter with a question still archives', () => {
  const r = classifyRule(mail({ from: 'News Digest', subj: 'Top stories', snippet: 'Did you see this? Unsubscribe here' }))
  assert.equal(r.rule, 'noise')
  assert.equal(r.action, 'ARCHIVE')
})

test('document outranks ask: "please sign" is an ACTION, not a reply', () => {
  const r = classifyRule(mail({ subj: 'Contract', snippet: 'Please sign and return the DocuSign by Friday' }))
  assert.equal(r.rule, 'document')
  assert.equal(r.action, 'ACTION')
})

test('ask+deadline outranks plain ask', () => {
  const dated = classifyRule(mail({ subj: 'Numbers', snippet: 'Can you review the Q4 numbers by Friday?' }))
  const plain = classifyRule(mail({ subj: 'Numbers', snippet: 'Can you review the Q4 numbers?' }))
  assert.equal(dated.rule, 'ask+deadline')
  assert.equal(plain.rule, 'ask')
  assert.equal(dated.action, 'REPLY')
})

test('urgent money/server risk replies', () => {
  const r = classifyRule(mail({ subj: 'Server Renewal Failed', snippet: 'Your server will be destroyed' }))
  assert.equal(r.rule, 'urgent')
  assert.equal(r.action, 'REPLY')
})

test('bulk no-reply archives even with action words', () => {
  const r = classifyRule(mail({ from: 'no-reply@bank.com', subj: 'Statement ready', snippet: 'Please review your statement' }))
  assert.equal(r.rule, 'noise')
})

test('plain FYI keeps', () => {
  const r = classifyRule(mail({ subj: 'Thoughts', snippet: 'Saw this talk and thought of you.' }))
  assert.equal(r.action, 'KEEP')
})

test('screen ranking: REPLY before ACTION before KEEP at equal importance', () => {
  const items = [
    { action: 'KEEP', importance: 9 },
    { action: 'ACTION', importance: 9 },
    { action: 'REPLY', importance: 2 },
  ]
  const ranked = [...items].sort(compareImportance)
  assert.deepEqual(ranked.map((i) => i.action), ['REPLY', 'ACTION', 'KEEP'])
})

test('summarizeMail names the rule on screen and bumps deadlines', () => {
  const dated = summarizeMail(mail({ subj: 'Q4', snippet: 'Can you approve the budget by Friday? Details inside.' }))
  const plainAsk = summarizeMail(mail({ subj: 'Q4', snippet: 'Can you approve the budget? Details inside.' }))
  assert.match(dated.reason, /^ask\+deadline · /)
  assert.match(plainAsk.reason, /^ask · /)
  assert.ok(dated.importance > plainAsk.importance)
})
