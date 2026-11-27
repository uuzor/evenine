# G2 Work Brief — Track 04 (AI Assistants & Work) · Mastra + Nvidia

Glanceable work on G2: **ask anything → brief → meet → chase → inbox → act**, all with one hand.
Core on **Claude / ChatGPT / OpenRouter + Notion + Google Workspace (Gmail/Calendar/Drive)** via a Mastra harness.

Judging hook (**read + write**): one glance, then press runs the action marked `>` — no dictation.

## UX: first screen, navigation, markup

**First card is Brief, not a menu.** It ranks the moment: next meeting, top loop, top mail — swipe moves the `>` cursor and the right rail previews whatever it sits on (press opens it). The deck: Ask (streamed answers) → Brief (ranked 3) → Meet (this meeting) → Chase (one loop per card) → Inbox (one item + its rule) → Act (say it, see what's staged). Every card is a left pane (the flow, the only tap target) plus a right rail (preview/context for the selection — never the same everywhere). The demo video records the lens box directly: 576×288 of the app's own output, scaled 2x, nothing composited.

| Card | Job | Press (`>`) | Swipe |
|---|---|---|---|
| Ask | Streamed answers at your pace; rail cites the source | Pause / Talk more | Leaves (answer keeps streaming) |
| Brief | 3 ranked items, `>` cursor; rail previews the cursor | Open cursor item | Move cursor + preview |
| Meet | Goal / Last decision / Open loop (+ sources in rail) | Nudge loop owner / Prep ready | Next card |
| Chase | One person owed, age + draft; rail shows the thread | Open actions | Next/previous loop |
| Actions | Draft a nudge / Snooze / Done / Not waiting | Pick selected | Move `>` |
| Inbox | AI-filtered important items (mail + meeting + Notion) | More detail | Next/previous item |
| Detail | Page 1: who / what / ask (read-only) | Read draft | Next/previous item |
| Detail · draft | Page 2: one-line draft + per-type actions | Mail: Draft/Snooze/Done · Meeting: Prep/Move · Notion: Make task · Back | Change choice |
| Review | What will actually leave: To / Subj / first line | Hold 15s & send | Back to the draft |
| Receipt | Countdown, then the result in words | Undo while counting; Done after | Back |
| Act | Say the outcome or a command; staged pile below | Done (capture) / Review staged | Next card |
| Captured | Decision + task + mail; approve or Undo | Approve all / Undo a queued send | Back to Brief |

**Mail is filtered, not listed.** Every missed email passes deterministic named rules (`noise` → archive, `document` → action, `urgent`/`ask+deadline`/`ask` → reply, else keep — see CAPABILITIES; asserted by `npm run test:rules`). The mail-filter agent may only *upgrade* a miss, never hide or downgrade a rule hit — same morning, same brief. Every Inbox line carries its rule (`ask+deadline · reply by Friday`), and the rail reads `LIVE` only when Gmail, Calendar, and Notion are all live, else `SAMPLE`. Only important mail reaches Inbox; updates hide under `N hidden` until asked for ("show me receipts") or via Show updates. Per-type Detail actions: mail (Draft/Snooze/Done), calendar event (Prep/Move), Notion (Make task).

| Input | Action |
|---|---|
| SWIPE UP/DOWN (scroll) | Move the cursor (Brief/Inbox/Chase preview follows on the right) or next/previous card at the edge |
| PRESS (click) | Open the `>` item / run the card action |
| LONG-PRESS | Hold-to-talk → Act from anywhere (hardware only) |
| DOUBLE-PRESS | Exit (mode 1 dialog — QA required) |

**Display studio (companion → glasses, live).** The firmware has one fixed font — no face/size/bold — so style lives in tunables, persisted on-device (`setLocalStorage` + `localStorage` fallback): frame `classic`/`soft` (rounded)/`heavy` (2px)/`none` · rule `─`/`━`/`···` · glow `standard`/`high`/`night` (text brightness) · markers `●○`/`■□`/`★☆` · print `standard`/`large` (fewer chars/line) · pace `slow`/`steady`/`fast` (answer streaming speed: 1/2/4 words per 250ms — match it to your reading speed). Frame changes rebuild once; the rest apply flicker-free.

**Markup legend (text-only display):** bordered card = one job · `>` = selected/default action · labels (`Goal`, `Last`, `Open`, `Draft:`) precede values · words always accompany glyphs. Accessibility rules: short front-loaded lines, plain status words (`Listening`, `Thinking...`, `Done:`), no colour-only meaning, no unsupported glyphs (for example `✓` is absent from the firmware font), and sends are staged then approved.

Display: 576×288 monochrome, header strip + left flow pane + right preview rail + pager. Mic PCM streams to *your* server (`/api/stt` → Deepgram).

## Harness (Mastra + Nvidia)

- Model: `nvidia/mistralai/mistral-large-4-1t-a52b` (tool-calling verified; `reasoning_effort: low` + `maxOutputTokens: 1024` — without headroom the thinker burns all tokens on reasoning and emits no content).
- `server/mastra/tools.mjs` — `get-brief`, `get-inbox`, `search-notes`, `queue-action` (all `createTool` + zod), backed by `integrations.mjs` (env-gated live vs mock).
- `server/mastra/agent.mjs` — `work-brief-agent` + `Memory(lastMessages: 20)` + `LibSQLStore(file:./.mastra.db)`.
- `server/.env` holds `NVIDIA_API_KEY` + `DEEPGRAM_API_KEY` (local only, gitignored).
- Endpoints: `GET /brief|/inbox` (fast, no LLM - live Gmail + Calendar verified) · `POST /notes/search|/ai/brief|/agent/generate` (agent+memory) · `POST /stt` (Deepgram nova-2, raw linear16 16k mono) · `POST /voice/answer` (STT→agent, or `{text}` direct).
- Proven: tool loop `getBriefTool` → "**Sync w/ Aisha — 10:30** (Aisha + 2)"; voice chain Q→"**Next:** Sync w/ Aisha at 10:30 (Aisha + 2). Bring Q3 report?"; **live Notion** search returns real workspace pages (e.g. QuadraticMarket doc).

## Glasses voice flow

TAP to ASK → speak (PCM buffered, ~5s cap) → ▲ Ask sends `/voice/answer` → answer renders on the 576×288 canvas. Phone UI mirrors it via text box (same agent path) and can jump directly to any screen for accessibility/simulator testing.

Ask also answers with citations (`"Title" (Source) — snippet`), and `research <topic>` runs agent research: deterministic evidence gathering across Gmail, Notion, Slack, and Calendar, then one agent synthesis where every claim cites its evidence number. Results land as a titled collection with the same per-type actions as any other card.

## Run (judge quickstart: zero keys, full flow in the simulator)

```cmd
npm install
npm run server
:: new terminal:
npm run dev
evenhub-simulator.cmd http://localhost:5175 --automation-port 9897
```

No keys needed — backend is mock-first (`Ping` in phone UI returns `{"ok":true}`; glasses show `SAMPLE` in the rail). `data-go` buttons 1–6 jump the glasses to any card. Hash deep-links drive scripted states without touching anything: `#go=brief` (glance), `#go=inbox`, `#go=detail`, `#research=budget` (agent research), `#askq=pricing` (streamed answer), `#frame=heavy` / `#marker=stars` (Display studio). All state-changing writes stage to the approval queue — dry-run default, nothing leaves the machine.

Live keys (server only, never in app): copy `server/.env.example` → `server/.env`, set `OPENROUTER_API_KEY`, `GOOGLE_*`, `NOTION_TOKEN`, restart server. Whitelist stays `localhost:8787` in `app.json` (add prod URL before pack).

## Pack / submit (upload early — builds wait for review)

```cmd
npm run build
evenhub.cmd pack app.json dist -o out.ehpk
evenhub login                    # interactive, once
evenhub create out.ehpk --name "G2 Work Brief" --tagline "Glanceable work: ask, brief, act — nothing sends without a tap"
```

Demo (3-min video): simulator split-screen, all on the lens box: 1) Brief — swipe moves the cursor, rail previews each item live, 2) open a mail — read draft — Review shows exactly what will send — hold countdown — receipt, 3) Ask a question — answer streams word-by-word with the citation in the rail. Show the `2/6` + dots orientation and the phone Start-here buttons.

