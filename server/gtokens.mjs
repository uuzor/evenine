// One-off Google OAuth: mints GOOGLE_REFRESH_TOKEN (no browser on server).
//   1. node server/gtokens.mjs            -> prints consent URL
//   2. open URL, consent, copy ?code=...
//   3. node server/gtokens.mjs <code>      -> prints refresh token
//   4. paste into server/.env as GOOGLE_REFRESH_TOKEN, restart server.
// Scopes start readonly; add gmail.send / calendar.events when enabling writes.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { google } from 'googleapis'

for (const p of [path.join(path.dirname(fileURLToPath(import.meta.url)), '.env')]) {
  try {
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      const t = line.trim()
      if (!t || t.startsWith('#') || !t.includes('=')) continue
      const i = t.indexOf('=')
      const k = t.slice(0, i).trim()
      if (!(k in process.env)) process.env[k] = t.slice(i + 1).trim()
    }
  } catch { /* no .env */ }
}

const oauth2 = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  'http://localhost:8787/api/google/callback',
)

const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
]

const code = process.argv[2]
if (!code) {
  console.log(oauth2.generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: SCOPES }))
} else {
  const { tokens } = await oauth2.getToken(code)
  console.log('REFRESH_TOKEN=' + tokens.refresh_token)
  if (!tokens.refresh_token) console.log('(no refresh token returned — revoke access and retry with prompt=consent)')
}
