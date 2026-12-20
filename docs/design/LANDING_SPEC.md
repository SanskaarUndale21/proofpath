# HireUp landing and inner pages: design spec

Status: ready to build. Audience: the engineer who implements it. This file is the only brief; where it names a file, class or number, use exactly that.

Scope: `frontend/src/app/page.js`, `frontend/src/components/landing/*`, `frontend/src/components/CardDeck.jsx`, `frontend/src/components/viz/*`, `frontend/src/app/marker.css`, new assets under `frontend/public/landing/`, and a short polish pass on learner Home, recruiter Home, Proof and Feed.

Reviewed for this spec: the live site at 1440 x 900 and 400 x 860 (dark), the live inner pages as asha and rao, the reference site, and `ps.txt`, `docs/PITCH.md`, `docs/RESULTS.md`, `docs/PRODUCT.md`, `docs/ANTI_CHEAT.md`.

---

## 0. What is wrong today, and the fix in one paragraph

The current page is well made but reads as a list of features. It opens on the product (credential card) before the visitor knows the problem, it has no imagery of the real app, the learner and recruiter blocks are text on colour, the fairness section is two sentences, and there are long empty gaps (about 240 px above the hero text, 150 px above the marquee, 180 px between most sections). The semicircle of fields that gave the page its character was removed.

The fix: tell one story in order (problem, insight, product, proof, fairness, action), show the real app in device frames, let the visitor operate three things (verify a code, re-rank a shortlist, switch a language), bring back the field semicircle, add a sticky stack of journey cards, and cut the dead space.

### Brand rules (fixed, do not vary)

| Thing | Value |
|---|---|
| Default theme | dark. Light theme must still work: use tokens only, no hard coded colours except the ones listed in this table |
| Base | `--bg #0A0A0B`, surfaces `--s1 #111113`, `--s2 #18181B`, `--s3 #232327` |
| Accent | terracotta `--ac #D97757` dark, `#C15F3C` light (`--acd`). One accent only |
| Ember (bands only) | `#2A1410` to `#0A0A0B` gradients, as in `.bx-ember` |
| Green | `--ok #3DDC97`, only for verified, valid, proven |
| Amber, red | `--warn` only for "worth a look", `--bad` only for failed checks |
| Display | DM Serif Display (`var(--ed)`), italics in `#6E6E78` for the marked phrase |
| Body, mono | Geist (`var(--sans)`), Geist Mono (`var(--code)`) |
| Never | purple or indigo anywhere, emoji, cartoon figures, stock photos of people, gradient text, identical three column card grids, decorative 01/02/03 numerals |

### Global layout and rhythm

- Content width: `min(1320px, 100% - 48px)` desktop, `100% - 32px` phone. Full bleed only for: hero, marquee, orbit, results band.
- Section gap: change `.lp-sec { margin-top }` to `clamp(72px, 9vw, 128px)` (today up to 180). No section may leave more than 128 px of empty background between two pieces of content.
- Rhythm, top to bottom: full bleed fluid, terracotta strip, contained dark, contained sand panel, pinned stack, contained, contained with glow, full bleed pinned orbit, split, split flipped, ember full bleed, split, panel, row of four, band, list, closing. Never two sections in a row with the same layout.
- Section head pattern (keep): eyebrow `.lp-eb`, headline `.lp-h2` with one italic marked phrase via `MarkText`, intro `.lp-intro` max 56ch.
- Every new section root gets class `lp-sec` so `LandingFX` reveals it (it observes `.lp > .lp-sec`).

### Motion system (use these and nothing else)

| Token | Value | Use |
|---|---|---|
| `--e-out` | `cubic-bezier(.2,.8,.2,1)` | everything that enters |
| `--e-inout` | `cubic-bezier(.65,0,.35,1)` | things that move between two places (re-rank, toggles) |
| `--e-stamp` | `cubic-bezier(.3,1.6,.5,1)` | the seal stamp only |
| `--d1` | 180 ms | hover, press, focus |
| `--d2` | 320 ms | small reveals, chips, toggles |
| `--d3` | 600 ms | section reveals, row moves |
| `--d4` | 900 ms | counters, strokes being drawn |
| Stagger | 60 ms per item, max 8 items | lists, chips |

Add the tokens to `:root` in `marker.css`. Rules:

- Trigger: scroll into view, once (`useInView` or `LandingFX`). Loops are allowed only inside the micro demos, and only while the demo is on screen (pause with an IntersectionObserver that toggles `animation-play-state`).
- Animate `transform` and `opacity` only. No animated `filter: blur`, no animated `box-shadow`, no layout properties.
- No scroll hijacking, no smooth scroll library. Pinned parts use `position: sticky` with native scroll.
- Reduced motion (`prefers-reduced-motion: reduce`): everything is shown in its final state, no pinning, no loops, counters show the final number, toggles switch with no transition. Each section below lists its fallback.

### Copy rules

Short sentences. No hype words, no exclamation marks, no em dashes. Numbers only from `docs/RESULTS.md` or `docs/PITCH.md`. Anything simulated carries the tag "simulation". Fictional people carry the tag "fictional". All new strings go in `frontend/src/lib/i18n/public.js` under the `lp2.*` prefix in en, hi and kn (the same commit; do not ship English only). Hindi and Kannada headlines get `letter-spacing: 0` and `line-height: 1.3` (already handled by `html[lang]` rules; check the serif falls back to the Devanagari and Kannada faces, not Georgia).

---

## 1. Narrative: the page as a 60 second story

A judge scrolls fast. The first five screens must carry the whole argument; the rest is depth for the ones who stay.

| Seconds | Act | Section | The visitor must think |
|---|---|---|---|
| 0 to 6 | Promise | S1 Hero | "This turns skill into something signed and checkable." |
| 6 to 8 | Breadth | S2 Marquee | "Not only software." |
| 8 to 18 | Problem | S3 Seven places evidence is lost | "Yes, that is how good people get filtered out." |
| 18 to 24 | Insight | S4 Claims and evidence | "A resume is claims. They check every claim." |
| 24 to 40 | Product | S5 Journey stack, S6 Card deck | "I can see the whole product working, step by step." |
| 40 to 46 | Proof you can touch | S7 Live verify | "I typed a code and it verified. This is real." |
| 46 to 50 | Breadth, with delight | S8 Field semicircle, S9 Lab | "Ten fields, and you do the task." |
| 50 to 54 | The other side | S10 Recruiter before and after | "The keyword stuffer drops. I could defend this list." |
| 54 to 57 | Evidence | S11 Results band | "They measured it and they state the limits." |
| 57 to 60 | Fairness | S12 Language, S13 Integrity | "Fair in three languages, strict without punishing honest people." |
| after | People, action | S14 Personas, S15 Jobs, S16 FAQ, S17 Close | "I know who this is for. I will try it." |

Final section order in `page.js`:

```
S0  Nav (floating)                     extend Shell public nav
S1  Hero                               existing, tightened
S2  Fields marquee                     existing
S3  Seven places evidence is lost      NEW  LeakStrip.jsx
S4  Claims and evidence + flow         NEW  ClaimSplit.jsx + existing Flow
S5  Journey stack (sticky cards)       NEW  JourneyStack.jsx
S6  Behind the credential              existing CardDeck, kept
S7  Check it yourself (live verify)    NEW  VerifyLive.jsx
S8  One record across every field      RESTORED FieldOrbit.jsx, restyled
S9  Experiment lab                     existing TitrationDemo
S10 Recruiter before and after         NEW  ReRank.jsx (replaces recruiter bento box)
S11 Measured results                   existing Results, extended
S12 Same answer, same score            NEW  LangProof.jsx (replaces learner bento box)
S13 Strict and fair                    NEW  IntegrityLine.jsx (replaces small fairness box)
S14 Who it is for                      NEW  Personas.jsx
S15 Open jobs band                     existing
S16 Questions                          NEW  Faq.jsx
S17 Closing call + footer              existing, extended
```

Removed: the two box "bento" (`.lp-bento`), its copy moves into S10 and S12. The standalone interview section moves inside S5 card 3 (same `InterviewDemo`). That is 8 new sections plus the restored orbit.

---

## 2. Sections

Each section lists: purpose, wireframes, copy, assets, motion, interaction, data, component.

### S0. Nav

Purpose: orient, and give a judge one click to any act.

```
desktop (floating pill, 16px from top, max 1180px, centred, radius 999)
( HireUp      The problem  How it works  Results  Fairness      Verify a credential  Log in  [EN v] [sun] )

phone (full width bar, 56px)
( HireUp                                   Log in  [EN v] [sun] )
```

