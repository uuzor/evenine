# UX Orientation Plan v2 — absolute clarity on a 576x288 text display

## What the research says

1. **This is a deck of cards, not a wizard.** NN/g's smartwatch research finds deck-of-cards works best on tiny displays, with swipe for sequential access and essential content only. Wizard dots imply equal, linear, completable steps; our cards are dynamic (loops/mail counts change, Captured is a result, not a step). Source: https://www.nngroup.com/articles/smartwatch/
2. **Progress indicators are for waiting/process, not navigation.** Percent/segment progress belongs where there is real completion (handled 2/5, recording time), not app position. Source: https://www.nngroup.com/articles/progress-indicators/
3. **Breadcrumbs show hierarchy, not history — and must not wrap on mobile.** For depth (Actions, Detail), show one parent level: `Waiting > Actions`. Source: https://www.nngroup.com/articles/breadcrumbs/
4. **Visibility of system status:** every input needs immediate, readable feedback about current state and what happened. Source: https://www.nngroup.com/articles/visibility-system-status/
5. **Never encode by colour/brightness/shape alone** (WCAG use-of-colour principle; here: monochrome brightness). Every icon is paired with a number and a word. Source: https://www.w3.org/WAI/WCAG21/Understanding/use-of-color.html
6. **Even Realities patterns:** separate stacked containers, one event-capture target, `>` fake-button cursor, `●○` selection, `━/─` progress bars, dim secondary text via `textColor`. Sources: https://hub.evenrealities.com/docs/build/design-guidelines and /docs/build/display

## Improved model: 5 kinds of position, each with its own grammar

Do not restore the old dots as the only signal. Combine:

| Kind | Where | Grammar | Example |
|---|---|---|---|
| Deck position (main cards) | Dedicated dim header strip | `1/5 NOW ●○○○○` (number + name + dots) | `3/5 WAITING ○○●○○` |
| Depth (modal states) | Header strip, no new dot | Parent breadcrumb | `WAITING > ACTIONS`, `CATCH UP > DETAIL` |
| List position | First content line | Fraction + identity | `Person 2 of 3 · Ada` |
| Choice position | Selected line + pager | `>` + `Choice 1/4` only if not all choices visible | `> Draft reply` |
| True progress | Content, ER bar glyphs | `Done 2/5 ━━━──`, recording `0:12` | Catch up, After, Captured |

Main deck names in plain user language: **NOW, PREP, WAITING, CATCH UP, ASK**. (Before/After only make sense around a meeting; NOW/ASK always make sense. Captured is a result state, never a 6th dot.)

## Layout

Separate slim header container (dim, `textColor: 2`) above the bordered body card, pager below:

```
1/5 NOW ●○○○○            <- header strip, always same place
[ bordered body card ]   <- bright content, max 6 lines
Prev: Ask · Press: Prep me · Next: Prep   <- pager in words
```

- Header never competes with content (dimmer, consistent position).
- Pager always names previous and next destinations and the Press consequence. No icon-only navigation anywhere.
- Every modal gets an explicit `Back` choice (add to loop Actions, matching Detail).
- After any action, body shows a one-line receipt (`Done: Nudge ready`) and the header/pager stay stable.

## Test plan before/after build

1. Freeze: screenshot all current states; note where a first-time user cannot answer: Where am I? What is next? What will Press do? How do I get back?
2. Implement header strip + breadcrumb headers + Back choices + true-progress bars only.
3. Fresh simulator boot (no HMR), automated walk: deck forward/back, enter/exit each modal, list edges, Captured.
4. Two-second test: show each screenshot briefly; tester must name current card, next card, and Press result.
5. Acceptance: 8/8 states pass, no content below the fold, dots match numbers on every state, no orphan modal without a named Back path.

## Decision needed

Approve: (a) deck names NOW/PREP/WAITING/CATCH UP/ASK, (b) header strip on every state, (c) breadcrumb (not dots) for Actions/Detail/Captured.
