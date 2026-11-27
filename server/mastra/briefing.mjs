// Snapshot workflow: precompute the glance so glasses open instantly.
// Runs every SNAPSHOT_MIN minutes + on boot + when a meeting is <20 min out.
// Writes server/data/snapshot.json. Agent digest runs here (slow, background),
// never on the glasses hot path.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getBriefTool, getInboxTool, searchNotesTool } from './tools.mjs'
import { evaluateRules, scoreMail } from './rules.mjs'
import { listQueue } from './queue.mjs'
import { askAgent } from './agent.mjs'
import { getMeetingContext, summarizeMail } from './work.mjs'
import { syncLoops } from './loops.mjs'
import { listNotionRecent } from './integrations.mjs'
import { getFocusRules } from './focus.mjs'
import { hiddenMailIds } from './triage.mjs'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data')
const file = path.join(dir, 'snapshot.json')
const followups = path.join(dir, 'followups.json')

export function readSnapshot() {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

const loadFollowups = () => {
  try {
    return JSON.parse(fs.readFileSync(followups, 'utf8'))
  } catch {
    return {}
  }
}
const saveFollowups = (o) => {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(followups, JSON.stringify(o, null, 1))
}

async function runTool(tool, input) {
  try {
    return await tool.execute(input, {})
  } catch (e) {
    return { _error: String(e?.message || e) }
  }
}

export async function runSnapshot(reason = 'schedule') {
  const at = new Date().toISOString()
  const t0 = Date.now()
  const mark = (s) => console.log(`[snapshot:${reason}] +${Date.now() - t0}ms ${s}`)
  const [brief, inboxOut] = await Promise.all([runTool(getBriefTool, {}), runTool(getInboxTool, { limit: 5 })])
  mark('brief+inbox')
  const raw = brief.time ? brief : null
  // Normalize timing: live events carry ISO; mocks carry HH:MM today.
  let meeting = raw
  if (raw) {
    const now = Date.now()
    let startMs = raw.startIso ? new Date(raw.startIso).getTime() : NaN
    let endMs = raw.endIso ? new Date(raw.endIso).getTime() : NaN
    if (!Number.isFinite(startMs) && /^\d{2}:\d{2}/.test(raw.time || '')) {
      const d = new Date()
      const [h, m] = raw.time.split(':').map(Number)
      d.setHours(h, m, 0, 0)
      startMs = d.getTime()
      endMs = startMs + 1800000
    }
    meeting = {
      ...raw,
      minutesTo: Number.isFinite(startMs) ? Math.round((startMs - now) / 60000) : null,
      endedMinAgo: Number.isFinite(endMs) ? Math.round((now - endMs) / 60000) : null,
      key: raw.key || new Date().toISOString().slice(0, 10) + ':' + raw.title,
    }
  }
  const hidden = hiddenMailIds()
  const focus = getFocusRules()
  const scored = (inboxOut.mails || []).filter((m) => !hidden.has(m.id)).map(scoreMail)
  // Action-only first. In quiet mode, non-focus FYI mail stays out of the glance.
  const mails = scored
    .filter((m) => !focus.quiet || m.focus || m.action)
    .sort((a, b) => (b.score || 0) - (a.score || 0))

  // 1) Focus rules only rank/filter mail now. Drafts are staged by the loop
  // ladder when a reminder is due, or manually from a card — never in bulk.
  const proposed = []

  // 1b) Watch Gmail and run the reminder ladder. Quiet mention is free;
  // due loops stage at most one nudge per day, held in quiet hours.
  const loopsOut = await syncLoops({
    extractCommitment: async (text) => askAgent(
      `Extract only the due date from this commitment as YYYY-MM-DD, or "none": "${String(text).slice(0, 200)}"`,
      'commitment-extract',
    ),
  }).catch(() => ({ loops: [], staged: [] }))
  const loops = loopsOut.loops || []
  mark('loops')

  // 1c) AI importance filter, BOUNDED: the deterministic rules decide what is
  // important (rule name always shown on screen). The agent may only UPGRADE
  // a deterministic miss to needs-reply — it can never hide or downgrade what
  // a rule caught. Same morning, same brief: no silent AI re-ranking.
  let mailDigestAll = mails.slice(0, 5).map(summarizeMail)
  try {
    const listing = mailDigestAll.map((i, n) => `${n + 1}. id=${i.id} from=${i.who} subject=${i.topic} summary=${i.summary}`).join('\n')
    const verdict = await askAgent(
      `Which of these missed emails need a reply or action, have a deadline, or are money/security/server risk? Return ONLY a JSON array like [{"id":"...","important":true,"reason":"short"}]. Not important: newsletters, digests, job alerts, promos, receipts, FYI.\n${listing}`,
      'mail-filter',
    )
    const match = String(verdict).match(/\[[\s\S]*\]/)
    if (match) {
      const rows = JSON.parse(match[0])
      const byId = new Map(rows.map((r) => [String(r.id), r]))
      mailDigestAll = mailDigestAll.map((i) => {
        if (i.important) return i // the rule already caught it — agent cannot override
        const r = byId.get(String(i.id))
        if (r && r.important) {
          return { ...i, important: true, category: 'needs-reply', reason: `${i.rule} + agent · ${String(r.reason || 'needs a reply').slice(0, 40)}`.slice(0, 90) }
        }
        return i
      })
    }
  } catch (e) {
    console.warn('[mail-filter] agent failed, deterministic fallback:', String(e?.message || e).slice(0, 80))
  }
  const mailDigest = mailDigestAll.filter((i) => i.important)
  mark('mail-filter')

  // 2) Meeting context pack: Goal / Last decision / Open loop (fast tool paths)
  const context = meeting ? await getMeetingContext(meeting, loops).catch(() => null) : null
  mark('context')
  let prep = null
  const mins = meeting?.minutesTo ?? null
  if (meeting && mins !== null && mins >= 0 && mins < 25) {
    const notes = await runTool(searchNotesTool, { q: meeting.title })
    prep = { meeting: meeting.title, inMin: mins, notes: (notes.hits || []).slice(0, 2) }
  }

  // 3) Post-meeting follow-up: event ended <40 min ago and no follow-up queued yet
  let followup = null
  if (meeting?.endedMinAgo !== null && meeting?.endedMinAgo !== undefined && meeting.endedMinAgo >= 0 && meeting.endedMinAgo < 40) {
    const done = loadFollowups()
    if (!done[meeting.key]) {
      try {
        const text = await askAgent(
          `Meeting "${meeting.title}" just ended. Draft a 2-line follow-up email + one Notion task, under 40 words total.`,
          'autopilot',
        )
        const { enqueue } = await import('./queue.mjs')
        followup = enqueue('reply', { subject: 'Re: ' + meeting.title, text }, 'post-meeting autopilot').id
        done[meeting.key] = followup
        saveFollowups(done)
      } catch (e) {
        console.warn('[snapshot] follow-up draft failed:', String(e?.message || e).slice(0, 100))
      }
    }
  }

  // 4) One agent digest for the glance (background only)
  let digest = ''
  try {
    digest = await askAgent(
      `Glance digest in <25 words, one fact + one action. Say "Yes to confirm", never "Tap to confirm" (Tap changes screen). Meeting: ${meeting ? meeting.time + ' ' + meeting.title : 'none'}. Unread: ${mails.length}. Queue: ${listQueue().length} pending.`,
      'snapshot',
    )
  } catch (e) {
    digest = `${mails.length} unread${meeting ? ', ' + meeting.title + ' ' + meeting.time : ''}.`
  }
  mark('digest')

  const notionRecent = await listNotionRecent(2).catch(() => ({ data: [] }))
  const live = {
    calendar: brief?.live === true || (raw?.live === true),
    gmail: inboxOut?.live === true,
    notion: notionRecent.live === true,
  }
  const catchupItems = [
    ...mailDigest.map((i) => ({ ...i, kind: 'mail', sourceLabel: 'Mail' })),
    ...(meeting ? [{
      id: 'cal:' + meeting.key, kind: 'calendar', sourceLabel: 'Calendar', who: 'Calendar',
      topic: `${meeting.time} ${meeting.title}`, summary: `With ${meeting.with}. ${meeting.note || ''}`.slice(0, 180),
      ask: 'Prep or move this meeting', reason: 'Next meeting', important: true, draft: '',
    }] : []),
    ...(notionRecent.data || []).map((n) => ({
      id: 'notion:' + n.title, kind: 'notion', sourceLabel: 'Notion', who: 'Notion', topic: n.title,
      summary: String(n.text || '').slice(0, 160), ask: 'Make a task from this', reason: 'Notion update', important: true, draft: '',
    })),
  ]
  const snap = { at, reason, live, meeting, mails: mails.slice(0, 5), mailDigest, mailDigestAll, mailUpdates: mailDigestAll.length - mailDigest.length, catchupItems, loops, loopPolicy: loopsOut.policy || null, stagedLoops: loopsOut.staged || [], context, focus, queue: listQueue().length, proposed: proposed.map((p) => p.id), prep, followup, digest }
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(file, JSON.stringify(snap, null, 1))
  console.log(`[snapshot:${reason}] digest="${digest.slice(0, 60)}" queue=${snap.queue}`)
  return snap
}

export function snapshotFresh(maxMin = 15) {
  const s = readSnapshot()
  if (!s) return false
  return Date.now() - new Date(s.at).getTime() < maxMin * 60000
}
