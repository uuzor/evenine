# Flow analysis: Aura "WatchOS Trading" → G2 glass-green

Source: `aura.build/s/watchos-trading-80` (32 screens, HTML source pulled from the
public share RPC, not inferred from the thumbnail).

Purpose: steal the *flow mechanics* of a mature watch micro-UI, not its visuals.
A watch and G2 share the same hard constraints: tiny canvas, one hand, no keyboard,
glance-length attention. What differs is that G2 is **monochrome, text-only,
no fills, no images, no color**.

---

## 1. The real screen inventory

| Group | Screens | What each one does |
|---|---|---|
| Entry | 1 Splash | logo only, then auto-advance |
| Glance | 2 Portfolio | label, total, delta, sparkline — **the whole product in one screen** |
| Glance variants | 3 Gainers, 4 Losers | same glance, re-sorted |
| List | 5 Watchlist, 6 scrolled | 3 rows + add button at the end |
| List mode | 7 Watchlist edit | explicit **Done** top-right, minus icons appear |
| Voice in | 8 Dictation | mic pulse + `Listening...` + **echo of what it heard** (`"Apple"`) |
| Results | 9 Search results | matched row highlighted + check mark |
| Detail (5 pages) | 10 Header, 11 Timeframes, 12 Stats, 13 Position, 14 News | one idea per page, swiped |
| Trade | 15 Action menu (Buy / Sell) | one primary (filled), one secondary (outline) |
| Trade | 16 Amount keypad | big number, 3×3 grid |
| Trade | 17 Order type | Market selected (left bar + check) / Limit |
| Trade | 18 Review | `Review Buy`, $500, AAPL, Est. shares, Price |
| Trade | 19 Swipe to confirm | the deliberate gesture, label says `Swipe to Buy` |
| Trade | 20 Processing | spinner + `Executing...` + `Market Order` |
| Trade | 21 Success | check, `Order Filled`, **`Purchased 2.805 shares of AAPL`** |
| Sell | 22 Shares picker | − 10 + then Continue |
| Alerts | 23 List, 24 Create slider, 25 Triggered banner | alert is a **banner**, not a page |
| Account | 26 Overview, 27 History | buying power / withdrawable; activity rows |
| Settings | 28 Menu, 29 Toggles | pushed to the phone in practice |
| Outside | 30 Modular complication, 31 Circular | the always-on glance |
| Failure | 32 No Connection | designed empty state, not a crash |

## 2. The mechanics worth stealing

1. **One job per screen.** Never more than 3–4 elements. Asset detail is split
   into *five* pages rather than one dense page.
2. **Label → value → delta.** Every number is introduced by a small dim label and
   followed by a comparison (`$24,592` / `+$342 (1.4%)`, `24.5 Shares` / `$4,365.90`).
3. **Numbers always carry units and a comparison.** Never a bare `3`.
4. **The irreversible step is a separate screen.** Buy → Review → confirm →
   processing → receipt. Four screens for one action, each under a second.
5. **The receipt states what happened in words, with quantity.**
   `Purchased 2.805 shares of AAPL` — not "Success".
6. **Modes are explicit.** Edit mode announces itself with `Done`; you never have
   to guess which mode you're in.
7. **Voice echoes before it acts.** Screen 8 shows the transcript while listening;
   screen 9 shows which result the transcript matched.
8. **Interruptions are banners.** A triggered alert overlays; it doesn't navigate
   you away from what you were doing.
9. **Failure is designed.** `No Connection / Check your iPhone or Wi-Fi.`
10. **The primary action is always in the same place.** Screen after screen, the
    filled button sits in the same slot. Muscle memory beats discoverability.

## 3. Mapping to G2 (glass green)

G2 rules that constrain the port: 576×288, one font, one colour (dim ↔ bright),
no fills, no icons without words, `>` marks the single default, `●○` marks position.

