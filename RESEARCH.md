# Research: Reddit work pain points x EvenHub catalogue

Date: 2026-11-25. Scope: what knowledge workers complain about on Reddit, what already exists for Even G2, and where G2 Work Brief can win.

Method / limits: Reddit direct pages are bot-blocked from this network, so thread evidence below comes from search-index snippets of the linked threads (titles + OP text), not a representative survey. EvenHub's official catalogue loads client-side; category data was read from the official page source and app names cross-checked against the Japanese community mirror (248 apps, 2026-07-21). Treat competitor notes as sampled, not exhaustive.

## 1. Reddit pain points that map to this app

### A. Email overload is an anxiety problem, not a reading problem
- r/productivity: an administrator covering two departments while everyone is on leave: "My anxiety is high dealing with the workload" and asks for hacks for high-volume email. https://www.reddit.com/r/productivity/comments/15h5e3u/best_tips_for_managing_highvolume_emails_and/
- r/productivity: "How to overcome too many daily emails +200". https://www.reddit.com/r/productivity/comments/zvn78x/how_to_overcome_too_many_daily_emails_200/
- r/Outlook: email overload "can hinder productivity and contribute to stress". https://www.reddit.com/r/Outlook/comments/1827x28/tackling_email_overload_strategies_for_enhanced/

Fit now: MAIL shows one mail at a time with a draft; NOW shows counts; VIP/keyword rules stage replies.
Gap: users do not need a smaller inbox client. They need only the few mails that need *them*, with age and consequence. Add: action-only filter, `Waiting 3d` age labels, defer/archive as ▼ choices, and an "inbox cleared in 30s" progress count.

### B. Follow-ups and open loops leak (strongest repeated pain)
- r/productivity: Outlook flags fail because "i lose track of things that are flagged". https://www.reddit.com/r/productivity/comments/y2c49o/system_for_email_follow_up_tracking/
- r/productivity: outreach to ~100 people, "most of my day is spent in meetings, I find myself forgetting to follow up with people who didn't reach back". https://www.reddit.com/r/productivity/comments/1b9q847/how_do_you_stay_on_top_of_your_email_follow_ups/
- r/productivity: "99% of my emails need to be followed up on... I'm struggling keeping track of my requests and whether they've been fulfilled." https://www.reddit.com/r/productivity/comments/1blb0v7/how_to_keep_track_of_work_requests_and_email/
- r/ProductManagement workflow that resonates: archive + create a task with due date, or forward + create a follow-up reminder. https://www.reddit.com/r/ProductManagement/comments/kkfkrf/for_folks_that_get_a_ton_of_work_emails_everyday/

Fit now: approval queue + post-meeting follow-up drafts.
Best next feature (P0): **Open Loops radar**. Track sent threads with no reply >48h and unfulfilled requests; NOW shows `WAITING: Aisha - Q3 - 2d`, ▲ stages a ping draft, ▼ next loop. This is more defensible than generic inbox AI.

### C. Meetings consume the day and still end without closure
- r/work: meeting overload discussion centres on interruption and opportunity cost of meetings. https://www.reddit.com/r/work/comments/12pdke5/what_to_do_about_meeting_overload/

Fit now: MEET brief, T-25m prep, post-meeting follow-up draft.
Gap: before a meeting users need *context*, not the invite text: goal, last decision, open loop with these attendees. After a meeting they need a 20-second capture while walking away.
P0: **MEET context pack** (Goal / Last decision / Open loop, pulled from related Gmail + Notion) and **post-meeting voice outcome**: speak "Decision X, Aisha owns Y by Friday" -> structured Notion task + follow-up email staged for approval.

### D. Notes exist, but retrieval fails at the moment of need
Catalogue behaviour (below) shows many browse/read clones of Notion/Obsidian/Docs. The work pain is not browsing on glasses; it is asking "what did we decide?" between meetings without opening five apps.

Fit now: ASK voice -> Notion search + agent + memory.
P1: **Unified Ask with sources**: search Gmail + Notion + Calendar together and label the source on glasses (`Notion: Pricing...`), then offer one action (`> Make task`). Add Drive after the hackathon if time is short.

### E. Capture happens away from the keyboard
Catalogue has many hands-free notes/voice memo apps, which validates the behaviour. Our difference should be routing, not recording: a spoken capture becomes a task, a follow-up, or a question, staged safely.
P1: **Voice command router** from ASK and via a NOW choice: "Remind me...", "Note...", "Ask..." -> Notion task/inbox/question, always ending in the approval queue.

### F. Focus / notification fatigue (validate, not yet proven above)
Hypothesis to validate in interviews: users will accept another surface only if it is quieter than the phone. NOW must stay a digest, not a notification firehose.
P1: **Focus rules**: only VIP people, named projects, deadlines, and open loops can appear on NOW; everything else waits for the next snapshot. Let users create rules by voice ("always flag Base44").

