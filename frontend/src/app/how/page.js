// How ProofPath meets the brief: every requirement, how it works, where to see it, and why we chose it.
import Link from 'next/link'

export const metadata = { title: 'How it works | ProofPath' }

const ROWS = [
  {
    need: 'Assess with an adaptive challenge that reveals skill, not memory',
    how: 'Interactive tasks by default: build a circuit or model on the canvas, put a process flow in order, predict a value then run it, find and fix a fault, explain out loud. Difficulty moves up after a success and down after a miss, and stops once the level is certain. Multiple choice only if the learner picks it.',
    see: [['/l/challenge', 'Take a challenge'], ['/l/interview', 'Adaptive AI interview']],
    why: 'Doing the task shows ability; recalling a fact does not. Adaptive selection needs fewer tasks on a slow phone.',
  },
  {
    need: 'English and at least one Indian language',
    how: 'The whole app, tasks, interview voice and captions run in English, Hindi and Kannada. Voice answers are transcribed and scored on meaning, never on accent or grammar.',
    see: [['/l/me', 'Switch language']],
    why: 'Learners explain best in the language they think in.',
  },
  {
    need: 'Map the gap to a chosen job role',
    how: 'Proven levels are compared with the role\'s required levels from a skill graph with prerequisites. Each skill shows ready, almost, gap or not tested yet, with the reason.',
    see: [['/l/path', 'Your gap and path']],
    why: 'A skill graph puts foundations first, so the plan is learnable in order.',
  },
  {
    need: 'Week by week roadmap of free resources',
    how: 'The roadmap packs skills into weeks by the hours you have, picks checked free resources in your language first, prefers low data on patchy connections, and ends each week with a proof checkpoint.',
    see: [['/l/path', 'Open the roadmap']],
    why: 'Every link was checked to open and be free; a plan you can follow beats a long list.',
  },
  {
    need: 'Tamper resistant proof an employer verifies in seconds',
    how: 'Levels are signed with Ed25519 into a credential with a QR and a 9 digit code. The verify page checks the signature on the device and on the server, expiry, revocation, evidence fingerprints and the chain to earlier credentials. Change one level and it fails.',
    see: [['/l/proof', 'Your credential'], ['/verify', 'Verify a code']],
    why: 'Public key signatures need no trust in us to check, and the 9 digit code works when scanning is not possible.',
  },
  {
    need: 'Independent of college name or marks',
    how: 'The credential schema refuses college, marks, gender or tier fields. Recruiters search and rank by proven skill, blind first, and see names only after shortlisting.',
    see: [['/r', 'Recruiter search'], ['/fairness', 'Fairness report']],
    why: 'What a person can do should decide the first screen.',
  },
  {
    need: 'Recruiters or institutions discover learners by proven ability',
    how: 'Recruiters post jobs; applicants are screened by proof (skills, verified projects and certificates, interview) instead of resume keywords, with the keyword score shown only for contrast. Placement cells see their cohort\'s readiness.',
    see: [['/r/feed', 'Post a job'], ['/r/jobs', 'Applicants ranked by proof']],
    why: 'Keyword filters reward stuffed resumes; proof rewards ability.',
  },
  {
    need: 'Show how a profile grows over time',
    how: 'Each new credential links to the previous one, so the growth chart cannot be rewritten. Learners and recruiters see level totals and what changed on each date.',
    see: [['/l/proof', 'Growth on your proof page']],
    why: 'A chain of signed snapshots is history nobody can quietly edit.',
  },
  {
    need: 'Explainable scoring',
    how: 'Every level lists the evidence behind it: which tasks, the rubric lines met or missed, quotes from the answer, and the interviewer\'s reason for each follow up. Project and certificate checks name who checked (GitHub, issuer site, live check, AI reading).',
    see: [['/l/proof', 'Tap any skill for why'], ['/l/resume', 'Project and certificate checks']],
    why: 'A level nobody can explain is a level nobody should trust.',
  },
  {
    need: 'Designed against cheating',
    how: 'Numbers change per session, paste is blocked, tab switches and pasted text are noted, the interview watches for a second face on the device only, projects are checked for own commits and one shot uploads, certificates for editing and reuse across accounts. Nothing fails a person automatically; a human sees the note.',
    see: [['/l/interview', 'Interview rules']],
    why: 'Flags with reasons are fairer than silent rejection.',
  },
  {
    need: 'Bias and fairness',
    how: 'Blind screening, no identity fields, accent never scored, a public rubric, and a fairness report that tests whether tasks behave differently for groups of equal ability.',
    see: [['/fairness', 'Fairness report']],
    why: 'Fairness has to be measured, not only promised.',
  },
  {
    need: 'Works on low end phones and patchy data',
    how: 'Installable app with offline pages and cached data, low data resources first, typing instead of voice on 2G, the video interviewer can be switched off, and the 3D landing falls back to a still image.',
    see: [['/l', 'Open the learner app']],
    why: 'Most learners we design for share one phone on a prepaid plan.',
  },
]

export default function How() {
  return (
    <main className="narrow" style={{ paddingBottom: 60 }}>
      <Link href="/" className="muted">ProofPath</Link>
      <h1 style={{ marginTop: 8 }}>How it works, point by point.</h1>
      <p className="muted">Each part of the brief, how ProofPath does it, where you can try it, and why we chose that way. Demo data only; no real personal data.</p>
      {ROWS.map((r, i) => (
        <section key={r.need} className="card" style={{ marginTop: 14 }}>
          <div className="kicker">{i + 1} of {ROWS.length}</div>
          <h2 style={{ margin: '4px 0 6px' }}>{r.need}</h2>
          <p style={{ margin: '0 0 8px' }}>{r.how}</p>
          <p className="note" style={{ margin: '0 0 10px' }}><b>Why this way:</b> {r.why}</p>
          <div className="row">{r.see.map(([href, label]) => <Link key={href + label} className="btn ghost sm" href={href}>{label}</Link>)}</div>
        </section>
      ))}
    </main>
  )
}