| WatchOS | G2 version | Status |
|---|---|---|
| 2 Portfolio glance | **Before** card: dim `TODAY`, big `4 waiting`, delta `2 need you · 1 due` | have it, sharpen |
| 3/4 Gainers / Losers | Waiting list ordered **most overdue first**, `▲ oldest` in words | have it |
| 5/6 Watchlist | not applicable (no tickers) | skip |
| 7 Edit mode + `Done` | breadcrumb `WAITING > ACTIONS` already announces mode | have it |
| 8 Dictation echo | **After** card should show the live transcript, not an example quote | **gap** |
| 9 Results highlight | `>` on the selected option, dim on the rest | have it |
| 10–14 Detail × 5 | **Detail split into 2 pages**: who/what/ask, then the draft text | **gap** (too dense) |
| 15 Buy / Sell menu | **Actions**: Draft / Snooze / Done / Not waiting | have it |
| 16 Keypad | replaced by voice — no typing on G2 | skip (better) |
| 17 Order type | optional **tone** picker: Direct / Warm / Brief | optional |
| 18 Review Buy | **NEW Review card**: To / Subject / first line / `> Hold 15s & send` | **gap** |
| 19 Swipe to confirm | press + **15s outbox hold**, visible countdown + Undo | have hold, **no countdown** |
| 20 Processing | **NEW** `Sending...` line while in flight | **gap** |
| 21 Order Filled | **NEW receipt**: `Sent · Ada · 10:42` / `Held 15s · Undo` | **gap** |
| 23–25 Alerts | due reminder sits at the top of Before | have it |
| 26/27 Account / History | `Today so far` close-out card | have it (`/api/day/closeout`) |
| 28/29 Settings | companion phone only | have it |
| 30/31 Complications | **Before is the complication** — one number, one action | have it |
| 32 No Connection | **NEW** `No connection · last snapshot 10:32` card | **gap** |

### Things that must change in translation
- **No colour for up/down.** `+` / `-` and words (`2 days older`), never red/green.
- **No sparkline.** Replace trend with a sentence: `3 due, up from 1 this morning`.
- **No icons, no fills.** Emphasis = bright vs dim, uppercase labels, and `>`.
- **No swipe-to-confirm.** Swipe already means *move* on G2. The reversible
  outbox hold replaces the gesture — and is strictly safer, because a mis-swipe
  on a watch is unrecoverable while a hold can be undone.
- **No splash screen.** G2's value is time-to-glance; a logo screen costs a second.

## 4. What we already do better

- **Reversible by design.** WatchOS asks you to confirm once, then it's gone.
  We hold for 15s with an undo path — the failure mode is recoverable.
- **AI filtering instead of a list.** The watch still makes you scroll a watchlist;
  our Catch up only shows what matters and hides the rest behind `N updates hidden`.
- **Voice instead of keypad.** No 3×3 grid, no ± buttons.
- **Cross-source.** The watch only knows markets; we merge mail + calendar + notes
  into one ranked stream.

## 5. Proposed "watchOS pass" (6 small changes)

Ordered by impact per line of code:

1. **Review card** before any send: who, subject, first line, `> Hold 15s & send`.
   *This is the single biggest gap — today press = queued, with no "what will go out" screen.*
2. **Live countdown on the receipt**: `Sending in 12s · Undo` ticking down, then
   `Sent · Ada · 10:42`. Makes the existing hold visible instead of silent.
3. **Transcript echo** on After: replace the hard-coded example quote with the
   actual `Heard: "..."` before the action runs.
4. **Split Detail into two pages**: (a) who / what / ask, (b) the draft text +
   actions. Fixes the densest card in the deck.
5. **`Sending...` in-flight line** so a slow send never looks like a dead app.
6. **Designed offline card**: `No connection` + `Showing 10:32 snapshot` +
   `> Retry`, instead of mock fallbacks that silently lie.

Optional, low value: tone picker (Direct / Warm / Brief) mirroring Order Type.