## 2. EvenHub catalogue alignment

Official catalogue categories include **AI** ("Contextual agents & LLM interfaces for hands-free intelligence") and **Productivity** ("Focused workspace enhancements for seamless task management and execution"). Position Work Brief primarily as Productivity, secondarily AI: judges and users buy the outcome, not the model.

Adjacent apps sampled from the catalogue mirror:

| Neighbour | What it does | Our difference |
|---|---|---|
| Morning G2 | Morning brief | Ours is all-day: next meeting + needs-you + approvals, refreshed by snapshot workflow |
| GlassMail | AI Gmail inbox, browse and reply | Ours adds Calendar + Notion, rules, staged approval queue, follow-up tracking |
| LensMail | Microsoft 365 mail on G2 | Single-source mail client; ours is cross-source work loop |
| Notion (browse) | Browse Notion databases | Browsing is slow on glasses; ours answers and creates tasks |
| G2 Calendar / Calendar / LifePal | Calendar/tasks viewing | Ours adds prep context and post-meeting closure |
| AI Second Brain | Capture meetings/thoughts, recall | Capture/recall stops at memory; ours executes via Gmail/Calendar/Notion |
| Lipnote | Record meetings, summarize | Summary is an endpoint; ours turns it into approved actions |
| Messages | View/answer messages and socials | Chat-first; ours is one-action approval, not conversation |
| IRIS / OpenClaw HUD / Caduceus / OcuClaw / Agent Home | General AI assistants/agents | Generic chat is broad and slow; ours is a constrained workflow with human approval and dry-run safety |
| BetterDashboard / ConDash | Personal dashboards | Dashboards display; ours decides and acts |
| ER Copilot | Run a service queue from glasses | Closest validation of the queue idea; ours is knowledge-work (mail/meetings/notes), not service ops |
| G2 Reply Assist / Sayvi | Reply suggestions in conversation | Useful pattern; ours drafts before the moment and queues for one-tap approval |

White space: no sampled catalogue app closes the full loop **sense -> decide -> approve -> act -> follow up** across Gmail + Calendar + Notion. That loop, not "AI assistant on glasses", is the pitch.

One-line positioning: **"Your next meeting, urgent mail, and approvals - one glance, one tap."**

## 3. Prioritized ideas

P0 (build before Demo Day if time):
1. Open Loops radar: no-reply >48h + unfulfilled requests, age labels, one-tap ping draft.
2. Post-meeting voice outcome: 20-second decision/owner/deadline capture -> task + follow-up staged.
3. MEET context pack: Goal / Last decision / Open loop from related mail + notes.

P1:
4. Unified Ask across Gmail + Notion + Calendar with source labels.
5. Focus rules by person/project, created by voice; quiet digest otherwise.
6. Inbox-in-30-seconds mode: action-only mail, progress (`Done 2/5`), defer/archive choices.

