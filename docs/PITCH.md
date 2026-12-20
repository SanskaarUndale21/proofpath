# HireUp pitch: slide by slide

Source for the deck. CodeBharat 2026, Problem Statement 3 "The Unproven Talent", team Roger Pirates (CB26-039).

How to use this file: each slide has a headline, 3 to 5 bullets, a suggested visual and a speaker note. Every product claim here is checked against the code; details live in [PRODUCT.md](PRODUCT.md), [SCORING.md](SCORING.md), [ANTI_CHEAT.md](ANTI_CHEAT.md) and [ARCHITECTURE.md](ARCHITECTURE.md). Every number comes from [RESULTS.md](RESULTS.md) or a cited public source. The live demo script is [DEMO.md](DEMO.md).

Live: website https://proofpath-puce.vercel.app, API https://proofpath-api-gamma.vercel.app, Android app `dist/HireUp*.apk`.

---

## Slide 1. Title

**Headline:** HireUp: proof of what you can do, not where you studied.

- One line: HireUp turns what a learner can actually do into a signed proof an employer checks in seconds, and shows the shortest path to a real job.
- Works in English, Hindi and Kannada, on a basic phone.
- Team Roger Pirates, CB26-039, Problem Statement 3.

**Visual:** product name, the one line, a phone showing the verify page with a green "Valid signature" badge.

**Speaker note:** "Talent is not missing in India. It is hidden. HireUp makes it visible, with proof anyone can check."

---

## Slide 2. The problem: ability gets lost on the way to a job

**Headline:** Real ability disappears at every step between a learner and an employer.

- The case study names 7 places where evidence is lost: the degree, the marks, the resume, the screening, the one-day test, the portfolio, and the feedback gap.
- Two graduates, one certificate: Asha builds a small app for a local shop and scores 68%. Kunal memorises the syllabus and scores 74%. Same degree, same certificate. The first screen sees only college name and marks, and filters her out.
- A recruiter spends about six seconds on a resume: college name, grade, keywords, a gut feeling. None of these measure ability.
- Rejected candidates never learn why, so they cannot improve.

**Visual:** a horizontal pipeline "Learns > Claims > Screened > Tested > Hired?" with 7 red leak points labelled with the 7 places.

**Speaker note:** "The gap is not a shortage of talent. It is a shortage of trusted evidence. Every arrow in this chain loses a bit of what the person can really do."

---

## Slide 3. Who suffers

**Headline:** Four people, one broken event: Asha's application is rejected in 30 seconds.

| Person | Who | What they need |
|---|---|---|
| Asha, learner | 22, final year, Tier 3 college, learns on her phone at night | A way to show what she can do, and what to learn next |
| Mr Rao, recruiter | 44, hiring manager, 300 resumes for 3 posts | A quick, trustworthy way to see who can really do the work |
| Dr Menon, placement officer | 50, placement cell of a small college | A way to show her students' real strengths to employers |
| Imran, self-taught | 26, left college, taught himself web development | To be judged by what he can build, not a missing degree |

- Asha: "Nobody even looked at my work." Mr Rao: "I had 300 to go through." Dr Menon: "My students are better than their marks show." Imran: "It would be the same for me, even before the first call."

**Visual:** four portrait cards with the quote under each.

**Speaker note:** "We built every screen for one of these four. Asha is our primary user: basic phone, patchy data, thinks best in Kannada."

---

## Slide 4. The insight

**Headline:** A resume is only claims. Hiring needs evidence.

- "I know Python" is a claim. A working project, shown in action, is evidence. Claims are free to make and copy.
- Marks and college names are noisy signals; doing a real task is a clear one.
- Certificates prove attendance, not skill: two learners with the same certificate can have very different ability.
- Trust should come from checkable proof, not from a famous college name.

**Visual:** split screen. Left: a resume with every line tagged "claim". Right: the same lines turned into "proven at level 3, here is why", "repo verified", "certificate confirmed on issuer site".

**Speaker note:** "Every idea in HireUp comes from one rule: treat what the resume says as a claim, then go and check it."

---

## Slide 5. The solution

**Headline:** Claim, then evidence, then a signed credential, then a job.

- **Claim:** upload a resume. HireUp reads it and lists every skill, project and certificate as "claimed, not proven".
- **Evidence:** short adaptive checks for each claimed skill, an AI interview that asks for your own example, GitHub project checks and certificate checks.
- **Credential:** proven levels go into an Ed25519 signed credential with a QR and a 9 digit code. Anyone can verify it in seconds without logging in.
- **Job:** recruiters see applicants ranked by proof, blind by default. Learners who are not selected get a reason and a week by week plan.

**Visual:** four boxes left to right: Claim > Evidence > Signed credential > Job, with a loop arrow back from Job to Evidence ("not selected: here is why and what to learn").

