# G2 Work Brief — Locked capability list

Status: built and simulator-verified unless marked [GAP]. Everything that sends
is staged to the approval queue and needs one tap. Nothing auto-sends
(`LIVE_WRITES=true` arms real Gmail/Calendar sends; default is dry-run).

Glyphs verified on the firmware path (sim LVGL, no missing-glyph warnings):
`●○ ■□ ★☆ ─ ━ · ▲▼ >`. Absent: `✓`, emoji (e.g. ✉️ degrades silently —
skipped, never crashes; stale queue items may still carry emoji).

## SAY (voice on glasses, or phone text box — same endpoint)

| # | Say | What happens |
|---|---|---|
| 1 | "What did I miss?" | AI catch-up summary: N important, what they are; opens the Inbox card |
| 2 | "Tell me more about Ada" / "...about 2" | Opens full Detail for that person/item (body, ask, draft) |
| 3 | "Remind me to reply to Ada" | Creates a tracked reminder loop for Ada's thread |
| 4 | "Remind me to reply to Ada in 3 days" | Same, with a 3-day due date (`in N days/weeks`, `tomorrow`) |
| 5 | "Aisha owns the deck by Friday" | Outcome parse → task (owner + due) + follow-up email staged; Captured card confirms |
| 6 | "Remind me to send the deck" | Stages a task |
| 7 | "Note: parking is $20 a day" | Stages a note as a task |
| 8 | "Always flag Base44" / "Always flag Aisha" | Adds a focus rule (person or keyword); future matches surface |
| 9 | "What is my next meeting?" | Meeting + prep answer from live Calendar |
| 10 | "What did we decide on pricing?" | Unified Gmail + Notion + Calendar answer with source labels |
| 11 | Any other question | Agent answers with tools + memory — streams word-by-word on the Ask card, cited in the rail |
| 12 | "Research Q4 budget" | Agent research: cited evidence across mail + notes + Slack + calendar as a titled collection; synthesis first, every claim has a source |

## RULES (deterministic ranking, named on screen — the agent only words things)

Evaluated in order, first match wins. Tests: `npm run test:rules`.

| Rule | Action | Meaning |
|---|---|---|
| `noise` (newsletter/promo/social/bulk/no-reply) | ARCHIVE | Automated sender — never shown, filed under updates |
| `document` (sign/pay/file/invoice) | ACTION | Something to sign, pay or file — money first |
| `urgent` (failure/security/deadline) | REPLY | Money/server risk |
| `ask+deadline` (question + stated date) | REPLY | Decays fastest — outranks plain asks |
| `ask` (direct question) | REPLY | Needs your reply |
| `record` (receipts) | ARCHIVE | Proof, no action |
| `unread` / `default` / `filed:*` | KEEP | Shown or hidden by the importance scorer |

Screens rank REPLY before ACTION before KEEP at equal importance. The mail-filter
agent may only *upgrade* a miss to needs-reply — it can never hide or downgrade
what a rule caught. Every Inbox line carries its rule (`ask+deadline · reply
by Friday`), so the ranking is auditable on the lens itself. Provenance lives in
the rail: `LIVE` (all three sources live) vs `SAMPLE` (bundled sample data),
adjudicated by the 15-minute snapshot — never strobed by a single flaky poll.

## TAP (glasses — Ask → Brief → Meet → Chase → Inbox → Act; left flow pane + right preview rail)