P2 (post-hackathon niches):
7. Founder/sales watchlist: investors/customers, last-touch age, tone-aware ping drafts from memory.
8. One Thing accessibility mode: a single action on screen, nothing else, for cognitive-load-sensitive users.
9. Support-ops pack: SLA timers and canned-reply approvals (validated by ER Copilot's queue framing).

## Android apps doing almost the same thing — and how they wedge

Researched Nov 2026. Everyone below touches one of our three jobs (catch up on mail, prep meetings, close follow-ups). None closes the full loop across Gmail + Calendar + Notion with one-tap approval on glasses.

### Direct email competitors

| App | Wedge | Price signal | Gap we exploit |
|---|---|---|---|
| Superhuman | **Speed.** Keyboard-first triage, split inbox, auto-reminders, AI drafts | $30/mo | Speed dies on touchscreens; Gmail+Outlook only; no meeting prep, no notes; expensive under ~50 mails/day |
| Shortwave | **AI-first replacement inbox.** Bundles, AI assistant w/ calendar, Ghostwriter in your voice | $8.50–24/mo | Gmail-only; web-first, mobile secondary; still an inbox you sit in — no loop tracking, no proactivity |
| Spark | **Multi-account + teams, generous free tier** | Free / $10/mo | AI is an add-on, not the workflow; no follow-up engine |
| Fyxer | **Executive assistant as a service.** Meeting notes + drafted follow-ups, always-updated follow-up list | Service pricing | Closest on follow-ups — but email-centric, no glasses glance, no Calendar/Notion loop in one place |
| SaneBox | **Filter-only layer.** Triage into important/not, snooze, digests; never switch clients | ~$7/mo | One thing well; no drafts, no meetings, no notes |
| Lindy | **Handles the work email creates.** Text an agent: follow-ups, meeting prep, scheduling, CRM updates | Agent pricing | Closest on "do, don't show" — but lives in chat, no glance UI, no approval queue on body-worn display |
| FiloMail | **Free + action-oriented** (summary, todos, labels, chat) | Free / credits | Triage-only; no meeting prep, no loop tracking |
| Boomerang / Mixmax / Yesware / Mailsuite | **Sales follow-up.** Reminders, tracking, templates, team reporting | Per-seat SaaS | Sales motion, Gmail extensions; no AI importance filter, no cross-app context |

### Adjacent: meeting prep, voice, wearables, platform AI

| Player | Wedge | Gap we exploit |
|---|---|---|
| Zapier agents / Mem.ai / prompt-template briefings (Rob Cressy-style) | DIY pre-meeting brief from calendar+notes | Manual, prompt-based, no product, no follow-through |
| Gemini on Android | Deep Gmail/Drive/Calendar integration, free | Generic assistant: no open-loop memory, no approval queue, no meeting-prep workflow, no fatigue controls |
| Plaud NotePin / Omi / Bee | **Capture everything**, summarize later | Recording without routing: summary is the endpoint. Ours starts from data that already exists and ends in an approved action. No always-on recording needed |
| Limitless Pendant | Just-the-facts day summaries | **Acquired by Meta (Dec 2025), sales halted, support ends 2026** — users migrating; validates the need, opens the lane |
| Notion (Android app) | Shared brain for teams + agents | Browse/search oriented; no glance, no due-date loop tracking, no push-to-action |

### The wedge patterns — and ours

1. **Speed** (Superhuman) owns fast triagers — but speed dies on touchscreens, and triage is not closure.
2. **Replace vs layer.** Shortwave replaces Gmail; SaneBox layers on top. We layer on top of *everything* (Gmail+Calendar+Notion) with zero switching cost — no new inbox to learn.
3. **Service vs product.** Fyxer sells an EA; Lindy sells a text agent. We sell a closed loop with a human gate: staged, approved, sent — dry-run safe by default.
4. **Capture vs action.** Wearables record; we resolve. No new hardware behavior, no consent-mode complexity.
5. **Single-source depth vs cross-source loops.** Every mail app is mail-only; Gemini is broad but loop-blind. **Nobody tracks the open loop across all three sources** — sent-no-reply, they-asked-I-haven't, explicit commitment with a due date — with escalation, quiet hours, and one-tap close on glasses.
6. **Interface.** Everyone fights on phone/desktop. Glasses = one glance + one tap; Lindy texts you, we show you.
7. **Anti-fatigue as a feature.** Caps, quiet hours, sender-level ignore, "Show updates" hidden behind intent — competitors optimize engagement; we optimize silence.

**One-line wedge:** everyone else makes you faster at triage, replaces your inbox, or records everything. We track what is *owed* across mail, meetings, and notes — and close it in one tap, on glasses, with you approving every send.

## Sources (added)
- Superhuman vs Spark/Shortwave comparisons (Lindy, FiloMail, cmdk.email, Superhuman own compare page)
- Shortwave product/changelog pages; Plaud, Limitless (incl. Meta acquisition Dec 2025), Bee/Omi via Forbes AI-wearables 2026 roundup and user threads
- Fyxer (meeting notes + follow-up list), SaneBox, Boomerang/Mixmax/Yesware/Mailsuite follow-up tooling
- Mem.ai meeting-prep, Zapier meeting-prep agent, Gemini Android integration

## Sources (original)
- Reddit threads linked inline above (r/productivity, r/ProductManagement, r/Outlook, r/work)
- Even Hub Catalogue (official): https://hub.evenrealities.com/catalogue
- Even Hub support, catalogue categories and ranking: https://support.evenrealities.com/hc/en-us/articles/17713487224079-How-Even-Hub-Recommends-and-Ranks-Plug-ins
- Community catalogue mirror used for app-name sampling: https://sabowl.sakura.ne.jp/gpsnmeajp/even_g2_catalog.html (via https://note.com/gpsnmeajp/n/naa666a683cda)
- Reddit threads linked inline above (r/productivity, r/ProductManagement, r/Outlook, r/work).
- Even Hub Catalogue (official): https://hub.evenrealities.com/catalogue
- Even Hub support, catalogue categories and ranking: https://support.evenrealities.com/hc/en-us/articles/17713487224079-How-Even-Hub-Recommends-and-Ranks-Plug-ins
- Community catalogue mirror used for app-name sampling: https://sabowl.sakura.ne.jp/gpsnmeajp/even_g2_catalog.html (via https://note.com/gpsnmeajp/n/naa666a683cda)
