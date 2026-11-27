// Integrations: Gmail / Calendar / Notion — env-gated live vs mock.
import { MOCK } from './tools.mjs'

const has = (...ks) => ks.every((k) => Boolean(process.env[k]))

let _google = null
async function googleClients() {
  if (_google) return _google
  const { google } = await import('googleapis')
  // Bounded: hanging API calls must fail fast so routes fall back to mocks.
  try { google.options({ timeout: 8000 }) } catch { /* older SDK: per-call fallback below */ }
  const oauth2 = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    'http://localhost:8787/api/google/callback',
  )
  oauth2.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN })
  _google = {
    gmail: google.gmail({ version: 'v1', auth: oauth2 }),
    calendar: google.calendar({ version: 'v3', auth: oauth2 }),
  }
  return _google
}

export async function getCalendarEvent() {
  if (has('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN')) {
    try {
      const { calendar } = await googleClients()
      const r = await calendar.events.list({
        calendarId: 'primary', timeMin: new Date().toISOString(),
        maxResults: 1, singleEvents: true, orderBy: 'startTime',
      })
      const ev = r.data.items?.[0]
      if (ev) {
        const start = ev.start?.dateTime || ev.start?.date || ''
        const hm = start.slice(11, 16)
        const att = (ev.attendees || []).map((a) => a.displayName || a.email || '').filter(Boolean)
        return {
          live: true,
          data: {
            time: hm || 'today',
            title: String(ev.summary || '(no title)').slice(0, 60),
            with: att.slice(0, 3).join(', ') || 'just you',
            note: 'AI: prep? Say YES to confirm.',
            startIso: ev.start?.dateTime || null,
            endIso: ev.end?.dateTime || null,
            key: ev.id,
          },
        }
      }
      return { live: true, data: { ...MOCK.meeting, note: 'No upcoming events — mock shown.' } }
    } catch (e) {
      console.warn('[calendar] live failed, mock fallback:', String(e?.message || e).slice(0, 120))
    }
  }
  return { live: false, data: MOCK.meeting }
}

export async function listNextEvents(limit = 5) {
  if (!has('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN')) {
    return { live: false, data: [{ ...MOCK.meeting, location: '', description: '' }] }
  }
  try {
    const { calendar } = await googleClients()
    const r = await calendar.events.list({
      calendarId: 'primary', timeMin: new Date().toISOString(),
      maxResults: limit, singleEvents: true, orderBy: 'startTime',
    })
    const data = (r.data.items || []).map((ev) => ({
      time: (ev.start?.dateTime || ev.start?.date || '').slice(11, 16) || 'today',
      title: String(ev.summary || '(no title)').slice(0, 80),
      with: (ev.attendees || []).map((a) => a.displayName || a.email || '').filter(Boolean).slice(0, 3).join(', ') || 'just you',
      location: String(ev.location || '').slice(0, 80),
      description: String(ev.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 300),
      note: 'Prep: check goal, last decision, open follow-up.',
      startIso: ev.start?.dateTime || null, endIso: ev.end?.dateTime || null, key: ev.id,
    }))
    return { live: true, data }
  } catch (e) {
    console.warn('[calendar-list] live failed:', String(e?.message || e).slice(0, 100))
    return { live: false, data: [{ ...MOCK.meeting, location: '', description: '' }] }
  }
}

export async function listNotionRecent(limit = 5) {
  if (!process.env.NOTION_TOKEN) return { live: false, data: MOCK.notes.map((n) => ({ title: n.title, text: n.text, edited: '' })) }
  try {
    const { Client } = await import('@notionhq/client')
    const notion = new Client({ auth: process.env.NOTION_TOKEN, timeoutMs: 9000 })
    const found = await notion.search({ page_size: limit, sort: { direction: 'descending', timestamp: 'last_edited_time' } })
    const pages = found.results.filter((r) => r.object === 'page')
    const data = []
    for (const p of pages.slice(0, limit)) {
      const title = p.properties?.title?.title?.[0]?.plain_text || p.properties?.Name?.title?.[0]?.plain_text || 'Untitled'
      let text = ''
      try {
        const blocks = await notion.blocks.children.list({ block_id: p.id, page_size: 12 })
        text = blocks.results.map((b) => (b[b.type]?.rich_text || []).map((t) => t.plain_text).join('')).filter(Boolean).join(' ').slice(0, 300)
      } catch { /* title only */ }
      data.push({ title: String(title).slice(0, 80), text: text || '(no readable text)', edited: p.last_edited_time || '' })
    }
    return { live: true, data }
  } catch (e) {
    console.warn('[notion-recent] live failed:', String(e?.message || e).slice(0, 100))
    return { live: false, data: MOCK.notes.map((n) => ({ title: n.title, text: n.text, edited: '' })) }
  }
}

