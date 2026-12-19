'use client'
// Every level with its evidence: explainable scoring.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Lvl, NeedMeter } from '@/components/Viz'

const SRC = { items: 'Adaptive tasks', task: 'Written answer', interview: 'AI interview', seed: 'Earlier attempts' }
const LEVEL = ['None', 'Beginner', 'Working', 'Strong', 'Advanced']

export default function Results() {
  const t = useT()
  const { user } = useAuth()
  const [p, setP] = useState(null), [fb, setFb] = useState(null), [open, setOpen] = useState(null)
  useEffect(() => { api.profile(user.learner_id).then(setP); api.feedback(user.learner_id).then(setFb) }, [])
  if (!p || !fb) return <p className="muted">{t('loading')}</p>
  const need = Object.fromEntries(fb.skills.map(s => [s.skill_id, s]))
  return (
    <>
      <div className="kicker">{t('results')}</div>
      <h1>{fb.headline}</h1>
      <p className="muted">Levels use the kit scale: 0 None, 1 Beginner, 2 Working, 3 Strong, 4 Advanced. A level needs observed work, never a claim. Recall-only questions can prove at most level 2.</p>
      {p.integrity?.answers > 0 && <div className="card">
        <div className="kicker">Integrity</div>
        <div className="row">
          <span className="tag">{p.integrity.answers} answers</span>
          <span className={'tag ' + (p.integrity.fast_correct ? 'bad' : 'ok')}>{p.integrity.fast_correct} very fast correct</span>
          <span className={'tag ' + (p.integrity.pasted ? 'bad' : 'ok')}>{p.integrity.pasted} pasted</span>
          <span className={'tag ' + (p.integrity.tab_switches ? 'bad' : 'ok')}>{p.integrity.tab_switches} tab switches</span>
        </div>
        <div className="note">{p.integrity.note}</div>
      </div>}
      {p.skills.map(s => (
        <div className={'card' + (open === s.skill_id ? ' hot' : '')} key={s.skill_id}>
          <div className="spread" style={{ cursor: 'pointer' }} onClick={() => setOpen(open === s.skill_id ? null : s.skill_id)}>
            <div><b>{s.skill}</b> <span className="muted">· {LEVEL[s.level]} · confidence {s.confidence}</span></div>
            <Lvl v={s.level} />
          </div>
          <div style={{ margin: '8px 0' }}><NeedMeter have={s.level} need={need[s.skill_id]?.need} /></div>
          <div className="muted">{t('why')} ▾</div>
          {open === s.skill_id && <div style={{ marginTop: 10 }}>
            {s.why.map((e, i) => (
              <div key={i} style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}>
                <div className="spread"><span className="tag ac">{SRC[e.source] || e.source}</span><span>gave level <Lvl v={e.level} /></span></div>
                <p style={{ margin: '6px 0' }}>{e.detail}</p>
                {e.quotes.map(q => <div key={q} className="quote">"{q}"</div>)}
                <div className="note">{e.at?.slice(0, 10)}</div>
              </div>
            ))}
            <div className="note">Combined rule: if sources agree within 1 level, take the higher; if they disagree more, take the lower and mark low confidence.</div>
            {need[s.skill_id]?.tips?.map(x => <div key={x} className="muted">→ {x}</div>)}
          </div>}
        </div>
      ))}
      <div className="row"><Link className="btn" href="/l/map">{t('map')} →</Link><Link className="btn ghost" href="/l/credential">{t('credential')}</Link></div>
    </>
  )
}