A team can submit up to 2 projects and every build waits for organizer review, so upload days before the deadline, not hours. Track: **04 (AI Assistants & Work)** only — Slack appears as a bonus source, but the core is Track 04 apps. Keep an eye on Discord DMs around Dec 1: top-20 projects pitch that evening in Discord (format TBA — prepare a 3-min live sim demo + slides backup). Winners announced Dec 3.

## Provenance (what existed before build week Nov 23–29)

Even Hub SDK/CLI/simulator + `evenhub-templates/minimal` event pattern (envelope check, exit mode 1, debounce) + npm libraries (Mastra, googleapis, Notion client, Deepgram API). **All work-brief logic, backend, rules, research, streaming UI, and UX were built Nov 25–27 for this hackathon** — no pre-existing app code, no private stand-ins. The backend is mock-first: judges run the full glasses flow in the simulator with zero keys (offline cards say so on-lens); live Gmail/Calendar/Notion light up when `server/.env` is filled.

## Next TODOs (for judges: API gaps)

1. Gmail/Calendar server OAuth needs pairing-code UX in WebView (no Google sign-in).
2. Notion search needs offline cache for glasses latency.
3. STT needs first-party PCM→text helper (every team re-builds Whisper proxy).
4. Ring scroll events undocumented in sim — had to guess TOP/BOTTOM mapping.
5. `network` whitelist rejects dynamic LAN IPs — QR dev flow needs wildcard.
