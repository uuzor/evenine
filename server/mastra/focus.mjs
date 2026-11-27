// Focus rules: only important people/projects/deadlines should reach NOW.
// Defaults come from env; voice/companion additions persist to data/focus.json.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'focus.json')
const csv = (s, fallback) => String(s || fallback).split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)

function defaults() {
  return {
    vip: csv(process.env.RULES_VIP, 'aisha'),
    keywords: csv(process.env.RULES_KEYWORDS, 'Q3,invoice,demo,sign-off,deadline'),
    quiet: process.env.FOCUS_QUIET === 'true',
  }
}

export function getFocusRules() {
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
    const d = defaults()
    return {
      vip: [...new Set([...(saved.vip || []), ...d.vip])],
      keywords: [...new Set([...(saved.keywords || []), ...d.keywords])],
      quiet: Boolean(saved.quiet ?? d.quiet),
    }
  } catch {
    return defaults()
  }
}

export function addFocusRule(type, value) {
  const rules = getFocusRules()
  const v = String(value || '').trim().toLowerCase()
  if (!v) return rules
  const key = type === 'person' || type === 'vip' ? 'vip' : 'keywords'
  if (!rules[key].includes(v)) rules[key].push(v)
  save(rules)
  return rules
}

export function setQuiet(quiet) {
  const rules = getFocusRules()
  rules.quiet = Boolean(quiet)
  save(rules)
  return rules
}

function save(rules) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(rules, null, 1))
}

const ACTION_WORDS = ['please', 'review', 'approve', 'deadline', 'today', 'tomorrow', 'urgent', 'asap', 'need', 'can you', 'could you', '?']

export function scoreMail(mail) {
  const rules = getFocusRules()
  const from = String(mail.from || '').toLowerCase()
  const hay = `${mail.from} ${mail.subj} ${mail.snippet}`.toLowerCase()
  const vip = rules.vip.find((v) => from.includes(v))
  const keyword = rules.keywords.find((k) => hay.includes(k))
  const actionWord = ACTION_WORDS.find((w) => hay.includes(w))
  const score = (vip ? 5 : 0) + (keyword ? 3 : 0) + (actionWord ? 2 : 0)
  return {
    ...mail,
    focus: Boolean(vip || keyword),
    action: score >= 2,
    score,
    why: vip ? `VIP ${vip}` : keyword ? `Focus "${keyword}"` : actionWord ? 'Needs action' : 'FYI',
  }
}
