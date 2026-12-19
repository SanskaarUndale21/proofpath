'use client'
// How ProofPath works. Opens once on first visit per role; the help button reopens it.
import { useEffect, useState } from 'react'
import { Icon, LevelDots, Sheet } from './ui'

const STEPS = {
  learner: [
    { icon: 'bolt', t: 'Prove what you can do', b: 'A 10 minute challenge: build code from blocks, find a bug, explain a fix in your own words. Any language. It gets harder when you get it right, so nobody is stuck on questions that are too easy or too hard.' },
    { icon: 'eye', t: 'See your level and why', b: 'Every skill gets a level from 0 to 4. Tap any skill to see the exact answer it came from. The ring on a dot shows the level the job needs.', legend: true },
    { icon: 'path', t: 'Learn only your gaps', b: 'Path builds a week-by-week plan for your target job, short lessons and visual labs, sized to the hours you have. Skills you already proved are skipped.' },
    { icon: 'again', t: 'Re-prove in 3 minutes', b: 'After a lesson, a short check updates your level while it is fresh. Home always shows the one next step that moves you closest to job ready.' },
    { icon: 'shield', t: 'Share proof employers trust', b: 'Your credential is digitally signed and lists the evidence behind each level. An employer scans the QR and checks it in seconds, even offline. Nobody can edit it, including us.' },
  ],
  recruiter: [
    { icon: 'search', t: 'Describe the job in plain words', b: 'Write it like you would tell a friend: "support associate, calm with customers, Kannada". We turn it into the skills and levels it needs.' },
    { icon: 'people', t: 'See who can actually do it', b: 'Candidates are ranked only by proven skill level and language. Names, colleges, marks and gender stay hidden until you decide.' },
    { icon: 'eye', t: 'Open the evidence', b: 'Every level opens to the answer behind it, interview transcripts and integrity signals. Credentials are signature-checked when the page opens.' },
    { icon: 'tick', t: 'Decide with a reason', b: 'Shortlist, invite or pass, and pick the skills that drove it. The learner gets that as feedback, and it goes to the top of their plan.' },
  ],
}

export default function Guide({ role }) {
  const steps = STEPS[role] || STEPS.learner
  const key = 'pp_guide_' + role
  const [open, setOpen] = useState(false), [i, setI] = useState(0)
  useEffect(() => { if (!localStorage.getItem(key)) setOpen(true) }, [key])
  const close = () => { localStorage.setItem(key, '1'); setOpen(false); setI(0) }
  const s = steps[i]
  return (
    <>
      <button className="iconbtn" onClick={() => setOpen(true)} aria-label="How ProofPath works" title="How it works"><Icon n="help" size={18} /></button>
      <Sheet open={open} onClose={close} title="How ProofPath works">
        <div className="guide">
          <div className="guide-steps" aria-hidden="true">{steps.map((_, k) => <i key={k} className={k <= i ? 'on' : ''} />)}</div>
          <div className="guide-ic"><Icon n={s.icon} size={28} /></div>
          <p className="guide-n">Step {i + 1} of {steps.length}</p>
          <h2>{s.t}</h2>
          <p className="guide-b">{s.b}</p>
          {s.legend && <div className="guide-legend">
            <span><LevelDots level={1} need={3} /> level 1, job needs 3</span>
            <span><LevelDots level={3} need={3} /> level 3, requirement met</span>
          </div>}
        </div>
        <div className="sheet-actions">
          {i > 0 ? <button className="btn ghost" onClick={() => setI(i - 1)}>Back</button> : <button className="btn ghost" onClick={close}>Skip</button>}
          {i < steps.length - 1 ? <button className="btn" onClick={() => setI(i + 1)}>Next</button> : <button className="btn" onClick={close}>Get started</button>}
        </div>
      </Sheet>
    </>
  )
}