- Copy: "The problem" (#problem, S3), "How it works" (#journey, S5), "Results" (#results, S11), "Fairness" (#fair, S13), "Verify a credential", "Log in".
- Style: at scroll 0 transparent with no border; after 24 px of scroll, background `color-mix(in srgb, var(--bg) 78%, transparent)`, `backdrop-filter: blur(12px)`, 1 px `--line` border. Transition `--d2`.
- Active link: the section in view gets `color: var(--tx)` and a 4 px terracotta dot under it (one IntersectionObserver, `rootMargin: -45% 0px -50% 0px`).
- Anchor targets need `scroll-margin-top: 88px`.
- Reduced motion: no change needed (no movement).
- Component: the public nav in `components/Shell.jsx`; add a `landing` variant. Phone keeps the current bar and drops the anchor links.

### S1. Hero (existing, tightened)

Purpose: the promise in three lines and one object you want to touch.

```
desktop 1440                                        phone 400
+------------------------------------------------+  +----------------------+
| (fluid background, full bleed)                 |  | ( chip )             |
| ( chip: Credential register online )           |  | Skill, tested.       |
| Skill, tested.          +-------------------+  |  | Evidence, kept.      |
| Evidence, kept.         | credential card   |  |  | Proof, signed.       |
| Proof, signed.          | seal, 4 skill rows|  |  | ------               |
| ----------              | code, QR, signed  |  |  | sub (3 lines)        |
| sub (2 lines)           +-------------------+  |  | [ I'm hiring       ] |
| [I'm hiring] [I'm a learner]  Verify a code    |  | [ I'm a learner    ] |
| EN, हिन्दी, ಕನ್ನಡ  |  Basic phone  |  Free       |  | verify link          |
|                    v scroll                    |  | trust row (wraps)    |
+------------------------------------------------+  | credential card      |
                                                    +----------------------+
```

- Copy (headline unchanged):
  - Chip: "Credential register online"
  - H1: "Skill, tested." / "Evidence, kept." / "Proof, signed."
  - Sub (replace `land.sub`, shorter): "HireUp tests each skill on a short task, keeps the evidence and signs the result. An employer checks it in seconds with a 9 digit code."
  - Buttons: "I'm hiring", "I'm a learner", text link "Verify a credential".
  - New trust row (`lp2.hero.t1..t3`), mono 12 px, `--mut`, separated by 1 px vertical rules: "English, हिन्दी, ಕನ್ನಡ" / "Works on a basic phone" / "Free for learners".
  - Scroll cue (desktop only): a 1 px line 40 px tall with a terracotta dot travelling down it, label "See the problem" linking to #problem.
- Layout changes: hero `min-height: calc(100svh - 61px)`, content vertically centred (removes the 240 px gap above the chip). Headline clamp stays. Card column `max-width: 568px`.
- Assets: none new. `Fluid` background and `CredSample` stay.
- Motion (page load, runs once):
  1. 0 ms: chip fades in (`--d2`).
  2. 80 ms: three headline lines rise 24 px and fade in, 90 ms apart, `--d3` `--e-out`.
  3. 420 ms: the rule under the headline draws left to right (`scaleX` 0 to 1, origin left, `--d3`).
  4. 520 ms: sub, buttons, trust row fade up 12 px, 60 ms apart.
  5. 300 ms: credential card fades in and settles from `translateY(20px) rotate(1.5deg)`, `--d4`.
  6. 900 ms: the four skill rows in the card fill their level dots one row at a time (120 ms apart); the untested row stays hollow.
  7. 1500 ms: the seal stamps (existing `Stamp`, `--e-stamp`), and the "Verified" label turns green.
- Interaction: card tilt on fine pointers (existing `TiltCard`, max 5 deg). Clicking the 9 digit code on the card scrolls to S7 and fills it in.
- Reduced motion: all final states at once, no fluid animation (static gradient frame, already handled in `Fluid`).
- LCP element: the H1 text. It must not wait for the fluid canvas or the QR (see section 6).
- Data: the sample card is fictional and labelled so on the card ("Sample record of a fictional person").
- Component: `page.js` hero block, `CredSample.jsx` (add the row fill sequence), `landing.css`.

### S2. Fields marquee (existing)

Purpose: breadth in one glance.

- Keep `Marquee` as is. Change: margin above it to 0 (it sits flush under the hero), height 64 px desktop and 52 px phone, speed 40 s per loop, pause on hover and on focus within.
- Use all 10 fields from `ORBIT` in `fields.js`, not the 8 in `FIELDS` (adds Cybersecurity and Healthcare).
- Reduced motion: no scroll; the row is static and wraps to two lines.
- No copy change.

### S3. Seven places evidence is lost (NEW)

Purpose: make the visitor feel the problem before seeing more product. This is the emotional beat of the page.

```
desktop
-- THE PROBLEM
Real ability gets lost seven times            Asha built a small app for a local shop and scored 68%.
before the job.                               Kunal memorised the syllabus and scored 74%. Same degree,
                                              same certificate. The first screen saw only the marks.

[ Today | With HireUp ]   <- segmented toggle, right aligned

 Learns ====o=======o=======o=======o=======o=======o=======o====> Hired?
           Degree  Marks  Resume Screening One day  Portfolio Feedback
                                           test               gap
 (signal bar under the line: full terracotta at the left, thinner after every node in "Today")

+------------------------------------------------------------------------------+
| 3 of 7   Resume                                                              |
| Lost: Claims are free to write and free to copy.                             |
| With HireUp: Every claim becomes a check.                 (ok) sealed        |
+------------------------------------------------------------------------------+
 Illustration of the argument, not a measurement.

phone
-- THE PROBLEM
headline, intro
[ Today | With HireUp ]
(horizontal scroller, scroll-snap, one node card per 82% of the width)
| Degree           | | Marks            | ...
| Lost: ...        | | Lost: ...        |
| With HireUp: ... | | With HireUp: ... |
(signal bar above the cards, thinning with scroll position)
```

- Copy:
  - Eyebrow: "The problem"
  - H2: "Real ability gets lost {seven times} before the job." (mark: "seven times")
  - Intro: "Asha built a small app for a local shop and scored 68%. Kunal memorised the syllabus and scored 74%. Same degree, same certificate. The first screen saw only the marks."
  - Toggle: "Today" / "With HireUp"
  - Line ends: "Learns" and "Hired?" (with HireUp on: "Hired on proof")
  - Nodes (name / lost / with HireUp):

| # | Name | Lost | With HireUp |
|---|---|---|---|
| 1 | Degree | It says where you studied, not what you can do. | College name is never used to rank. |
| 2 | Marks | 68% and 74% look like a ranking. They are not. | Levels come from tasks, and each one shows why. |
| 3 | Resume | Claims are free to write and free to copy. | Every claim becomes a check. |
| 4 | Screening | About six seconds: college, grade, keywords. | The shortlist is ranked by proof, blind by default. |
| 5 | One day test | One bad day, one language, one chance. | Adaptive tasks in English, Hindi or Kannada. |
| 6 | Portfolio | Nobody opens the repository. | 13 checks on each GitHub project, then you defend it. |
| 7 | Feedback gap | Rejected, with no reason. | A reason, and a week by week plan. |

  - Footnote: "Illustration of the argument, not a measurement." and "Asha and Kunal are fictional."
- Visual: inline SVG, built in the component (not an image file).
  - Main line: 2 px `--line2`. Nodes: 14 px circles, 1.5 px stroke. In "Today" each node is `--bad` at 70% with a short 45 degree "leak" tick dropping 18 px below it and three 2 px dots falling from the tick (the lost signal). In "With HireUp" each node is `--ok` with a check inside and no tick.
  - Signal bar: one rounded bar under the line, 10 px tall at the left. In "Today" its height steps down after each node (10, 9, 7, 6, 4, 3, 2, 1 px) and its colour fades from `--ac` to `--faint`. In "With HireUp" it is 10 px terracotta the whole way and ends in a small green seal (`Seal` size 28).
  - Detail card: `--s1`, 1 px `--line`, radius 12, left border 2 px (`--bad` in Today, `--ok` with HireUp).
- Motion:
  - Trigger: section 30% in view.
  - 0 ms line draws left to right (`stroke-dashoffset`, `--d4`). Nodes pop in as the line reaches them (scale .6 to 1, `--d2`, 110 ms apart). The signal bar reveals with a left to right clip, thinning as it goes. Leak dots fall 14 px and fade, looping every 2.4 s while in view (CSS only).
  - Auto select: after the draw, the detail card steps through nodes 1 to 7, 2.2 s each, once, then stops on 4 (Screening). Any pointer or key input cancels the auto run.
  - Toggle to "With HireUp": nodes turn green one by one left to right (70 ms apart, `--d2`), ticks retract, the bar grows back to 10 px behind the sweep (`--d3`), the end seal stamps (`--e-stamp`). The label "Hired?" cross fades to "Hired on proof".
- Interaction: nodes are buttons in a `role="tablist"`; arrow keys move, Enter selects; hover selects on fine pointers. The toggle is a two option radio group. On phones the selected node follows the snapped card.
- Reduced motion: line, nodes and bar drawn at once, no falling dots, no auto run; node 4 selected; toggle switches instantly.
- Data: `docs/PITCH.md` slide 2 (seven places, 68 and 74, six seconds), slide 8 (13 checks).
- Component: new `components/landing/LeakStrip.jsx` + `leak.css`. Section id `problem`.

### S4. Claims and evidence, then the flow (NEW split + existing Flow)

Purpose: the one idea the whole product follows. Bridge from problem to product.

```
desktop (inside the existing warm "sand" panel of .bx-flow)
-- THE INSIGHT
A resume is claims. Hiring needs evidence.

+----------------------------+        +------------------------------------------+
| RESUME            claimed  |  --->  | EVIDENCE                         checked |
| "I know Python"     [claim]|        | Python, level 3 of 4                 (ok)|
|                            |        | 2 tasks, 1 interview                     |
| "Built a shop app"  [claim]|        | Repo owned by the candidate          (ok)|
|                            |        | 214 commits over 38 days, live demo opens|
| "Certificate in SQL"[claim]|        | Certificate matches the issuer       (ok)|
| "Team player"       [claim]|        | Not tested. Stays a claim.           ( ) |
+----------------------------+        +------------------------------------------+

 ( Claim ) ~~~> ( Evidence ) ~~~> ( Credential ) ~~~> ( Job )      <- existing Flow row
                      ^------------- not selected: the reason, and what to learn ----'

phone: resume card, a down arrow, evidence card, then the flow row as a vertical list of 4.
```

- Copy:
  - Eyebrow: "The insight"
  - H2: "A resume is {claims.} Hiring needs evidence." (mark: "claims.")
  - Resume card title "Resume", tag "claimed, not proven". Evidence card title "Evidence", tag "checked".
  - Rows: as in the wireframe. Tags: "claim". Last row right side: "Not tested. Stays a claim."
  - Flow row: keep `vz.l.claim/evidence/credential/job` strings. New loop label: "Not selected: the reason, and what to learn next."
  - Remove the old flow headline "From a claim to a job, every step checked" (S4's H2 replaces it; the flow row sits under the split with no second headline).
- Assets: `frontend/public/landing/art/resume-dissolve.svg` is used as the section's phone illustration and in the Open Graph image (see section 3). On desktop the two cards are live HTML.
- Motion (30% in view):
  1. Resume card rises in (`--d3`). Its four lines type in as grey bars then text, 90 ms apart.
  2. 500 ms: a 1 px terracotta scan line sweeps down the resume (`--d4`). As it passes a row, that row's "claim" tag pulses once and a small dot travels along the arrow to the matching evidence row (`--d3`, `--e-inout`).
  3. The evidence row fades in when its dot lands; its green check draws (`stroke-dashoffset`, `--d2`). The fourth row lands with a hollow circle, no green.
  4. 1900 ms: the flow row's connectors draw (existing), then the new loop arrow from Job back to Evidence draws as a dashed `--mut` path (`--d4`).
- Interaction: hovering or focusing a resume row highlights its evidence row (and the reverse) with `--hover2` and a terracotta left rule.
- Reduced motion: both cards complete, no scan line, loop arrow visible.
- Data: `land.hs.v1..v4` strings already hold the evidence lines; `docs/PITCH.md` slide 4 and 5.
- Component: new `components/landing/ClaimSplit.jsx`; extend `Flow` in `Bold.jsx` with a `bare` prop (no head) and the loop arrow. Section id `insight`.

### S5. Journey stack: sticky stacking cards (NEW, owner must have)

Purpose: show the whole product as one journey, one step per card, each with the real app or a working micro demo. This is the "how it works" act.

Reference behaviour (measured on the reference site): three full screen panels, each `position: sticky; top: 0` with an opaque background inside one tall container, so each next panel slides up over the previous one and the whole stack releases together when the container ends. Our version uses contained cards rather than full screen panels, adds a visible stack edge, and scales and dims the covered card.

```
desktop (viewport 1440 x 900)                              stack state when card 3 is active
-- HOW IT WORKS                                             _______________________________
One journey, five steps.                                   /_ Learn ______________________\   top 96  (scale .94, dimmed)
From a claim to a job. Each step leaves evidence.         /__ Prove ______________________\\  top 114 (scale .94, dimmed)
                                                         +--------------------------------+   top 132 (active)
+--------------------------------------------------+     | Step 3 of 5   o o (o) o o      |
| Step 1 of 5  (o) o o o o                         |     | Interview                      |
|                                                  |     | ...                            |
| Learn                    +---------------------+ |     +--------------------------------+
| Start from where         |  device frame or    | |              ^ card 4 rises from below
| you are.                 |  micro demo         | |
| body (max 44ch)          |                     | |
| (chip) (chip) (chip)     +---------------------+ |
| link ->                                          |
+--------------------------------------------------+

phone (400 x 860): one column. Text on top, media under it filling the rest of the card.
+----------------------+
| Step 1 of 5 (o)oooo  |
| Learn                |
| Start from where...  |
| body (3 lines max)   |
| +------------------+ |
| | media            | |
| +------------------+ |
+----------------------+
```

#### Geometry (exact)

| Property | Desktop (>= 900 px) | Phone (< 900 px) |
|---|---|---|
| Card width | `min(1120px, 100% - 48px)`, centred | `100% - 24px` |
| Card height `--st-h` | `clamp(520px, calc(100svh - 190px), 660px)` | `clamp(480px, calc(100svh - 132px), 620px)` |
| Sticky top of card i (i = 0..4) | `calc(96px + i * 18px)` | `calc(68px + i * 10px)` |
| Gap after each card (`margin-bottom`) | 24 px | 16 px |
| Padding under the last card (list `padding-bottom`) | `14svh` (the finished stack holds briefly, then all five release together) | `8svh` |
| Inner grid | `grid-template-columns: 5fr 7fr; gap: 48px; padding: 44px 48px` | one column, `padding: 20px`, media `min-height: 220px; flex: 1` |
| Radius | 20 px | 16 px |
| Surface | opaque `var(--s1)` (must be opaque, cards overlap), 1 px `var(--line2)` border, and a 1 px top hairline `linear-gradient(90deg, transparent, var(--ac), transparent)` at 60% opacity | same |
| Scroll per card | about `--st-h + 24px` (roughly 0.75 of a screen) | about 0.7 of a screen |
| Total section scroll | about 3.9 screens | about 3.6 screens |

Markup:

```
<section class="lp-sec st" id="journey">
  <header class="lp-head">…</header>
  <ol class="st-list">                      /* position: relative; timeline-scope: --st-1, --st-2, --st-3, --st-4 */
    <li class="st-card" style="--i:0">…</li>
    <li class="st-card" style="--i:1">…</li>
    …
  </ol>
</section>
```

`.st-card { position: sticky; top: calc(var(--st-top) + var(--i) * var(--st-step)); height: var(--st-h); margin-bottom: var(--st-gap); transform-origin: 50% 0; will-change: transform; }`

#### Covered card curve

One number per card, `--p`, from 0 (uncovered) to 1 (fully covered by the next card). For card i, with `top(i+1)` = the next card's `getBoundingClientRect().top`:

```
S = stickTop(i) + st-h + st-gap        /* where the next card sits at the moment card i sticks */
E = stickTop(i + 1)                    /* where the next card sticks */
p = clamp((S - top(i+1)) / (S - E), 0, 1)
```

Applied to card i (the last card never gets a `--p`):

| Property | Formula | At p = 1 |
|---|---|---|
| scale | `1 - 0.06 * p` desktop, `1 - 0.04 * p` phone | 0.94 / 0.96 |
| translateY | `-8px * p` | -8 px |
| dim overlay (`.st-card::after`, `background: var(--bg)`, `pointer-events: none`, radius inherit) | `opacity: 0.55 * p * p` (eased so dimming lags the scale) | 0.55 |
| card content opacity | unchanged (never fade the card itself, the card under it would show through) | 1 |
| top hairline | `opacity: 0.6 * (1 - p)` | 0 |

Because the transform origin is the top centre and every card sticks 18 px lower than the one before, each covered card leaves an 18 px strip visible above the active card: the stack edge. Show the step name in that strip: each card has a 14 px tall top bar with the step name in mono 11 px, `--mut`.

#### Implementation (light, no library)

1. Register the property: `@property --p { syntax: '<number>'; inherits: true; initial-value: 0; }`. All formulas above are plain CSS `calc()` on `--p`.
2. Baseline path (ship this first, it is always correct): one passive `scroll` listener plus `resize`, throttled with `requestAnimationFrame`, active only while the section is on screen (IntersectionObserver on `.st-list` with `rootMargin: 20% 0px`). On each frame read the five card tops once, compute `p` for cards 0 to 3, and write `style.setProperty('--p', p.toFixed(3))` only when the value changed. Reads first, then writes. About 40 lines.
3. Progressive path: inside `@supports (animation-timeline: view())`, give card i+1 a 1 px sentinel `<i class="st-mark">` placed just before it (normal flow, `height: 1px; margin-bottom: -1px`) with `view-timeline-name: --st-(i+1); view-timeline-inset: E calc(100svh - S)`, and give card i `animation: stP linear both; animation-timeline: --st-(i+1); animation-range: cover 0% cover 100%;` with `@keyframes stP { to { --p: 1 } }`. When this path is active, the JS listener in step 2 must not attach (feature test with `CSS.supports('animation-timeline: view()')`). If the two paths disagree visually in testing, keep only step 2.
4. Active card: an IntersectionObserver with `threshold: 0.6` adds `.on` to the card that is uncovered and in view. `.on` starts that card's micro demo; losing `.on` pauses it. The step dots in each card header reflect the card's own index (static), not scroll.
5. Do not use `motion`'s `useScroll` here: it would re-render React on every frame.

#### Phone behaviour

Same stacking, smaller numbers (table above). Media autoplay only on the `.on` card. If `innerHeight < 620` (landscape phones, small devices) or reduced motion is on: no sticky, cards are a normal vertical list with 20 px gaps, `--p` stays 0, each demo shows its final frame and plays once on tap.

#### Cards (copy, media)

| # | Step name | Headline | Body | Chips | Link | Media |
|---|---|---|---|---|---|---|
| 1 | Learn | Start from where you are. | Upload a resume or pick a job. HireUp maps the gap and builds a week by week path from free resources, sized to your hours, your language and your data plan. | Gap map / Free resources / Notes for 76 skills | See a sample path -> `/how` | Phone frame with `shots/path-390.avif`; over it the micro demo M5 (gap bars) |
| 2 | Prove | A short task, not a quiz. | The test adapts to you and stops when your level is stable. Numbers change on every attempt, so answers cannot be shared. | 13.9 questions, not 30 (simulation) / Text or voice / Every level says why | Prove a skill -> learner login | Micro demo M4 (adaptive ladder) |
| 3 | Interview | An interviewer that listens. | Anna reads your resume and asks about the work you claim. Each follow-up comes from what you just said. | Voice or typing / Asks about your own work / English, Hindi, Kannada | Practice an interview -> learner login | Existing `InterviewDemo` inside the `.lp-win` window chrome |
| 4 | Credential | Signed, with a 9 digit code. | Proven levels go into an Ed25519 signed credential with a QR. Change one byte and the signature fails. | Checked in the browser / Hash chained history / PDF and QR | Verify one now -> #verify | Micro demo M3 (skill bar fills, seal stamps) beside `shots/proof-390.avif` in a phone frame |
| 5 | Job | Ranked on proof. | Recruiters see proven levels first, with the evidence behind each one. If you are not selected, you get the reason and what to learn next. | Blind by default / Reason with every rejection | See open jobs -> `/feed` | Laptop frame with `shots/recruiter-job-1440.avif` |

Section head copy: eyebrow "How it works", H2 "One journey, {five steps.}", intro "From a claim to a job. Each step leaves evidence." Card header: "Step {n} of 5" in mono plus five dots (current one terracotta, earlier ones `--tx`, later ones `--line2`). The numbering here is a real sequence, so it stays; do not add large decorative numerals.

- Entry motion for each card's content (when it gets `.on`, once): step label, headline words (existing `Words`), body, chips (60 ms apart), then media scales from .97 with fade (`--d3`).
- Data: `docs/RESULTS.md` section b (13.9 vs 30, simulation), `docs/PRODUCT.md` (76 skills, Ed25519, hash chain).
- Component: new `components/landing/JourneyStack.jsx` + `stack.css`. Reuses `InterviewDemo`, `Words`, device frames from section 3.

### S6. Behind the credential: card deck (existing, kept)

Purpose: after the journey, show what one record holds. Keeps the hover spread the owner likes.

- Keep `CardDeck` and its copy: eyebrow "Behind the credential", H2 "Five cards, {one record.}", the two buttons and the hint.
- Changes only: reduce the gap between the intro and the deck to 40 px; cap deck height at 520 px on desktop; on phones the spread becomes a horizontal fan with scroll-snap (if not already), one card per 78% of the width.
- Add a one line link under the hint: "Now check a real one" pointing to #verify.
- Reduced motion: deck starts spread, no hover animation.

### S7. Check it yourself: live verify (NEW)

Purpose: the single most convincing moment. The visitor verifies a real signed credential on the page, then breaks it.

```
desktop
-- PROOF YOU CAN TOUCH
Do not take our word. Check it.            +-------------------------------------------+
Type a 9 digit code. The signature is      | [ 2 0 2 ] [ 6 3 1 ] [ 0 3 1 ]  ( Verify ) |
checked in your browser, not on our word.  +-------------------------------------------+
                                           | (ok) Found in the register                |
( Try the demo code )                      | (ok) Signature valid, Ed25519             |
( Change one level )                       | (ok) Not revoked                          |
                                           | (ok) History chain intact                 |
No login. No college name on the record.   +-------------------------------------------+
                                           | Asha            Verified (seal)           |
                                           | Python  ##--  L2    SQL  ##--  L2   ...   |
                                           | Signed 19 Dec 2026        Open full record|
                                           +-------------------------------------------+

phone: text, then the panel full width. Code input is one field with inputmode="numeric", grouped 3 3 3.
```

- Copy:
  - Eyebrow: "Proof you can touch"
  - H2: "Do not take our word. {Check it.}"
  - Intro: "Type a 9 digit code. The signature is checked in your browser."
  - Buttons: "Verify", "Try the demo code", "Change one level", "Reset".
  - Check lines (pass): "Found in the register", "Signature valid, Ed25519", "Not revoked", "History chain intact".
  - Check lines (after tamper): "Signature does not match. This record was changed." in `--bad`; the others grey out.
  - Not found: "No credential with this code."
  - Offline: "Could not reach the register. Showing a saved sample." (tag "sample")
  - Footnote: "No login. No college name or marks on the record." and "Open full record" linking to `/verify?code={code}`.
- Behaviour:
  - Prefilled with the demo code `202 631 031`. Nothing is fetched until the section is 40% in view; then it runs once by itself.
  - Sequence: each check line appears with a spinner dot for 250 ms then its result (so the four lines take about 1.2 s even on a fast network). On all pass: the mini credential slides up (`--d3`), the seal stamps (`--e-stamp`), the panel border turns `--ok` at 40% for 1.2 s then back to `--line2`.
  - "Change one level": bumps one skill level in the local copy by 1 (the number flips with a 3D `rotateX` of `--d2`), re-runs only the signature check, which fails: the seal lifts off and fades (reverse stamp), the panel does one 6 px horizontal shake (`--d2`), the border turns `--bad` at 50%. "Reset" restores the record.
  - Input: digits only, auto groups 3 3 3, paste accepts spaces, Enter submits, `aria-live="polite"` on the result list.
- Data: real calls, same as `app/verify/page.js`: `api.byCode(code)`, `api.issuer()`, `api.verify(credential)`, and the in-browser Ed25519 check used there (move that check into a shared helper, for example `lib/verifyCredential.js`, and import it in both places; do not duplicate it). Fallback file `frontend/public/landing/sample-credential.json` (export the credential for code 202631031 once and commit it; it holds no real personal data).
- Reduced motion: results appear at once, no shake, no flip, seal shown or hidden without animation.
- Component: new `components/landing/VerifyLive.jsx`, loaded with `next/dynamic` (`ssr: false`) when the section nears the viewport. Section id `verify`.

### S8. One record across every field: the semicircle returns (RESTORED, owner must have)

Purpose: breadth with delight. Ten fields sit on an arc over a dome; the field at the top of the arc lights up with its roles, skills and one real task.

Source: `components/landing/FieldOrbit.jsx` with `ORBIT` in `fields.js` and the `.orbit` / `.ob-*` rules in `motion.css`. It was removed from `page.js` in commit `c80de62`. Restore the import and render `<FieldOrbit user={user} />`. Do not restore `Hero3D.jsx` (three.js is too heavy for this page; it stays out).

```
desktop (pinned stage, 100svh - 64px tall)
-- EVERY FIELD
One record across every field.                                   3 / 10   Cybersecurity   ( < ) ( > )

                         .  [card]  .
                 [card]                 [card]
          [card]         (lit, upright)         [card]
     [card]         ________________________          [card]
               .-''                          ''-.
            .'      Cybersecurity     NEW        '.          <- dome: a semicircle rising from the bottom
           /   One real task: Triage a phishing inbox  \
          |   (Network security) (Phishing analysis)    |
          |   (Log analysis) (Incident response)        |
          |   Roles: SOC Analyst L1, IT Security Support|
          |              [ Prove this ]                 |
     PROVE ANY SKILL . ON ANY PHONE . IN YOUR LANGUAGE (text on the dome rim)

phone (not pinned, one screen tall)
headline
     [card] [CARD] [card]      <- same arc, bigger radius, driven by a horizontal swipe
        .-'''''''''-.
       /  field name  \
      |  task, 4 chips |
      |  [ Prove this ]|
   ( < )   3 / 10   ( > )
```

- Copy:
  - Eyebrow: "Every field"
  - H2: "One record across {every field.}"
  - Dome panel labels: "One real task", "Skills checked", "Roles you can prove for", button "Prove this" (existing `land.ob.*` keys; reuse, do not rewrite).
  - Rim text: existing `land.ob.ring`.
  - Hints: desktop "Scroll to turn. Click a field to open it." phone "Swipe to turn. Tap a field to open it."
- Restyle to the current look (replace the old ink and paper styling):
  - Stage background: `var(--bg)` with a soft ember radial behind the dome: `radial-gradient(60% 50% at 50% 100%, rgba(217,119,87,.16), transparent 70%)`.
  - Dome `.ob-dome`: `background: radial-gradient(circle at 50% 0%, #2A1410 0%, #15100E 38%, var(--s1) 70%)`, 1 px rim `rgba(217,119,87,.35)`, plus an inner ring 14 px inside at `var(--line)`. Light theme: `--s2` fill with the same terracotta rim.
  - Rim text `.ob-ring text`: DM Serif Display italic, 28 px desktop and 20 px phone, fill `var(--ac)` at 55% opacity, letter spacing .08em.
  - Cards `.ob-card`: 200 x 274 desktop, 150 x 206 phone, `var(--s1)`, 1 px `var(--line2)`, radius 14. Content: field icon (lucide, 22 px) in a 44 px circle, short code in mono (CODE, LEDGER, SOC…), field name in DM Serif 20 px, the task in 13 px `--mut`. Idle cards: 70% opacity, icon circle `--s3`.
  - Lit card `.ob-card.mid`: 100% opacity, border `var(--ac)`, icon circle filled terracotta with `--onac` icon, a 1 px terracotta line from the card's bottom centre down to the dome rim (drawn with `scaleY`, `--d2`), and a static soft glow `0 0 0 1px rgba(217,119,87,.35), 0 18px 60px -20px rgba(217,119,87,.45)`.
  - "New" tag on Cybersecurity and Healthcare: mono 10 px, terracotta outline pill.
  - Dome panel (new, replaces reading the detail only after a click): the dome centre always shows the lit field's name (DM Serif 34 px), task, and skill chips. On change: old content fades out 120 ms, new content rises 10 px and fades in (`--d2`), chips stagger 40 ms each. Chips: mono 12 px, `--s2`, 1 px `--line`.
- Scroll mechanics (keep the existing approach, no hijack): the section is tall and the stage is `position: sticky; top: 64px`. Change the section height from `calc(100svh + var(--n) * 30svh)` to `calc(100svh + var(--n) * 22svh)` (about 3.2 screens for 10 fields, was 4). The float index maps to scroll progress as today; cards are placed by the existing `place()` (transform only). Add snap assist: when scrolling stops for 140 ms, ease the float index to the nearest integer over `--d2` by animating the placement only (do not call `window.scrollTo`).
- Phone (< 700 px): do not pin. Section height is auto, stage `height: min(640px, 100svh - 64px)`. Add a transparent horizontal scroller over the arc (`overflow-x: auto; scroll-snap-type: x mandatory`, one snap child per field, each 60% of the width). Its `scrollLeft` drives the float index (`f = scrollLeft / childWidth`) inside one rAF. This gives native momentum and snap, and vertical page scroll is never trapped (`touch-action: pan-x pan-y`). Arrows move by one field with `scrollTo({ behavior: 'smooth' })`. Radius `max(W * 1.05, 420)` and step 26 degrees as in the current code.
- Performance: only cards with `|d| <= 3.4` are visible (existing); set `visibility: hidden` on the rest. `will-change: transform` on cards only while the stage is on screen. Listener attached only while the section intersects.
- Interaction: click or Enter on a card opens the existing detail view (kept); Escape closes. Arrow buttons and left and right keys turn the arc. The counter "3 / 10" and field name update with the lit card. All 10 fields are also present as a visually hidden list for screen readers.
- Reduced motion: existing `.orbit.still` mode: one screen tall, not pinned, arrows turn it with a cross fade, no snap easing.
- Data: `ORBIT` in `fields.js` (titles and skills come from `backend/content`).
- Component: `FieldOrbit.jsx` (restyle, dome panel, phone scroller), `motion.css` (`.orbit`, `.ob-*`). Load with `next/dynamic`, `ssr: false`, with a static placeholder of the same height (the dome and the headline) so there is no layout shift. Section id `fields`.

### S9. Experiment lab (existing)

Purpose: right after the fields, prove "you do the task" with something the visitor can drag.

- Keep the section and `TitrationDemo`. Layout: text right, window left (the `flip` variant), so it alternates with S10.
- Copy unchanged: eyebrow "Experiment lab", H2 "Do the experiment, {not the quiz.}", body, three chips, "Open the full canvas".
- Add: on first view the slider moves by itself from 10.0 to 24.8 mL over 2.2 s (`--e-inout`), the flask tint follows, then a hint "Now you. Find the end point." appears under the slider. Any input cancels the auto move.
- When the visitor lands inside 24.6 to 25.4 mL: the message turns green and a small seal stamps next to it with the line "Logged as evidence: end point at {v} mL". This is the page's one "you just proved something" moment.
- Reduced motion: no auto move; hint visible from the start.
- Component: `Sections.jsx` `TitrationDemo`.

### S10. Recruiter before and after (NEW, replaces the recruiter box)

Purpose: speak to the employer. One job, the same five resumes, two orders.

```
desktop
-- FOR RECRUITERS
300 resumes, 3 posts.                 +----------------------------------------------------+
A list you can defend.                |  [ By keywords | By proof ]            5 of 47 shown |
                                      |----------------------------------------------------|
Blind by default: no names,           | 1  K-7QD2M   keywords 14%  ########            ...  |
no colleges, no marks. Every          | 2  A-3XN8P   keywords  7%  ####                     |
level opens to its evidence.          | 3  M-9TR4C   keywords  7%  ####                     |
                                      | 4  P-2HV6K   keywords  7%  ####                     |
(ok) Ranked by tested skill           | 5  N-5LW1J   keywords  7%  ####                     |
(ok) Reveal is asked for and logged   +----------------------------------------------------+
(ok) A reason goes to everyone        By keywords, the keyword stuffed resume is first.
     you do not select                By proof it is fourth of 5, and 18th of all 47 applicants.

[ I'm hiring -> ]                     (below, overlapping the panel's bottom right by 40px:
                                       laptop frame with shots/recruiter-job-1440.avif)

phone: text, toggle, the five rows (score bar under the code), caption, then the laptop shot full width.
```

- Copy:
  - Eyebrow: "For recruiters"
  - H2: "300 resumes, 3 posts. {A list you can defend.}"
  - Body: "Blind by default: no names, no colleges, no marks. Every level opens to the evidence behind it."
  - Ticks: "Ranked by tested skill" / "A name is revealed only when you ask, and the reveal is logged" / "Everyone you do not select gets a reason"
  - Toggle: "By keywords" / "By proof". Header right: "5 demo resumes of 47 applicants".
  - Row labels: "keywords {n}%", "proof {n}", outcome tags "Shortlist", "Review", "Not yet", and after the switch two small tags "keyword stuffed" and "borrowed projects".
  - Caption: "By keywords, the keyword stuffed resume is first. By proof it is fourth of 5, and 18th of all 47 applicants."
  - Footnote: "Five demo resumes on one job. A demo, not a benchmark." with the existing "Full results and method" link.
  - Button: "I'm hiring".
- Data (exact, from `docs/RESULTS.md` section a). Codes are display only:

| Code | Resume type | Keywords | Keyword rank | Proof | Proof rank | Outcome |
|---|---|---:|---:|---:|---:|---|
| K-7QD2M | keyword stuffed | 14% | 1 | 29 | 4 | Not yet |
| A-3XN8P | genuine | 7% | 2 | 57 | 3 | Review |
| M-9TR4C | genuine | 7% | 3 | 70 | 1 | Shortlist |
| P-2HV6K | genuine | 7% | 4 | 68 | 2 | Shortlist |
| N-5LW1J | borrowed projects | 7% | 5 | 8 | 5 | Not yet |

- Motion (this is micro demo M1):
  - On view: rows appear in keyword order (stagger 60 ms). After 1.4 s the toggle moves to "By proof" by itself, once.
  - Re-rank: FLIP. Each row moves to its new slot with `translateY`, `--d3`, `--e-inout`, staggered 50 ms by new rank; rows passing each other get `z-index` by direction. The bar in each row morphs from keyword width to proof width (scaleX), its colour from `--mut` to `--ac`, and the number counts to the proof score (`CountUp`). The top two rows get a green "Shortlist" tag (fade in after the move). The stuffed row's bar shrinks, and the "keyword stuffed" tag fades in in `--warn`.
  - The laptop shot rises 24 px with fade when the panel is 60% in view.
- Interaction: the toggle is a radio group; the visitor can switch back and forth. Each row is focusable; Enter or click expands one line of reasons (for the stuffed row: "A repository that does not exist. Two forks with none of the candidate's commits.", for the borrowed row: "Three projects owned by someone else.", for genuine rows: "2 or more projects verified.").
- Reduced motion: rows shown in proof order with tags, toggle switches with no movement.
- Component: new `components/landing/ReRank.jsx` + `rerank.css` (the old `HireScroll.jsx` has a similar list; lift its row markup, do not restore its pinned horizontal scroll). Section id `recruiters`.

### S11. Measured results (existing, extended)

Purpose: numbers, with the method and the limits in plain sight. Judges score honesty.

```
desktop (full bleed ember band)
-- MEASURED, NOT PROMISED
Numbers from our own code, run offline.

  2/2            54%                 0.4%                3/3
  bad resumes    fewer questions     of honest sessions  genuine resumes
  caught         to reach a level    flagged             verified
                 (simulation)        (simulation)

+ One keyword stuffed resume, two rankings (existing rank race) ----------------+
+-------------------------------------------------------------------------------+

  7 of 8        answer sets score the same in English, Hindi and Kannada
  100%          of tab switching and pasting sessions flagged (simulation)
  100% / 94%    precision and recall reading skills from 18 resumes

Five resumes is a demo, not a benchmark. Every number has its limits written next to it.  Full results and method ->

phone: stats 2 x 2, the race, then the three lines stacked.
```

- Keep the four counters and the race. Changes:
  - Fourth label: "genuine resumes verified" (RESULTS says 3 of 3 genuine resumes, not projects).
  - Add a mono 10 px outlined tag "simulation" under the 54% and 0.4% stats.
  - Add the three line "more numbers" list under the race: number in DM Serif 34 px terracotta-light (`--onmk`), text in 15 px.
  - Add the caveat line and keep the method link.
  - Reduce top and bottom padding to `clamp(64px, 8vw, 112px)`.
- Motion: existing counters and race. New list: each line fades up, 80 ms apart, numbers count up (`--d4`). The "simulation" tags fade in last.
- Reduced motion: final numbers, race markers in place.
- Data: `docs/RESULTS.md` headline table. If the report is regenerated, update the constants in `Bold.jsx` (they are in one array; keep it that way).
- Component: `Results` in `Bold.jsx`, `bold.css`. Section id `results`.

### S12. Same answer, same score: language and phone (NEW, replaces the learner box)

Purpose: speak to the learner. Thinking in Kannada must not cost a level. Also carries the "basic phone" claim with a real phone screenshot.

```
desktop
-- FOR LEARNERS
Same answer, same score,                     +--------- phone frame (390 wide) ---------+
in three languages.                          | [ EN ] [ हिन्दी ] [ ಕನ್ನಡ ]                 |
                                             | Question                                 |
Answer in the language you think in.         |  (prompt text in the chosen language)    |
The scorer never sees your name, your        | Your answer                              |
college or your marks.                       |  (sample answer in the chosen language)  |
                                             | --------------------------------------   |
 7 of 8   answer sets got the identical      |  Level 3 of 4   (ok) same in all three   |
          score in all three languages       |  Why: own example, a fix, a result       |
 5 of 5   fairness probe sets: same score    +------------------------------------------+
          under different names and colleges
                                              (behind it, offset right and down, a second
 Built for a ₹7,000 phone. Under 100 KB to    phone frame: shots/challenge-kn-390.avif)
 start. Works on patchy data.

 [ I'm a learner -> ]

phone: text, the two stat lines, then one phone frame at full width (the second frame is hidden).
```

- Copy:
  - Eyebrow: "For learners"
  - H2: "Same answer, {same score,} in three languages."
  - Body: "Answer in the language you think in. The scorer never sees your name, your college or your marks."
  - Stats: "7 of 8" / "answer sets got the identical score in all three languages" and "5 of 5" / "fairness probe sets scored the same under different names, genders and colleges".
  - Line: "Built for a ₹7,000 phone. Under 100 KB to start. Works on patchy data."
  - Demo labels: "Question", "Sample answer", "Level 3 of 4", "Same level in all three", "Why this level".
  - Footnote: "Hindi and Kannada versions were written by the team and are not yet reviewed by native speakers. One set of 8 differs by one level."
  - Button: "I'm a learner".
- Demo content (micro demo M6): use the set labelled `("P1", "good", …)` in `PARALLEL` in `backend/scripts/eval_report.py` (around line 173): its English, Hindi and Kannada answer text verbatim, and its scores 3, 3, 3. Use the P1 prompt text from the same file. Copy the strings into the i18n file as fixed demo content (they are not translated per UI language: the EN tab always shows English, and so on).
- Motion:
  - Tabs switch by themselves once: EN (1.8 s), Hindi (1.8 s), Kannada, then stop. On each switch the question and answer text cross fade (out 120 ms, in `--d2`, 6 px rise). The level chip does not move or fade: it stays fixed while the text changes, and a small green check next to it pulses once per switch. That stillness is the point of the demo.
  - Under the chip, three small pills "EN 3", "HI 3", "KN 3" fill in as each language has been shown.
  - Second phone frame drifts 12 px on scroll (CSS `animation-timeline: view()` where supported, static otherwise).
- Interaction: tabs are a real `role="tablist"`; arrow keys switch. The tab text is in its own script, with `lang="hi"` and `lang="kn"` on the content.
- Reduced motion: EN shown, all three pills filled, tabs switch instantly.
- Data: `docs/RESULTS.md` section c (7 of 8, max difference 1, probes 5 of 5), `land.phoneP` for the phone line.
- Component: new `components/landing/LangProof.jsx` + `lang.css`. Section id `learners`.

### S13. Strict on cheating, fair to honest people (NEW, replaces the small fairness box)

Purpose: answer the two design priorities in the problem statement (against cheating, against bias) with one picture: the integrity timeline.

```
desktop (contained panel, --s1)
-- FAIRNESS
Strict on cheating. Fair to honest people.

[ An honest session | A lookup session ]

0:00 ---------.--------------.------------------.----------------- 10:00
            tab away 2 s    network drop 8 s   glance away 3 s
            (ignored)       (ignored)          (ignored)
Points 0                                               Grade:  Clear (ok)

+--------------------------------+  +--------------------------------+
| What we check                  |  | What we never use              |
| Tab switches, paste, devtools  |  | Name      College     Marks    |
| Same answer as another learner |  | Gender    Age         City     |
| Impossible typing speed        |  | (each word struck through)     |
| Camera signals, if you opt in  |  | The scorer receives the task,  |
+--------------------------------+  | the answer and the language.   |
                                    +--------------------------------+
 0.4%  of honest sessions flagged. Without grace windows: 61%. (simulation)
 A flag never rejects anyone and never changes a score. A person looks. You see every flag and can appeal.
                                                                         How we keep it fair ->

phone: headline, toggle, the timeline as a vertical list of events with the points on the right,
the grade chip, then the two cards stacked, then the stat and the sentence.
```

- Copy:
  - Eyebrow: "Fairness"
  - H2: "Strict on cheating. {Fair to honest people.}"
  - Toggle: "An honest session" / "A lookup session"
  - Honest events: "Tab away, 2 s" "ignored: under 3 s" / "Network drop, 8 s" "ignored: never counted" / "Glance away, 3 s" "ignored: under 4 s". Result: "0 points. Clear."
  - Lookup events: "Tab away, 24 s" "+3" / "Paste, 180 characters" "+6" / "Tab away, 31 s" "+3" / "Tab away, 19 s" "+3". Result: "15 points. Needs review. A person looks."
  - Scale under the timeline: "Under 4: clear" / "4 to 11: worth a look" / "12 or more: needs review".
  - Card 1 title "What we check", lines as in the wireframe. Card 2 title "What we never use", words "Name", "College", "Marks", "Gender", "Age", "City", line "The scorer receives the task, the answer and the language. Nothing else."
  - Stat: "0.4%" / "of honest sessions flagged. Without grace windows it would be 61%." tag "simulation".
  - Sentence: "A flag never rejects anyone and never changes a score. A person looks. You see every flag and can appeal."
  - Footnote: "The two sessions shown are illustrations of the scoring rules."
  - Link: "How we keep it fair" to `/fairness`.
- Visual (micro demo M7): a 10 minute track, 2 px `--line2`, with a playhead. Events are 10 px markers: grey hollow for ignored, `--warn` filled for medium, `--bad` filled for high. A points counter and a grade chip sit at the right end. A thin 3 zone scale under the track (green, amber, red at 30% opacity) has a marker that moves with the points.
- Motion:
  - On view: the playhead runs left to right in 3.2 s (linear). As it passes an event the marker pops (`--d1`) and its label fades in. Ignored events show a small "ignored" label that fades to 50%. Points count up; the scale marker slides (`--d2`); at the end the grade chip settles: green "Clear" with a check, or red "Needs review".
  - Switching the toggle replays with the other event set. Auto switch to the lookup session once, 1.5 s after the honest run ends.
  - The six "never use" words get a strike line drawn through each, 70 ms apart (`scaleX`, `--d2`).
- Interaction: toggle is a radio group. Events are focusable with a tooltip that repeats the label (for keyboard and touch).
- Reduced motion: honest session shown complete; toggle swaps the final states.
- Data: `docs/RESULTS.md` section d (points: low 1, medium 3, high 6; bands 4 and 12; 0.4% and 61%), `docs/ANTI_CHEAT.md` (grace windows: tab under 3 s, glance under 4 s, face loss under 5 s, network drops), `docs/PITCH.md` slide 10. Engineer: confirm the two severities used above (tab away over the grace window = medium, large paste = high) against `integrity.severity` in the backend before shipping, and change the event points to match if they differ.
- Component: new `components/landing/IntegrityLine.jsx` + `integrity.css`. Section id `fair`.

### S14. Who it is for (NEW)

Purpose: faces for the story without fake photos. Four fictional people from the case study, clearly labelled.

```
desktop: an offset row, not a grid of equal cards. Asha's card is wide (span 5 of 12) and holds the
main quote; the other three are narrow (span 7 shared), stepped down 24px each.

-- WHO IT IS FOR                                             Fictional people from the case study
Four people, one broken moment.

+------------------------------+  +-----------+
| (mark A)  Asha, 22           |  | Mr Rao, 44|   +-----------+
| Final year, Tier 3 college.  |  | Hiring    |   | Dr Menon  |   +-----------+
| Learns on her phone at night.|  | manager   |   | Placement |   | Imran, 26 |
|                              |  | "I had 300|   | officer   |   | Self      |
| "Nobody even looked          |  | to go     |   | "My       |   | taught    |
|  at my work."                |  | through." |   | students  |   | "It would |
|                              |  |           |   | are better|   | be the    |
| With HireUp: 3 of 5 skills   |  | With      |   | than their|   | same for  |
| proven, an interview invite. |  | HireUp:...|   | marks..." |   | me..."    |
+------------------------------+  +-----------+   +-----------+   +-----------+

phone: horizontal scroll-snap, one card per 84% of the width, Asha first.
```

- Copy:
  - Eyebrow: "Who it is for". Right aligned tag: "Fictional people from the case study".
  - H2: "Four people, {one broken moment.}"
  - Asha, 22. "Final year, Tier 3 college. Learns on her phone at night." Quote: "Nobody even looked at my work." With HireUp: "Three of five support skills proven, and an interview invite."
  - Mr Rao, 44. "Hiring manager. 300 resumes for 3 posts." Quote: "I had 300 to go through." With HireUp: "A shortlist ranked by tested skill, with the evidence one click away."
  - Dr Menon, 50. "Placement officer at a small college." Quote: "My students are better than their marks show." With HireUp: "A cohort view of what her students have proven."
  - Imran, 26. "Left college. Taught himself web development." Quote: "It would be the same for me, even before the first call." With HireUp: "Judged on what he builds. No degree field anywhere."
- Visual: no photos, no drawn faces. Each card has a "persona mark": a 56 px circle with the initial in DM Serif italic on `--s2`, ringed by a thin line glyph for their world (see `art/persona-*.svg` in section 3). The quote is DM Serif 26 px (Asha) or 20 px (others) with a terracotta opening quote mark as a hanging glyph. "With HireUp:" line has a small green check.
- Motion: cards rise in left to right, 90 ms apart (`--d3`). The quote's words fade in word by word (existing `Words`), then the "With HireUp" line fades in 300 ms later with its check drawing. Hover on fine pointers: card lifts 4 px, border to `--line2` (`--d1`).
- Reduced motion: all visible, no lift.
- Data: `docs/PITCH.md` slide 3. Asha's state matches the seeded demo (3 of 5 skills, open invite).
- Component: new `components/landing/Personas.jsx` + `personas.css`.

### S15. Open jobs band (existing)

- Keep copy: eyebrow "Openings", H2 "See open jobs {and internships.}", body, button "See open jobs and internships".
- Change: add three live job chips on the right above the button, read from the public feed endpoint the `/feed` page already uses (title and employer only, for example "Technical support associate, Kannada and English" / "Rao Softworks (demo)"). If the fetch fails or returns nothing, render nothing extra. Chips slide in from the right 80 ms apart.
- Reduced motion: chips visible, no slide.

### S16. Questions (NEW)

Purpose: remove the last objections. Judges look for "is this just a quiz or a chatbot" and "what are the limits".

```
desktop: two columns. Left (span 4): eyebrow, headline, a link to /how. Right (span 8): accordion.
phone: stacked.

-- QUESTIONS
Fair questions,                 > Is this a quiz app or a chatbot?
straight answers.               > What stops someone from cheating?
                                > What does an employer actually see?
How it works ->                 > Does it work without AI?
                                > What if my English is weak or my phone is old?
                                > How far can I trust these numbers?
                                > What does it cost?
```

- Copy:
  - Eyebrow: "Questions". H2: "Fair questions, {straight answers.}"
  - Q: "Is this a quiz app or a chatbot?" A: "Neither. The test adapts to your level, open answers are scored on a rubric with the lines that earned the score quoted back, and the result is signed. Recall alone cannot take you past level 2."
  - Q: "What stops someone from cheating?" A: "Numbers change on every attempt, so answers cannot be shared. Tab switches, pasting and copied answers are logged. A flag never rejects anyone: a person looks, and you can appeal."
  - Q: "What does an employer actually see?" A: "A code like K-7QD2M, your proven levels and the evidence behind each one. No name, college or marks until you agree to a reveal, and the reveal is logged."
  - Q: "Does it work without AI?" A: "Yes. Scoring, resume reading and the interview all have rule based versions that run with no AI key. AI improves the wording. It is never a single point of failure."
  - Q: "What if my English is weak or my phone is old?" A: "Every screen is in English, Hindi and Kannada. There is a light mode with no camera, and a text only mode. Neither costs you points."
  - Q: "How far can I trust these numbers?" A: "They come from our own code, run offline with fixed seeds. Five resumes is a demo, not a benchmark, and two results are simulations. The limits are written next to each number." Link: "Full results and method".
  - Q: "What does it cost?" A: "Free for learners. During the hackathon build every feature is free to use."
- Motion: answers open with `grid-template-rows: 0fr` to `1fr` (`--d2`), the chevron rotates 90 degrees. Only one open at a time. First item open by default.
- Accessibility: use `<details name="faq">` with `<summary>`, or buttons with `aria-expanded` and `aria-controls`. Summary rows are 56 px tall minimum.
- Reduced motion: open and close with no transition.
- Data: `docs/PITCH.md` slides 5, 6, 8, 10, 11; `docs/RESULTS.md` limits.
- Component: new `components/landing/Faq.jsx`.

### S17. Closing call and footer (existing, extended)

Purpose: one line to remember, and the three doors.

```
+----------------------------------------------------------------------------+
| (ember glow from the bottom, the seal at 420px behind the text at 8% alpha) |
|                    ( Credential register online )                           |
|                    Shortlist on tested work.                                |
|        Asha's work was always real. Now it is visible, verifiable           |
|                          and hireable.                                      |
|        [ I'm hiring -> ]  [ I'm a learner ]   Verify a credential           |
+----------------------------------------------------------------------------+
HireUp, fictional data only     How it works  Fairness  Verify a credential  Results and method
Team Roger Pirates, CB26-039, CodeBharat 2026, Problem Statement 3
```

- Copy: keep H2 "Shortlist on {tested work.}". New line under it (`lp2.end.line`): "Asha's work was always real. Now it is visible, verifiable and hireable." Footer adds "Results and method" (link to `docs/RESULTS.md` on the repository, same URL as `SRC` in `Bold.jsx`) and the team line.
- Motion: headline words rise (existing). The background seal rotates 12 degrees over the section's scroll range (CSS `animation-timeline: view()`; static otherwise). Buttons: on hover the arrow moves 3 px right (`--d1`).
- Reduced motion: static.

---

## 3. Images and visual assets

No stock photos. No generated people. Three kinds of imagery only.

Folder layout:

```
frontend/public/landing/
  shots/        real product screenshots (AVIF + WebP, two widths each)
  art/          bespoke SVG illustrations
  og.png        1200 x 630 social image
  sample-credential.json
```

### 3a. Product screenshots (capture from the live site)

Capture with headless Edge (`--mute-audio`, close the browser after), device scale factor 2, language English unless stated, **dark theme**, logged in with the demo accounts. Before capturing set `localStorage` `pp_guide_learner = 1` and `pp_guide_recruiter = 1` so the onboarding guide dialog does not cover the page (it covers recruiter Home today). Wait for skeletons to finish (no `.skeleton` in the DOM) before the shot. Crop to the viewport, no browser chrome.

| File (base name) | Page | Account | Viewport | State to show | Used in |
|---|---|---|---|---|---|
| `path-390` | `/l/path` | asha | 390 x 844 | Gap map and the first two weeks of the plan visible | S5 card 1 |
| `challenge-kn-390` | `/l/challenge` | asha, language Kannada | 390 x 844 | Mid test, a question with options in Kannada, progress visible | S12 back phone |
| `proof-390` | `/l/proof` | asha | 390 x 844 | Credential card at top: seal, QR, code 202 631 031 | S5 card 4 |
| `proof-1440` | `/l/proof` | asha | 1440 x 900 | Evidence list left, credential right | inner pages section, OG image |
| `verify-390` | `/verify?code=202631031` | none (private window) | 390 x 844 | All checks green, "Valid signature" | fallback poster for S7, OG image |
| `recruiter-job-1440` | Rao's job "Junior software developer, Python and SQL", applicants ranked by proof (open it from `/r`, "Review 25 new") | rao | 1440 x 900 | Ranked list with proof scores and blind codes; no dialog open | S5 card 5, S10 |
| `learner-home-1440` | `/l` | asha | 1440 x 900 | Top of Home: name, proof score dial 34, journey strip | spare, pitch |
| `interview-1440` | `/l/interview` | asha | 1440 x 900 | Second turn: Anna's follow-up on screen, captions on | spare for S5 card 3 on reduced motion |

Export each as `{name}.avif` and `{name}.webp` at two widths: phone shots 390 and 780 px wide; desktop shots 960 and 1600 px wide. Quality: AVIF 50, WebP 72. Budget: phone shot at 780 w under 60 KB AVIF, desktop shot at 1600 w under 130 KB AVIF. Check that no real personal data is visible (the demo data is fictional; keep it that way).

Markup: `<picture>` with AVIF then WebP sources, explicit `width` and `height`, `loading="lazy"`, `decoding="async"`, and `sizes`:

- phone shots: `sizes="(max-width: 900px) 70vw, 300px"`
- laptop shots: `sizes="(max-width: 900px) 92vw, 620px"`

Alt text describes the screen, for example "HireUp proof page on a phone: a signed credential with a QR code and the verify code 202 631 031".

### 3b. Device frames (CSS, not images)

Build two frames once in `components/landing/Device.jsx` + `device.css`; screenshots drop inside.

- Phone: 300 px wide on desktop (aspect 390:844), radius 36 px outer and 28 px inner, 8 px bezel `#17171A`, 1 px outer border `var(--line2)`, a 72 x 6 px speaker pill at the top. No notch art, no brand marks, no reflections. Shadow: `0 30px 80px -30px rgba(0,0,0,.8)` plus a terracotta under glow `0 40px 90px -50px rgba(217,119,87,.45)`. Light theme: bezel `#E4E4E7`.
- Laptop: screen with 10 px bezel, radius 12 px top corners, aspect 16:10 (crop 1440 x 900), and a base: a 14 px tall bar 108% of the screen width with a 90 px wide thumb notch, `linear-gradient(#232327, #111113)`. Same shadow recipe.
- Optional tilt for depth: phone frames may sit at `rotate(-3deg)` or `rotate(3deg)`; never use 3D perspective on screenshots (text becomes unreadable).

### 3c. Bespoke SVG illustrations

Common style: line art only, 1.5 px strokes, round caps and joins, no fills except small accents, drawn on a 4 px grid. Palette: strokes `#8B8B93` (mut) and `#EDEDEF` (tx), accent strokes `#D97757`, verified accents `#3DDC97`. No people, no faces, no shadows, no gradients. Use `currentColor` and CSS variables inside inline SVG where the art must follow the theme. Each file under 6 KB after SVGO.

| File | Size | Composition |
|---|---|---|
| `art/resume-dissolve.svg` | 960 x 600 | Left: a resume sheet tilted 4 degrees, 3:4, with a header block and seven text lines; four of the lines carry small outlined tags reading "claim". From the right edge of the sheet the lines break into short dashes that drift right along three gentle curves (opacity falling to 30%). The dashes re-form on the right into three round seals in a loose vertical stack: each seal is a circle with a 12 point scalloped edge, a terracotta inner ring and a green check. A fourth curve ends in an empty dashed circle (the claim that stays unproven). Nothing else in the frame. |
| `art/leak-pipe.svg` | 1200 x 220 | Static version of the S3 strip for the OG image and reduced data mode: one horizontal line with seven nodes, three falling dots under each, the bar thinning under it. |
| `art/persona-asha.svg` | 120 x 120 | A ring around an empty centre (the initial is HTML). On the ring: a small phone outline at 2 o'clock and a crescent moon at 10 o'clock. |
| `art/persona-rao.svg` | 120 x 120 | Ring with a stack of four sheet outlines at 2 o'clock and a small funnel at 10 o'clock. |
| `art/persona-menon.svg` | 120 x 120 | Ring with a college portico outline (three columns, a pediment) at 2 o'clock and three small dots in a row at 10 o'clock (the cohort). |
| `art/persona-imran.svg` | 120 x 120 | Ring with code brackets at 2 o'clock and a small wrench at 10 o'clock. |
| `art/seal-outline.svg` | 420 x 420 | The seal as a single outline for the closing section's background, 1 px stroke. |
| `og.png` | 1200 x 630 | Near black background with the ember glow bottom right. Left: "Skill, tested. Evidence, kept. Proof, signed." in DM Serif, three lines, the last in terracotta. Right: the credential card from the hero at a 4 degree tilt with the green seal. Bottom left: "HireUp" and the URL. Under 300 KB. |

### 3d. Micro demos (HTML and CSS, no video, no GIF)

Each is a small component, pure CSS animation where possible, paused when off screen, final state under reduced motion. Fixed aspect boxes so nothing shifts.

| Id | Name | Where | What plays |
|---|---|---|---|
| M1 | Re-rank | S10 | Five rows move from keyword order to proof order (FLIP), bars and numbers change. Specified in S10. |
| M2 | Scan to verify | spare slot in S7 on phones, and learner Proof page | A QR in a rounded square. Four corner brackets close in (`--d2`), a terracotta scan line sweeps top to bottom (`--d3`), the QR dims to 40%, a green ring draws around it and a check stamps; the label changes from "Scanning" to "Valid signature". Loop every 4 s. |
| M3 | Skill bar and seal | S5 card 4 | Three skill rows. Each bar fills to its level in four segments (120 ms per segment), the level number counts up, then the seal stamps at the card's corner (`--e-stamp`, slight 6 degree over rotation settling to 0) and a 9 digit code types in digit by digit in mono. Plays once per `.on`. |
| M4 | Adaptive ladder | S5 card 2 | A 4 rung ladder (levels 1 to 4) with a dot. Questions arrive as small ticks or crosses along the bottom; the dot steps up on a tick, down on a cross, the confidence band around it (a soft terracotta bracket) narrows each step. After 14 ticks the band is tight, the dot locks on level 3 and a label reads "Level 3, stable after 14 questions". A faint track above shows the fixed test still running to 30. Caption: "13.9 questions on average, not 30. Simulation." |
| M5 | Gap bars | S5 card 1 | Five skill rows: a hollow target marker and a filled bar for the proven level. Bars fill to the proven level; two rows stop short, the gap between bar and marker hatches in terracotta, and a tag "Week 1" and "Week 2" attaches to those two rows. |
| M6 | Language switch | S12 | Tabs EN, Hindi, Kannada; text cross fades, the level chip holds still. Specified in S12. |
| M7 | Integrity timeline | S13 | Playhead over a 10 minute track; grace window events are ignored, counted events add points. Specified in S13. |

---

## 4. New sections added (summary)

Beyond the existing page: S3 Seven places evidence is lost, S4 Claims and evidence split, S5 Journey stack (sticky stacking cards), S7 Live verify, S10 Recruiter before and after, S12 Language proof, S13 Integrity timeline, S14 Personas, S16 Questions. Restored: S8 field semicircle. Kept: hero, marquee, flow row, card deck hover spread, interview demo (inside S5), titration lab, results band, jobs band, closing, footer.

---

## 5. Inner pages polish (short spec)

Shared rules for all four pages:

- Page title in DM Serif Display, 40 px desktop and 30 px phone, with one line of context under it in `--mut`. One hero treatment per page (below), never a full bleed image.
- Loading: today the first paint is one empty grey block (a single skeleton card on a black page). Replace with shaped skeletons that match the final layout (title bar, the hero block, three list rows), using the existing `Skeleton.jsx`, with the shimmer at 1.4 s. Reduced motion: no shimmer.
- Page enter: existing `PageEnter`, content rises 8 px and fades, 60 ms stagger for the first five blocks only.
- Empty states use `viz/Empty.jsx` with the line art style from 3c (one 96 px illustration, one sentence, one button). Never an empty box with "No data".
- Numbers that matter count up once (`CountUp`); bars fill once; nothing loops.

### Learner Home (`/l`)

- Hero: keep the name, target job and the proof score dial. Put them on one ember panel (`--s1` with `radial-gradient(80% 120% at 100% 0%, rgba(217,119,87,.14), transparent 60%)`), radius 16, so the dial reads as the page's anchor. Dial: the arc draws from 0 to the score (`--d4`), the number counts up; when the score changed since the last visit show a small "+n since last visit" chip in green.
- Journey strip: the five steps (Learn, Prove, Interview, Apply, Hired) get a connecting line that fills to the current step; the current step's icon has a slow single pulse on first paint only.
- Next step card ("Continue learning"): keep the warm gradient; add the field icon as a 120 px outlined glyph at 8% opacity in the top right corner for depth.
- Imagery: none beyond icons and the dial. This is a working page.
- Empty state (new learner, nothing proven): replace the dial with an outlined empty seal and the line "Nothing proven yet. Your first task takes about 10 minutes." Button "Prove a skill". The journey strip shows step 1 active.

### Recruiter Home (`/r`)

- Hero: the "Your jobs" panel keeps its ember gradient; add three counters in it (New applicants, Interviews done, Offers out) in DM Serif 34 px so the panel carries information, not only a title.
- "Needs your attention" rows: stagger in 50 ms apart; row icon tile terracotta for action needed, green for a completed event (offer accepted). Hover lifts the "Review" button arrow 3 px.
- Job cards: the four stage counts become one thin segmented bar under the title (New, Shortlisted, Interviewing, Offer) with the numbers under it; the bar segments grow from the left on first paint (`--d3`).
- The onboarding guide dialog: do not open it on top of a page that is still loading; open after content is painted, and dim with `rgba(0,0,0,.6)` rather than hiding the page.
- Empty state (no jobs): outlined laptop and list illustration, "No jobs yet. Post one in three steps.", button "Post a job".

### Proof page (`/l/proof`)

- Hero: the credential card is the hero. On desktop make it sticky in the right column (`top: 84px`) so it stays while the evidence list scrolls. On first paint the seal stamps and the QR fades in under a one time scan line (micro demo M2, once, not looping).
- Verify code: the 9 digits type in one by one (30 ms each) on first paint; "Copy code" gives a 1.2 s "Copied" state with a check.
- Evidence rows: bars fill segment by segment, rows stagger 40 ms (first 8 only). Rows marked "earlier attempts, low confidence" get a hollow confidence dot; "high confidence" a filled green one, with a text label so colour is not the only signal.
- Empty state (no proven skills): the card renders as a dashed outline with the text "Your credential appears here after your first proven skill." and the button "Prove a skill". No QR placeholder noise.

### Feed (`/feed`, `/l/feed`)

- Hero: none; the composer is the top. Give the profile card on the left a terracotta header band 56 px tall with the avatar overlapping it (already close; make the band the ember gradient, not flat).
- Proof posts (a post that carries a proven skill) get a distinct treatment: a 2 px green left rule, a small seal, and the skill with its level bar inline. Clicking opens the public proof page. This is the feed's signature element; ordinary posts stay plain.
- New posts enter with a 12 px rise; the like action is a single 180 ms scale of the icon, no particles.
- Images in posts: `aspect-ratio` boxes with a blurred colour placeholder; lazy loaded.
- Empty state (no posts in a tab): outlined speech card illustration, "Nothing here yet. Share a project or a win.", button "Write a post". Saved tab: "Posts you save show up here."

---

## 6. Performance, accessibility, build order

### Performance budget

| Metric | Budget | How |
|---|---|---|
| LCP (4G, mid range Android phone, landing) | under 2.5 s | LCP element is the H1 text. Fonts: DM Serif Display and Geist via `next/font` with `display: swap` and preload for the display face only (Latin subset). The fluid canvas, the QR and the card stamp must not block: `Fluid` stays lazy, off on slow devices, and starts after first paint (`requestIdleCallback`) |
| CLS | under 0.05 | Every image has width and height; every lazy component has a fixed height placeholder; device frames use `aspect-ratio` |
| INP | under 200 ms | No React state updates on scroll. Scroll effects write CSS variables in rAF |
| JS added by this spec | under 60 KB gzip in total, and under 12 KB gzip in the initial landing chunk | No new libraries. Do not import `three` or `@react-three/fiber` on the landing. Do not use `motion` in new landing components (CSS only). Lazy load with `next/dynamic`: `JourneyStack` demos, `VerifyLive`, `FieldOrbit`, `ReRank`, `LangProof`, `IntegrityLine`, `Faq` |
| Images | AVIF first, WebP fallback, `sizes` set, lazy below the fold | Nothing above the fold is an image. Total image weight if the whole page is scrolled: under 600 KB |
| CSS added | under 14 KB gzip | One file per new component, imported by that component |
| Off screen work | none | Every loop and every scroll listener is gated by an IntersectionObserver |
| Slow devices and Save-Data | reduced | If `navigator.connection.saveData` or `deviceMemory <= 2`: no fluid, no orbit pinning (use the still mode), demos show final frames and play on tap |

Lazy loading pattern: one shared `useNearViewport(rootMargin = '600px')` hook mounts the dynamic component when its placeholder comes within 600 px of the viewport.

Measure with Lighthouse mobile (slow 4G, 4x CPU) on the deployed preview before and after; record LCP, CLS, TBT and the landing route's first load JS from the build output in the pull request.

### Accessibility (WCAG 2.2 AA)

- Contrast: body text at least 4.5:1, large serif headings at least 3:1. `--mut #8B8B93` on `--bg` passes for body. The italic marked phrase colour `#6E6E78` is about 3.9:1 on `#0A0A0B`: allowed only at 24 px and above; never use it for small text. `--faint` is decoration only. Terracotta text on dark passes; on terracotta surfaces use `--onac` (near black) text. On the ember band keep body text at `#EDEDEF`.
- Colour is never the only signal: verified has a check, failed has a cross and the word, "ignored" is written out, outcome tags are text.
- Focus: visible 2 px ring (`--ring`) with 2 px offset on every interactive element, including orbit cards, timeline events, strip nodes, FAQ rows and toggles. Logical tab order follows the visual order. A "Skip to content" link is the first focusable element.
- Keyboard: all toggles are radio groups (arrow keys), tabs are real tablists, the orbit turns with left and right arrows and opens with Enter, Escape closes its detail. The sticky stack and the orbit never trap focus or scroll.
- Semantics: one `h1` (hero), each section has an `h2` and `aria-labelledby`. Decorative SVG is `aria-hidden`. Demos that tell a result have a text equivalent (for example the re-rank caption) so the meaning does not depend on the animation.
- Live regions: only the verify result list and the titration message use `aria-live="polite"`. Auto playing demos are not announced.
- Motion: every animation respects `prefers-reduced-motion` as listed per section. No flashing, no parallax over 12 px, no auto playing loop longer than 5 s without being purely decorative and pausable by leaving the viewport. The marquee pauses on hover and focus.
- Touch targets: at least 44 x 44 px. Strip nodes and timeline events get an invisible 44 px hit area.
- Languages: content in Hindi and Kannada carries `lang`. Check line heights and wrapping of every new headline in hi and kn at 400 px width; no clipped matras.
- Zoom: usable at 200% zoom and 320 px width with no horizontal scroll (except the intended scroll-snap rows).

### Build checklist (ordered by impact, each line is a shippable chunk)

Commit and push after each chunk. Each chunk includes en, hi and kn strings and a check at 1440 and 400 px, dark and light, with reduced motion on and off.

1. **Rhythm and hero tightening.** New motion tokens in `marker.css`, section gap change, hero centring, shorter sub, trust row, card row fill, marquee flush with 10 fields. Small diff, the whole page immediately looks tighter.
2. **S5 Journey stack** with static media first (screenshots in device frames), then the `--p` scroll effect (JS path), then the CSS timeline path. Includes `Device.jsx` and capturing the screenshots in 3a. Moves the interview demo into card 3 and removes the old interview section.
3. **S8 Field semicircle restored** and restyled, with the dome panel and the phone swipe mode.
4. **S3 Seven places** strip. Sets up the problem; high story value, moderate effort.
5. **S7 Live verify** with the shared verify helper and the offline sample.
6. **S10 Recruiter re-rank** (M1) and remove the bento boxes.
7. **S13 Integrity timeline** (M7) replacing the small fairness box.
8. **S12 Language proof** (M6).
9. **S11 Results band** additions (tags, extra lines, caveat, label fix).
10. **S4 Claims and evidence** split and the flow loop arrow; `resume-dissolve.svg`.
11. **Micro demos M3, M4, M5** inside the stack cards (replace static media where specified).
12. **S14 Personas** and the four persona marks.
13. **S16 Questions**, S15 job chips, S17 closing line and footer, S0 floating nav with active section dot.
14. **Inner pages**: shaped skeletons first (all four pages), then Proof page, learner Home, recruiter Home, Feed.
15. **OG image**, alt text pass, Lighthouse run, contrast check, hi and kn wrap check, final numbers check against `docs/RESULTS.md`.

Definition of done for the landing: a first time visitor who only scrolls for 60 seconds can say what the problem is, what HireUp does about it, and one number that shows it works; and they have been able to verify a credential, re-rank a shortlist and turn the field semicircle without reading instructions.