**Speaker note:** "This is not a quiz app and not a chatbot. The test adapts, the answers are scored on a rubric with quoted reasons, and the proof is cryptographically signed."

---

## Slide 6. How it works

**Headline:** One learner journey, end to end.

- **Assess:** an adaptive test (Rasch IRT) picks each question for the learner's level and stops when the level is stable. Recall-only answers cap at level 2; higher levels need doing.
- **Explain:** every level shows why: items answered, ability band, hardest item solved, quoted lines from open answers.
- **Map the gap:** compare proven levels to the chosen job, then build a week by week roadmap from free resources, sized to weekly hours, language and data plan.
- **Prove and share:** signed credential, QR, public verify page, growth over time through a hash chain of credentials.
- **Close the loop:** recruiter and placement cell views rank by proven ability; rejection comes with a reason.

**Visual:** the flow diagram from [ARCHITECTURE.md](ARCHITECTURE.md) (key flows), simplified to five icons.

**Speaker note:** "Each step maps to one line of the problem statement: assess, map the gap, make proof portable, close the loop."

---

## Slide 7. Demo moments

**Headline:** Four minutes, five scenes from the case study.

- **The filter:** Asha logs in with one click. No college or marks asked.
- **The language wall:** the whole app switches to Kannada; the adaptive challenge runs in Kannada, and every level says why.
- **The memorised answer:** in the AI interview a textbook line gets a follow-up asking for her own example and fix.
- **The copied certificate:** `/verify?code=202631031` in a private window. Valid signature, no college name. Change one byte and it fails.
- **Rejection with no reason:** Mr Rao's job shows the keyword stuffer first by keywords and 18th of 47 by proof; Asha's rejected application shows the reason and her path.

**Visual:** five screenshots in a row, one per scene, each captioned with the scene name.

**Speaker note:** Follow [DEMO.md](DEMO.md). If the AI is slow, keep going: every AI call has an 8 second cap and a rule-based fallback.

---

## Slide 8. What makes it hard to copy

**Headline:** The value is in the checks, not in the screens.

- **Claims-driven verification:** every claim on a resume becomes a targeted check (adaptive item, GitHub check, certificate check, project defence), not a generic test.
- **GitHub project checks:** 13 checks, including ownership, fork with none of your commits (capped at 20 points), your share of commits and lines, days of work, live demo, tests and account age.
- **Fresh questions:** code and numeric items are regenerated per learner and session, so answers cannot be shared.
- **Signed, chained proof:** Ed25519 signature verified in the browser, plus a hash chain so history cannot be silently rewritten.
- **Works without AI:** rule-based scoring, parsing and interview run offline; AI is an add-on, never a single point of failure.

**Visual:** a "moat" stack of five layers, each with one icon.

**Speaker note:** "A competitor can copy a quiz. Copying a verification pipeline that catches borrowed repos and stuffed resumes, and that still works with no AI key, is much harder."

---

## Slide 9. Proof it works

**Headline:** Measured on our own code, not claimed.

| What | Result |
|---|---|
| Demo resumes: genuine projects verified | 3 of 3 |
| Demo resumes: bad resumes caught | 2 of 2 |
| Adaptive vs fixed 30 item test | 13.9 items (54% fewer), exact level 73% vs 77% |
| Same answer in English, Hindi, Kannada | identical score in 7 of 8 sets (max difference 1) |
| Honest sessions flagged for a look | 0.4% with grace windows (61% without) |
| Cheating sessions flagged | tab switching 100%, pasting 100%, collusion 89%, pasted machine text 54% |
| Resume skills parsing (rules only) | precision 100%, recall 94% on 18 labelled resumes |

- Honest caveats: 5 resumes is a demo, not a benchmark. The adaptive and anti-cheat numbers come from simulations. Hindi and Kannada answers were written by the team, not yet reviewed by native speakers. The keyword stuffed resume ranks 1 of 5 by keywords and 4 of 5 by proof.

**Visual:** the table above, with a small "simulated" tag on the adaptive and anti-cheat rows.

**Speaker note:** "Every number regenerates offline with fixed seeds from `backend/scripts/eval_report.py`. The limits are written next to each number in RESULTS.md."

---

## Slide 10. Fairness and anti-cheat

**Headline:** Designed against cheating and against bias, without punishing honest people.

- **Never used to rank:** name, college, marks, gender, age or city. The scorer receives only the task, the answer text and the language. Credentials reject the words college, marks, gender and tier.
- **Blind review by default:** recruiters see a code like `K-7QD2M` until they reveal a name at shortlist or later, with a reason, and the reveal is logged.
- **Integrity log:** tab switches, paste, devtools, camera signals (no face, second face, phone in view), same answer as another learner, impossible typing speed. Grace windows ignore short, innocent events.
- **Flags never reject:** a flag asks a person to look; it never changes a skill score. Learners see every flag and can appeal.
- **Access:** light mode with no camera for old phones, text-only mode, captions, extra time; none of them cost points.

