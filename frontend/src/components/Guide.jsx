'use client'
// How ProofPath works. Opens once on first visit per role; the help button reopens it.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon, LevelDots, Sheet } from './ui'

// t and b are i18n keys (guide.*)
const STEPS = {
  learner: [
    { icon: 'bolt', t: 'guide.l1t', b: 'guide.l1b' },
    { icon: 'eye', t: 'guide.l2t', b: 'guide.l2b', legend: true },
    { icon: 'path', t: 'guide.l3t', b: 'guide.l3b' },
    { icon: 'again', t: 'guide.l4t', b: 'guide.l4b' },
    { icon: 'shield', t: 'guide.l5t', b: 'guide.l5b' },
  ],
  // recruiter steps follow the one flow: Home -> Jobs -> applicant -> decision (rt.guide.* in lib/i18n/r_team.js)
  recruiter: [
    { icon: 'home', t: 'rt.guide.1t', b: 'rt.guide.1b' },
    { icon: 'brief', t: 'rt.guide.2t', b: 'rt.guide.2b' },
    { icon: 'eye', t: 'rt.guide.3t', b: 'rt.guide.3b' },
    { icon: 'list', t: 'rt.guide.4t', b: 'rt.guide.4b' },
    { icon: 'send', t: 'rt.guide.5t', b: 'rt.guide.5b' },
  ],
}

export default function Guide({ role }) {
  const tr = useT()
  const steps = STEPS[role] || STEPS.learner
  const key = 'pp_guide_' + role
  const [open, setOpen] = useState(false), [i, setI] = useState(0)
  useEffect(() => { if (!localStorage.getItem(key)) setOpen(true) }, [key])
  const close = () => { localStorage.setItem(key, '1'); setOpen(false); setI(0) }
  const s = steps[i]
  return (
    <>
      <button className="iconbtn" onClick={() => setOpen(true)} aria-label={tr('guide.title')} title={tr('guide.short')}><Icon n="help" size={18} /></button>
      <Sheet open={open} onClose={close} title={tr('guide.title')}>
        <div className="guide">
          <div className="guide-steps" aria-hidden="true">{steps.map((_, k) => <i key={k} className={k <= i ? 'on' : ''} />)}</div>
          <div className="guide-ic"><Icon n={s.icon} size={28} /></div>
          <p className="guide-n">{tr('guide.stepOf', { a: i + 1, b: steps.length })}</p>
          <h2>{tr(s.t)}</h2>
          <p className="guide-b">{tr(s.b)}</p>
          {s.legend && <div className="guide-legend">
            <span><LevelDots level={1} need={3} /> {tr('guide.lg1')}</span>
            <span><LevelDots level={3} need={3} /> {tr('guide.lg2')}</span>
          </div>}
        </div>
        <div className="sheet-actions">
          {i > 0 ? <button className="btn ghost" onClick={() => setI(i - 1)}>{tr('back')}</button> : <button className="btn ghost" onClick={close}>{tr('guide.skip')}</button>}
          {i < steps.length - 1 ? <button className="btn" onClick={() => setI(i + 1)}>{tr('next')}</button> : <button className="btn" onClick={close}>{tr('guide.start')}</button>}
        </div>
      </Sheet>
    </>
  )
}
