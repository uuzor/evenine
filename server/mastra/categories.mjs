// Mail categories: deterministic buckets + user custom categories.
// Every mail gets one bucket. Askable by name ("show me receipts").
// User custom categories always win over system buckets.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'categories.json')
const load = () => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return { custom: [] } }
}
const save = (s) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(s, null, 1))
}

export function listCustomCategories() {
  return load().custom || []
}

export function addCustomCategory(name, terms) {
  const s = load()
  const id = String(name || '').trim().toLowerCase()
  if (!id) return s.custom
  const words = String(terms || id).split(/[,\s]+/).map((w) => w.trim().toLowerCase()).filter(Boolean)
  const ix = s.custom.findIndex((c) => c.id === id)
  const rec = { id, name: String(name).trim(), terms: [...new Set(words)] }
  if (ix >= 0) s.custom[ix] = rec
  else s.custom.push(rec)
  save(s)
  return s.custom
}

const RULES = [
  { id: 'urgent', label: 'Urgent', test: (m) => /(urgent|failed|failure|action required|overdue|expires?|suspend|destroy|deadline|payment (failed|due)|insufficient balance|security alert)/i.test(`${m.subj || ''} ${m.snippet || m.text || ''}`) && !/transfer successful|payment received|order confirmed/i.test(`${m.subj || ''} ${m.snippet || m.text || ''}`) },
  { id: 'document', label: 'Action', test: (m) => /(please sign|sign and|signature| DocuSign|docusign|invoice|pay (the|this|your)|payment|file (the|this)|attached (contract|agreement|form)|contract| W-9| W9|1099|enclosed)/i.test(`${m.subj || ''} ${m.snippet || m.text || ''}`) },
  { id: 'receipt', label: 'Receipts', test: (m) => /(transfer successful|payment received|order confirmed|your receipt|invoice #|payment of|charged \$|you paid)/i.test(`${m.subj || ''} ${m.snippet || m.text || ''}`) },
  { id: 'ask', label: 'Needs reply', test: (m) => /(\?|please|could you|can you|need you|review|approve|confirm|send me|follow up|deadline|by (mon|tue|wed|thu|fri|tomorrow|eod))/i.test(`${m.subj || ''} ${m.snippet || m.text || ''}`) },
  { id: 'newsletter', label: 'Newsletters', test: (m) => /(newsletter|digest|daily|weekly|alerts|updates?$)/i.test(`${m.from || ''} ${m.subj || ''}`) || /unsubscribe/i.test(`${m.snippet || m.text || ''}`) },
  { id: 'promo', label: 'Promos', test: (m) => /(sale|deal|discount|% off|offer ends|free shipping|coupon|black friday|cyber monday|just dropped|new arrival)/i.test(`${m.subj || ''} ${m.snippet || m.text || ''}`) },
  { id: 'social', label: 'Social', test: (m) => /(linkedin|facebook|instagram|twitter|x\.com|tiktok|notification|mentioned you|tagged you|new follower|connection request)/i.test(`${m.from || ''} ${m.subj || ''}`) },
  { id: 'bulk', label: 'Bulk', test: (m) => /(mailer-daemon|no-reply|donotreply|mailer@|automated|notification@|bulk|list-unsubscribe)/i.test(`${m.email || ''} ${m.from || ''}`) || !!m.bulk },
  { id: 'self', label: 'From me', test: (m) => !!m.ownEmail && String(m.email || m.from || '').toLowerCase().includes(String(m.ownEmail).toLowerCase()) },
]

// Auditable decision rules, evaluated in order — first match wins.
// The order IS the value judgement (written down, asserted in tests):
//   noise      -> ARCHIVE  automated sender, newsletter, no-reply (never shown)
//   document    -> ACTION   something to sign, pay or file (money first)
//   urgent      -> REPLY    money/security/server risk
//   ask+deadline-> REPLY    a question with a stated deadline (decays fastest)
//   ask         -> REPLY    a direct question
//   unread      -> KEEP     today's unread, no ask detected
//   default     -> KEEP
// Ranking on screen runs REPLY before ACTION: a question decays while a
// document keeps until you batch it. Documents outrank questions in the rule
// list because a missed signature costs money and a late answer costs a day.
const DEADLINE = /(deadline|by (mon|tue|wed|thu|fri|eod|tomorrow|today|friday|monday)|due (by|on|\d)|expires?|EOD|ASAP|needs? (it|this) by)/i
const NOISE_IDS = new Set(['newsletter', 'promo', 'social', 'bulk', 'self'])

export function classifyRule(mail) {
  const custom = listCustomCategories()
  const hay = `${mail.from || ''} ${mail.email || ''} ${mail.subj || ''} ${mail.snippet || mail.text || ''}`.toLowerCase()
  for (const c of custom) {
    if ((c.terms || []).some((t) => t && hay.includes(t))) return { rule: 'filed:' + c.id, action: 'KEEP', label: c.name }
  }
  const byId = (id) => RULES.find((r) => r.id === id)
  const bucket = classifyMail(mail)
  const text = `${mail.subj || ''} ${mail.snippet || mail.text || ''}`
  // Noise is tested FIRST and on its own patterns (not bucket order):
  // an automated sender never becomes a REPLY, whatever it asks.
  for (const id of ['bulk', 'newsletter', 'promo', 'social']) {
    if (byId(id).test(mail)) return { rule: 'noise', action: 'ARCHIVE', label: byId(id).label }
  }
  if (byId('self').test(mail)) return { rule: 'self', action: 'KEEP', label: 'From me' }
  if (byId('document').test(mail)) return { rule: 'document', action: 'ACTION', label: 'Action' }
  if (byId('urgent').test(mail)) return { rule: 'urgent', action: 'REPLY', label: 'Urgent' }
  if (byId('ask').test(mail)) {
    return DEADLINE.test(text)
      ? { rule: 'ask+deadline', action: 'REPLY', label: 'Needs reply' }
      : { rule: 'ask', action: 'REPLY', label: 'Needs reply' }
  }
  if (bucket.id === 'receipt') return { rule: 'record', action: 'ARCHIVE', label: 'Receipts' }
  if (/is:unread|unread/i.test(String(mail.labels || '')) || mail.unread) return { rule: 'unread', action: 'KEEP', label: 'Unread' }
  return { rule: 'default', action: 'KEEP', label: 'FYI' }
}

export function classifyMail(mail) {
  const custom = listCustomCategories()
  const hay = `${mail.from || ''} ${mail.email || ''} ${mail.subj || ''} ${mail.snippet || mail.text || ''}`.toLowerCase()
  for (const c of custom) {
    if ((c.terms || []).some((t) => t && hay.includes(t))) return { id: 'custom:' + c.id, label: c.name }
  }
  for (const r of RULES) {
    try { if (r.test(mail)) return { id: r.id, label: r.label } } catch { /* next */ }
  }
  return { id: 'fyi', label: 'FYI' }
}

const ALIASES = {
  receipts: 'receipt', receipt: 'receipt', promos: 'promo', promo: 'promo', promotions: 'promo',
  newsletters: 'newsletter', newsletter: 'newsletter', updates: 'update', update: 'update',
  urgent: 'urgent', social: 'social', bulk: 'bulk', self: 'self', me: 'self',
  ask: 'ask', reply: 'ask', fyi: 'fyi', fyis: 'fyi',
}

export function matchCategory(query) {
  const q = String(query || '').trim().toLowerCase()
  const custom = listCustomCategories()
  const hit = custom.find((c) => q.includes(c.id) || q.includes(c.name.toLowerCase()))
  if (hit) return { id: 'custom:' + hit.id, label: hit.name }
  const word = q.split(/[^a-z]+/).find((w) => ALIASES[w])
  if (word) {
    const id = ALIASES[word]
    const rule = RULES.find((r) => r.id === id)
    return { id, label: rule ? rule.label : word }
  }
  return null
}