**Visual:** two columns: "What we check" and "What we never use", with the blind code card in the middle.

**Speaker note:** "The case study warns that anything too strict also punishes honest people with poor internet. Our grace windows cut false flags from 61% to 0.4% in simulation."

---

## Slide 11. Business model (plan)

**Headline:** Free for learners, always. Employers and colleges pay.

- **Learners:** free. Proof is the product, so learner data is never sold.
- **Employers:** planned subscription or per verified hire for screening by proof, blind review, interviews and ATS export.
- **Colleges and placement cells:** planned per student yearly licence for the cohort readiness view, drives and reports.
- Status: this is a plan. Billing was built and then removed from the product (commit `619a407`) to keep the hackathon build focused; today every feature is free to use.
- Earlier working numbers in [STARTUP.md](STARTUP.md) are marked as assumptions (for example Rs 300 per student per year); they are not validated with customers yet.

**Visual:** three columns (Learner, Employer, College) with "Free" over the first and "Pays" over the other two.

**Speaker note:** "We want learners to never hit a paywall between them and their proof. The people who save time and money, employers and colleges, pay."

---

## Slide 12. Market and go-to-market

**Headline:** Start where the filter hurts most: Tier 2 and Tier 3 India.

- **Learners:** about 4.33 crore students were enrolled in higher education in 2021-22, across 45,473 colleges (AISHE 2021-22). [Source](https://education.gov.in/sites/upload_files/mhrd/files/statistics-new/AISHE%20Book_2021-22_4.pdf), [summary](https://visionias.in/current-affairs/monthly-magazine/2024-03-15/social-issues/all-india-survey-on-higher-education-aishe-2021-2022)
- **Employability gap:** Mercer Mettl's India Graduate Skill Index 2025 reports that 42.6% of graduates who apply for jobs are employable. [Source](https://resources.mettl.com/research/india-graduate-skill-index-2025/) The India Skills Report 2025 (Wheebox) says over 50% are now employable. [Source](https://visionias.in/current-affairs/news-today/2024-12-12/economy/india-skills-report-2025-released-by-wheebox) Either way, roughly half of graduates are not seen as job ready.
- **Employers:** over 7.83 crore enterprises were registered on the Udyam portals as of 28 Feb 2026 (Ministry of MSME, via PIB). [Source](https://www.ibef.org/news/over-7-83-crore-enterprises-registered-on-udyam-platforms-indicating-strong-msme-formalisation-growth) Small firms cannot afford long hiring processes or bad hires.
- **Go-to-market:** pilot with one placement cell (our own college), then colleges in the same university zone; recruiters arrive through the colleges' campus drives. MSME employers post jobs and screen by proof.
- TODO: size the serviceable market (Tier 2 and 3 graduates per year in the pilot states) with a verified source; the figure in [STARTUP.md](STARTUP.md) is an assumption.

**Visual:** a funnel: 4.33 crore students > Tier 2/3 colleges in pilot states (TODO) > first pilot college.

**Speaker note:** "Placement cells are our door. Every recruiter who visits a pilot college screens through HireUp, so employers come with the colleges."

---

## Slide 13. Roadmap

**Headline:** From hackathon build to a college pilot.

- **Now (built):** adaptive checks, resume claims check, AI interview, technical round, GitHub and certificate checks, signed credential, recruiter and placement cell views, integrity log, en/hi/kn, Android app shell.
- **Just landed:** spoken quiz questions with captions and one replay, 52 per-learner question templates, "why not the other option" follow-ups that lower confidence (never the score), questions from the learner's own projects, an optional consented camera in the quiz.
- **In progress:** streaming speech to text in Indian languages.
- **Next 3 months:** pilot with one placement cell; native speaker review of Hindi and Kannada; calibrate item difficulty on real answers; shared Postgres and a stable signing key in production.
- **Next 12 months:** more Indian languages, more job families, employer billing back on, outcome tracking (who got hired and stayed).

**Visual:** a timeline with three bands: Built, In progress, Next.

**Speaker note:** "The first real test is not more features. It is whether pilot recruiters shortlist from the proof ranking."

---

## Slide 14. Team and ask

**Headline:** Team Roger Pirates, CB26-039.

- Team members and roles: TODO (names and one line each).
- **Ask 1:** an introduction to 3 placement officers and 5 small employers for a pilot.
- **Ask 2:** native speakers to review our Hindi and Kannada items and answers.
- **Ask 3:** mentorship on taking a college licence to market.

**Visual:** team photos with roles; three ask cards.

**Speaker note:** keep it short; name the one ask that matters most to you on the day.

---

## Closing line

**"Asha's work was always real. HireUp makes it visible, verifiable and hireable."**

**Visual:** the verify page again, green, with the QR.