export async function listUnread(limit = 3) {
  if (has('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN')) {
    try {
      const { gmail } = await googleClients()
      const list = await gmail.users.messages.list({ userId: 'me', q: 'is:unread newer_than:7d', maxResults: limit })
      const mails = []
      for (const m of list.data.messages || []) {
        const full = await gmail.users.messages.get({ userId: 'me', id: m.id, format: 'metadata', metadataHeaders: ['Subject', 'From', 'Date'] })
        const hdr = (n) => full.data.payload?.headers?.find((h) => h.name === n)?.value || ''
        mails.push({
          id: m.id,
          threadId: m.threadId,
          from: hdr('From').replace(/<.*>/, '').trim().slice(0, 30),
          email: (hdr('From').match(/<([^>]+)>/)?.[1] || hdr('From')).trim().toLowerCase(),
          subj: hdr('Subject').slice(0, 60) || '(no subject)',
          date: hdr('Date'),
          snippet: (full.data.snippet || '').slice(0, 140),
          draft: 'Reply: noted — will follow up.',
        })
      }
      if (mails.length) return { live: true, data: mails }
    } catch (e) {
      console.warn('[gmail] live failed, mock fallback:', String(e?.message || e).slice(0, 120))
    }
  }
  return { live: false, data: MOCK.mails.slice(0, limit) }
}

function decodeBody(part) {
  if (!part) return ''
  let out = ''
  if (part.body?.data) {
    const text = Buffer.from(part.body.data, 'base64url').toString('utf8')
    if ((part.mimeType || '').includes('html')) out += text.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
    else out += text
  }
  for (const child of part.parts || []) out += '\n' + decodeBody(child)
  return out
}

export async function getMessageDetail(id) {
  if (has('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN') && !String(id).startsWith('m')) {
    try {
      const { gmail } = await googleClients()
      const full = await gmail.users.messages.get({ userId: 'me', id, format: 'full' })
      const hdr = (n) => full.data.payload?.headers?.find((h) => h.name === n)?.value || ''
      const body = decodeBody(full.data.payload).replace(/\s+/g, ' ').trim().slice(0, 4000)
      return {
        live: true,
        detail: {
          id, threadId: full.data.threadId,
          who: hdr('From').replace(/<.*>/, '').trim().slice(0, 50),
          email: (hdr('From').match(/<([^>]+)>/)?.[1] || hdr('From')).trim().toLowerCase(),
          topic: hdr('Subject').slice(0, 100) || '(no subject)', date: hdr('Date'),
          body: body || (full.data.snippet || ''),
        },
      }
    } catch (e) {
      console.warn('[gmail-detail] live failed:', String(e?.message || e).slice(0, 100))
    }
  }
  const mock = MOCK.mails.find((m) => m.id === id) || MOCK.mails[0]
  return { live: false, detail: { id: mock.id, who: mock.from, email: '', topic: mock.subj, date: '', body: `${mock.snippet}. Draft reply: ${mock.draft}` } }
}

