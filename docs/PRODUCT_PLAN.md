# ProofPath product plan: one journey, one loop

## Thesis
- **Users:** Tier 2/3 learners like Asha (phone only, Kannada first, patchy data). SME and mid-market recruiters hiring entry roles.
- **Core loop:** Prove > see gap > learn 15 min > re-prove > credential grows > recruiter signal > plan updates.
- **Who pays:** recruiters (per verified shortlist unlock or per seat), placement cells (per cohort readiness dashboard). Learners free forever.
- **Why return:** learner: the next step is always one tap and visibly moves "ready %". Recruiter: every level opens to evidence and a signature check.
- **One metric:** verified skill level-ups per active learner per week.

## Learner journey (server `next.kind`)
| # | State | Primary action | Hands off to |
|---|---|---|---|
| L0 | Onboard: language, role, hours | Continue | L1 |
| L1 | No evidence: "Prove your first skill, 10 min" | Start challenge | L2 |
| L2 | Challenge (full screen) | Answer | L3 |
| L3 | What changed: level deltas, ready % before/after | See your plan | L4 |
| L4 | Gap known: today's lesson for top gap | Start lesson | L5 |
| L5 | Lesson or lab | Mark done | L6 |
| L6 | Re-prove offer (3 min) | Re-prove | L3 |
| L7 | Week complete: checkpoint | Re-prove week skills or interview | L3 |
| L8 | Ready 60%+ with new evidence | Sign your proof | L9 |
| L9 | Credential live, QR, growth | Share | L10 |
| L10 | Recruiter signal: "X asked for Troubleshooting" | Open that skill | L5 |

### Next-step rules (first match wins)
1. No evidence beyond simulated history: `challenge`
2. Recruiter asked for a skill below its bar and no lesson done since: `lesson` for that skill
3. Lesson done for a skill, not re-proved since: `reprove`
4. All items in current roadmap week done: `checkpoint`
5. Ready >= 60% and no credential, or evidence newer than credential: `credential`
6. No interview evidence and ready >= 40%: `interview`
7. Gaps remain: `lesson` for first gap in graph path
8. Credential and ready 100%: `share`
9. Else: `reprove` oldest evidence

## Recruiter journey
Search > blind ranked results > candidate (verify auto-runs, evidence inline, growth) > decide (stage + reason skills) > pipeline (Shortlisted, Interview, Hired) > the learner sees the reasons as plan items.

## Information architecture
- Learner tabs: **Home**, **Path** (map + weeks), **Prove** (challenge, interview, quick re-prove), **Proof** (credential, QR, evidence), **Me** (settings, fairness).
- Recruiter tabs: **Search**, **Pipeline**, **Verify**, **Account**.
- Full screen flows hide the tab bar: challenge, interview, lesson.
- One **Skill sheet** opens from every skill chip anywhere.
- Deep links: `/verify?c=` public, `/l/path?skill=S23`, `/l/challenge?skill=S23&mode=reprove`.
- Desktop (900px+): tab bar becomes a left rail.

## Interlinking rules
- Every skill chip opens the same Skill sheet: level vs need, why with a quote, lesson, lab, roadmap week, Re-prove.
- Challenge and interview end on "What changed", with the server's next step as the button.
- Lesson or lab done > toast > re-prove offer.
- Roadmap item tap opens the lesson; done items tick; week checkpoint is a button.
- Recruiter reasons become priority items pinned to week 1, tagged "asked by {org}".
- Credential screen shows the diff from the previous one; stale proof says "2 skills improved since you signed".
- Empty states always carry the action that fills them.

## Design system
- App shell, tab bar (inline SVG icons), bottom sheet, toast, skeletons, skill chip with level dots, next step hero.
- Spacing 4/8/12/16/24/32, radius 10/14/20, tap targets 44px+, orange only for the one primary action and level ups.
- Motion: transform and opacity only, 160ms; respect reduced motion.
- Removed: top link nav, emoji buttons, raw skill ids as labels, "Loading..." text.

## Backend additions
- Tables: `progress`, `pipeline`, `saved_searches`.
- `journey.py`: `GET /learners/{id}/home`, `GET /learners/{id}/skills/{sid}`, `POST /learners/{id}/progress`.
- Re-prove mode in `assess.start` (focus skills, 3 items or one task), guard so a short re-prove can lower a level by at most 1.
- `delta` on challenge and interview finish.
- Roadmap takes `priority` (recruiter asks) and `done` (progress).
- Recruiter pipeline and saved searches.

## Build order
- **A:** shell, tabs, Home, Skill sheet, journey endpoints.
- **B:** hand-offs: re-prove mode, What changed screens, Path, Prove, Proof, Me, lesson done.
- **C:** recruiter pipeline, saved searches, compare, decision bar.
- **D:** offline cache, motion, HI/KN pass, 360px and Slow 3G check, Asha demo seed.

## 2 minute demo
1. Asha's Home in Kannada: one card, "Prove your first skill". Two items adapt, one voice answer. (M1)
2. What changed: Customer handling 0 > 3, ready 20% > 60%. Tap the chip: the Skill sheet quotes her line. (M2)
3. Path: map + week 1, low-data Kannada resources. Mark one done; streak ticks. (M3)
4. Re-prove sheet: Troubleshooting 1 > 2. Home now says "Sign your proof". (M1, M2)
5. Proof: issue, "+1 since last credential", QR. Scan on a second phone: green. Edit one level: red. (M4)
6. Recruiter: saved search, blind cards, Asha with growth and signed tag. Verify already green. Move to Interview with reason "Ticketing tools". (M5)
7. Back on Asha's Home: "A recruiter asked for Ticketing tools. 15 minute lesson", pinned in week 1.