| # | Card | Press (▲ / click) | Swipe (▼ / ▲) |
|---|---|---|---|
| 12 | Ask (answers stream word-by-word; rail cites the source) | Pause / Talk more (follow-up) | Leaves (answer keeps streaming) |
| 13 | Brief (3 ranked items, `>` cursor; rail previews the cursor) | Open cursor item (meeting→Meet, loop→actions, mail→Detail) | Move cursor; edge exits card |
| 14 | Meet (goal / last decision / open thread; sources in rail) | Nudge loop owner / Prep ready | Next card |
| 15 | Chase (one owed reply per card; rail shows the thread + draft) | Open actions: **Draft reply / Snooze 1 day / Done / Not waiting** | Next/previous loop; edge exits card |
| 15b | Actions modal (choice list for the loop) | Pick selected | Change choice; edge back to Chase |
| 16 | Inbox (important mail + live Calendar meeting + Notion updates, source-labelled; rail shows who/what/rule) | More detail on the selected item | Next/previous item; edge exits card |
| 17 | Detail · page 1 (read-only: source, who, topic, summary, ask) | Read draft / See actions → page 2 | Next/previous item; edge back to Inbox |
| 17b | Detail · page 2 (one-line draft preview + all actions — nothing cut off) | Draft reply / Snooze 1 day / Done (mail) · Prep task / Move +15m (meeting) · Make task (Notion) · Back → page 1 | Change choice; edge back to story page |
| 18 | Act (say it; staged pile listed; `Heard:` echo + mic meter) | Done (capture) / Review staged | Next card |
| 19 | Captured | Approve all staged actions | Back to Brief |
| 20 | Double-press anywhere | Exit dialog (QA requirement) | — |
| 21 | Long-press anywhere | Hold-to-talk: jump to Act (voice) — hardware only, sim can't send it | — |
| 22 | Review (mail send, before anything leaves) | Hold 15s & send | Back to the draft |
| 23 | Receipt (countdown → result) | Undo send while counting; Done after it expires | Back |
| 24 | Offline (Brief when the backend is unreachable) | Retry now | — |
| 25 | Display studio (companion; persists on-device) | Frame classic/soft/heavy/none · rule ─/━/··· · glow std/high/night · markers ●○/■□/★☆ · print std/large · pace slow/steady/fast | Applies live; frame rebuilds once |

## PHONE (companion UI, same backend)

| # | Control | What it does |
|---|---|---|
| 20 | Summarize missed + "Ada / 2" + More detail | Text path for the full Inbox → Detail flow; pushes the result card to the glasses |
| 21 | Ask your notes | Free-form agent Q&A with memory — answer streams on the Ask card, cited in the rail |
| 22 | Focus rules add + Quiet toggle | Add person/keyword rules; Quiet = focus items only |
| 23 | Remind me to reply (person + due) | Same as voice #3/4, typed |
| 24 | Meeting outcome box | Type an outcome instead of speaking it; same staging |
| 25 | Approve top / Reject top / Snapshot | Same as ▲ on glasses; simulator/rings not required |
| 26 | Start-here 1–6 buttons | Jump the glasses to any card (accessibility/testing) |
| 27 | Research box | Type a topic; agent research pushes a cited evidence collection to the glasses |

## AUTO (background watcher + snapshot, no taps needed)

| # | Trigger | Result |
|---|---|---|
| 27 | Snapshot every 15 min + boot | Precomputed glance: meeting, mail digest, loops, context pack, digest line |
| 28 | Meeting within 25 min | Prep context (Goal / Last decision / Open loop) attached |
| 29 | Meeting just ended (<40 min) | Post-meeting follow-up draft + task staged once |
| 30 | Email sent, no reply 48h+ (default) | Open loop opens; escalates: quiet mention → staged nudge → firmer tone, max 1 nudge/day/loop, held in quiet hours (22:00–08:00) |
| 31 | Someone asked, you haven't replied | Loop opens as "X is waiting for your reply" |
| 32 | Explicit commitment detected ("I'll send it by Friday") | Loop opens with that due date (LLM extraction, deterministic fallback) |
| 33 | Reply arrives | Loop auto-closes, no action needed |
| 34 | Snooze / Done / Not-a-loop | Persists; Not-a-loop teaches a sender-level ignore rule |
| 35 | Newsletters, promos, receipts, no-subject, bulk, self-mail, FYI | Never become loops; hidden as updates unless asked for |

## SEND paths (all approval-gated)

| # | Action | Needs |
|---|---|---|
| 36 | Approve reply ping / draft | One ▲ tap (glasses) or Approve button (phone); dry-run unless `LIVE_WRITES=true` |
| 37 | Move meeting +15m / create event | Same approval; needs granted `gmail.send` + `calendar.events` scopes |
| 38 | Notion task | Same approval; needs `NOTION_TASKS_DB` set |
| 39 | Pairing code login | Companion pairing (no Google sign-in inside WebView) |

## GAPS (honest, not yet built)

- G1. No undo window after approving (mock showed "undo for 5s"; sends are immediate once armed).
- G2. No explicit "Schedule X with Y tomorrow 10am" voice intent (agent can do it via tool call, but no dedicated parser + confirm card).
- G3. No daily close-out ("what did I close today?") — memory has the history, no digest view yet.
- G4. No recurring reminders ("every Friday ping Ada") — one-shot due dates only.
- G5. Voice→text→action latency ~60–90s on the agent path; fast paths (digest, detail, focus, outcome-parse) answer in seconds.
- G6. No hardware mic path proven (simulator has no audio input); voice verified via text + Deepgram STT on PCM.