export async function listSentThreads(limit = 10) {
  if (!has('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN')) return { live: false, data: [] }
  const { gmail } = await googleClients()
  const profile = await gmail.users.getProfile({ userId: 'me' }).catch(() => null)
  const ownEmail = String(profile?.data?.emailAddress || '').toLowerCase()
  const list = await gmail.users.messages.list({ userId: 'me', q: 'in:sent older_than:2d newer_than:30d', maxResults: limit })
  const seen = new Set()
  const threads = []
  for (const m of list.data.messages || []) {
    if (!m.threadId || seen.has(m.threadId)) continue
    seen.add(m.threadId)
    const thread = await gmail.users.threads.get({ userId: 'me', id: m.threadId, format: 'metadata' })
    const msgs = thread.data.messages || []
    if (!msgs.length) continue
    const last = msgs[msgs.length - 1]
    const hdr = (msg, n) => msg.payload?.headers?.find((h) => h.name === n)?.value || ''
    const who = hdr(last, 'To')
    if (ownEmail && who.toLowerCase().includes(ownEmail)) continue
    threads.push({
      id: m.threadId,
      lastFromMe: (last.labelIds || []).includes('SENT'),
      lastAt: Number(last.internalDate || Date.now()),
      ageDays: Math.max(0, Math.floor((Date.now() - Number(last.internalDate || Date.now())) / 86400000)),
      who: hdr(last, 'To').replace(/<.*>/, '').trim().slice(0, 40),
      email: (hdr(last, 'To').match(/<([^>]+)>/)?.[1] || hdr(last, 'To')).trim().toLowerCase(),
      topic: hdr(last, 'Subject').replace(/^Re:\s*/i, '').slice(0, 70) || '(no subject)',
      snippet: (last.snippet || '').slice(0, 160),
      bulk: Boolean(hdr(last, 'List-Unsubscribe') || /bulk|list/i.test(hdr(last, 'Precedence'))),
    })
  }
  return { live: true, data: threads }
}

function threadShape(threadId, msgs, ownEmail) {
  if (!msgs?.length) return null
  const last = msgs[msgs.length - 1]
  const hdr = (msg, n) => msg.payload?.headers?.find((h) => h.name === n)?.value || ''
  const fromMe = (last.labelIds || []).includes('SENT')
  const rawPerson = fromMe ? hdr(last, 'To') : hdr(last, 'From')
  return {
    id: threadId,
    lastFromMe: fromMe,
    lastAt: Number(last.internalDate || Date.now()),
    ageDays: Math.max(0, Math.floor((Date.now() - Number(last.internalDate || Date.now())) / 86400000)),
    who: rawPerson.replace(/<.*>/, '').trim().slice(0, 40),
    email: (rawPerson.match(/<([^>]+)>/)?.[1] || rawPerson).trim().toLowerCase(),
    ownEmail,
    topic: hdr(last, 'Subject').replace(/^Re:\s*/i, '').slice(0, 70) || '(no subject)',
    snippet: (last.snippet || '').slice(0, 180),
    bulk: Boolean(hdr(last, 'List-Unsubscribe') || /bulk|list/i.test(hdr(last, 'Precedence'))),
  }
}

export async function listInboundThreads(limit = 10) {
  if (!has('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN')) return { live: false, data: [] }
  const { gmail } = await googleClients()
  const profile = await gmail.users.getProfile({ userId: 'me' }).catch(() => null)
  const ownEmail = String(profile?.data?.emailAddress || '').toLowerCase()
  const list = await gmail.users.messages.list({ userId: 'me', q: 'in:inbox newer_than:14d', maxResults: limit })
  const seen = new Set()
  const threads = []
  for (const m of list.data.messages || []) {
    if (!m.threadId || seen.has(m.threadId)) continue
    seen.add(m.threadId)
    const thread = await gmail.users.threads.get({ userId: 'me', id: m.threadId, format: 'metadata' })
    const shape = threadShape(m.threadId, thread.data.messages || [], ownEmail)
    if (shape && !shape.lastFromMe) threads.push(shape)
  }
  return { live: true, data: threads }
}

export async function getThreadState(threadId) {
  if (!has('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN')) return null
  const { gmail } = await googleClients()
  const profile = await gmail.users.getProfile({ userId: 'me' }).catch(() => null)
  const ownEmail = String(profile?.data?.emailAddress || '').toLowerCase()
  const thread = await gmail.users.threads.get({ userId: 'me', id: threadId, format: 'metadata' })
  return threadShape(threadId, thread.data.messages || [], ownEmail)
}

export async function searchMail(q, limit = 3) {
  if (has('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN')) {
    try {
      const { gmail } = await googleClients()
      const list = await gmail.users.messages.list({ userId: 'me', q: String(q || ''), maxResults: limit })
      const hits = []
      for (const m of list.data.messages || []) {
        const full = await gmail.users.messages.get({ userId: 'me', id: m.id, format: 'metadata', metadataHeaders: ['Subject', 'From'] })
        const hdr = (n) => full.data.payload?.headers?.find((h) => h.name === n)?.value || ''
        hits.push({
          source: 'Gmail',
          id: m.id,
          threadId: m.threadId,
          email: (hdr('From').match(/<([^>]+)>/)?.[1] || hdr('From')).trim().toLowerCase(),
          from: hdr('From').replace(/<.*>/, '').trim().slice(0, 40),
          title: hdr('Subject').slice(0, 80) || '(no subject)',
          text: `${hdr('From').replace(/<.*>/, '').trim()}: ${(full.data.snippet || '').slice(0, 180)}`,
        })
      }
      if (hits.length) return { live: true, data: hits }
    } catch (e) {
      console.warn('[gmail-search] live failed:', String(e?.message || e).slice(0, 100))
    }
  }
  const needle = String(q || '').toLowerCase()
  const hits = MOCK.mails
    .filter((m) => !needle || `${m.from} ${m.subj} ${m.snippet}`.toLowerCase().includes(needle.split(/\s+/)[0]))
    .map((m) => ({ source: 'Gmail', title: m.subj, text: `${m.from}: ${m.snippet}` }))
  return { live: false, data: hits }
}

export async function searchWorkspace(q) {  if (process.env.NOTION_TOKEN) {
    try {
      const { Client } = await import('@notionhq/client')
      const notion = new Client({ auth: process.env.NOTION_TOKEN, timeoutMs: 9000 })
      const found = await notion.search({ query: String(q || ''), page_size: 5 })
      const pages = found.results.filter((r) => r.object === 'page')
      const data = []
      for (const p of pages.slice(0, 3)) {
        const title =
          p.properties?.title?.title?.[0]?.plain_text ||
          p.properties?.Name?.title?.[0]?.plain_text ||
          'Untitled'
        let text = ''
        try {
          const blocks = await notion.blocks.children.list({ block_id: p.id, page_size: 20 })
          text = blocks.results
            .map((b) => (b[b.type]?.rich_text || []).map((t) => t.plain_text).join(''))
            .filter(Boolean)
            .join(' ')
            .slice(0, 500)
        } catch { /* content unreadable — title only */ }
        data.push({ title: String(title).slice(0, 80), text: text || '(no readable text)' })
      }
      const stop = new Set(['what', 'did', 'does', 'the', 'and', 'for', 'with', 'from', 'that', 'this', 'have', 'about'])
      const terms = String(q || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !stop.has(w))
      const relevant = terms.length
        ? data.filter((d) => terms.some((t) => `${d.title} ${d.text}`.toLowerCase().includes(t)))
        : data
      return { live: true, data: relevant }
    } catch (e) {
      console.warn('[notion] live failed, mock fallback:', String(e?.message || e).slice(0, 120))
    }
  }
  const hits = MOCK.notes.filter((n) => (n.title + ' ' + n.text).toLowerCase().includes(String(q).toLowerCase()))
  return { live: false, data: hits.length ? hits : MOCK.notes }
}

// ---------- Slack (env-gated live vs mock) ----
// Needs SLACK_BOT_TOKEN (xoxb-...) with channels:history,groups:history,im:history,mpim:history.
// No token -> mock data so the simulator demo still works.
async function slackApi(path, params = {}) {
  const token = process.env.SLACK_BOT_TOKEN
  if (!token) throw new Error('no SLACK_BOT_TOKEN')
  const qs = new URLSearchParams(params).toString()
  const r = await fetch(`https://slack.com/api/${path}${qs ? '?' + qs : ''}`, {
    headers: { Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(9000),
  })
  const j = await r.json()
  if (!j.ok) throw new Error(`slack ${path}: ${j.error || 'failed'}`)
  return j
}

export async function listSlackRecent(limit = 5) {
  if (!process.env.SLACK_BOT_TOKEN) {
    return { live: false, data: MOCK.slack.slice(0, limit) }
  }
  try {
    const convs = await slackApi('conversations.list', { types: 'public_channel,private_channel,mpim,im', limit: 50, exclude_archived: true })
    const channels = (convs.channels || []).slice(0, 12)
    const nameById = {}
    for (const c of channels) nameById[c.id] = c.name ? '#' + c.name : (c.user ? 'DM' : 'chat')
    const out = []
    for (const c of channels) {
      try {
        const h = await slackApi('conversations.history', { channel: c.id, limit: 3 })
        for (const m of h.messages || []) {
          if (m.bot_id || m.subtype === 'channel_join') continue
          out.push({
            id: `${c.id}:${m.ts || ''}`,
            from: m.user || 'slack',
            channel: nameById[c.id] || 'chat',
            text: String(m.text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 220),
            ts: m.ts || '',
          })
          if (out.length >= limit * 2) break
        }
      } catch { /* one bad channel must not kill the digest */ }
      if (out.length >= limit * 2) break
    }
    // Resolve user names best-effort (cached per boot).
    try {
      const ids = [...new Set(out.map((m) => m.from).filter((u) => /^U[A-Z0-9]+$/.test(u)))].slice(0, 10)
      for (const uid of ids) {
        try {
          const u = await slackApi('users.info', { user: uid })
          const name = u.user?.profile?.display_name || u.user?.real_name
          if (name) for (const m of out) if (m.from === uid) m.from = String(name).slice(0, 30)
        } catch { /* keep raw id */ }
      }
    } catch { /* names optional */ }
    if (out.length) return { live: true, data: out.slice(0, limit) }
  } catch (e) {
    console.warn('[slack] live failed, mock fallback:', String(e?.message || e).slice(0, 120))
  }
  return { live: false, data: MOCK.slack.slice(0, limit) }
}

export async function searchSlack(q, limit = 5) {
  const needle = String(q || '').toLowerCase()
  const all = await listSlackRecent(12).catch(() => ({ data: MOCK.slack }))
  const hits = (all.data || [])
    .filter((m) => !needle || `${m.from} ${m.channel} ${m.text}`.toLowerCase().includes(needle.split(/\s+/).find((w) => w.length > 2) || ''))
    .slice(0, limit)
    .map((m) => ({ source: 'Slack', title: `${m.from} in ${m.channel}`, text: m.text, id: m.id }))
  return { live: Boolean(all.live), data: hits }
}

// ---------- Writes (need gmail.send / calendar.events / notion write caps) ----
function mime(to, subject, body) {
  const msg = ['To: ' + to, 'Subject: ' + subject, 'Content-Type: text/plain; charset=utf-8', '', body].join('\r\n')
  return Buffer.from(msg).toString('base64url')
}

export async function sendMail({ to, subject, body, threadId }) {
  const { gmail } = await googleClients()
  const raw = mime(to || 'me', subject || '(no subject)', body || '')
  const r = await gmail.users.messages.send({ userId: 'me', requestBody: { raw, threadId } })
  return { sent: true, id: r.data.id }
}

export async function createCalEvent({ title, start, end, attendees, description }) {
  const { calendar } = await googleClients()
  const s = start || new Date(Date.now() + 3600000).toISOString()
  const r = await calendar.events.insert({
    calendarId: 'primary',
    requestBody: {
      summary: title || '(no title)', description: description || '',
      start: { dateTime: s }, end: { dateTime: end || new Date(new Date(s).getTime() + 1800000).toISOString() },
      attendees: (attendees || []).map((email) => ({ email })),
    },
  })
  return { sent: true, id: r.data.id, link: r.data.htmlLink }
}

export async function createNotionTask({ title, parentPageId }) {
  const { Client } = await import('@notionhq/client')
  const notion = new Client({ auth: process.env.NOTION_TOKEN, timeoutMs: 9000 })
  // Prefer a configured parent (NOTION_TASKS_DB=database id or page id); else fail safe.
  const parent = process.env.NOTION_TASKS_DB
  const payload = parent
    ? (parent.includes('-')
      ? { parent: { database_id: parent }, properties: { Name: { title: [{ text: { content: title } }] } } }
      : { parent: { page_id: parent }, properties: { title: [{ text: { content: title } }] } })
    : null
  if (!payload) throw new Error('set NOTION_TASKS_DB (database or page id) to enable task writes')
  void parentPageId
  const r = await notion.pages.create(payload)
  return { sent: true, id: r.id }
}
