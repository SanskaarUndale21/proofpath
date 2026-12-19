'use client'
// Learner Home: one next step, progress toward the job, skills, recent proof, recruiter signals, credential.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import NextStep from '@/components/NextStep'
import { Ring } from '@/components/Viz'
import { Empty, Icon, SkelCard, SkillChip, useUI } from '@/components/ui'

const SRC = { items: 'bolt', task: 'book', interview: 'mic' }

export default function Home() {
  const t = useT()
  const { user } = useAuth()
  const { openSkill } = useUI()
  const [h, setH] = useState(null), [err, setErr] = useState(false)
  const load = () => { setErr(false); api.home(user.learner_id).then(setH).catch(() => setErr(true)) }
  useEffect(load, [user.learner_id])
  if (err) return <Empty title="Can't reach ProofPath" body="Check your connection." action={<button className="btn" onClick={load}>Retry</button>} />
  if (!h) return <><SkelCard /><SkelCard /><SkelCard /></>
  const s = h.streak
  return (
    <>
      <div className="hello">
        <div style={{ flex: 1 }}><div className="kicker">{h.learner.role}</div><h1>{h.learner.name}</h1></div>
        {s.days > 0 && <span className="streakpill"><Icon n="flame" size={16} />{t('streak', { n: s.days })}</span>}
      </div>

      <NextStep n={h.next} alt={h.next.kind !== 'challenge' && <Link className="alt" href="/l/prove">{t('or')} {t('proveTitle').toLowerCase()}</Link>} />

      <div className="card progress">
        <Ring pct={h.ready_pct} size={92} />
        <div style={{ flex: 1 }}>
          <b>{t('skillsMet', { met: h.met, total: h.total })}</b>
          <div className="muted" style={{ fontSize: 13 }}>{t('readyFor')} {h.learner.role}</div>
          <div className="row" style={{ marginTop: 8, gap: 8 }}>
            <span className="wdots">{s.active_days.map((d, i) => <i key={i} className={d ? 'on' : ''} />)}</span>
            <span className="note" style={{ fontSize: 11 }}>{s.week_minutes}/{s.goal_minutes} {t('min')} {t('thisWeek')}</span>
          </div>
        </div>
      </div>

      <div className="sec"><h3>{t('yourSkills')}</h3><Link href="/l/path">{t('tPath')}</Link></div>
      <div className="hscroll">{h.skills.map(x => <SkillChip key={x.skill_id} s={x} onOpen={openSkill} />)}</div>

      {h.signals.length > 0 && <>
        <div className="sec"><h3>{t('signals')}</h3></div>
        {h.signals.map((g, i) => (
          <div key={i} className="card" style={{ margin: '8px 0' }}>
            <div className="spread"><b>{g.org}</b><span className={'tag ' + (g.decision === 'not_now' ? 'bad' : 'ok')}>{g.decision.replace('_', ' ')}</span></div>
            {g.note && <div className="quote">{g.note}</div>}
            {g.reasons.map((r, ri) => <button key={r.skill_id + ri} className="linkrow" onClick={() => openSkill(r.skill_id)}>
              <span>{r.skill} <span className="tag ac">{t('addedToPlan')}</span></span><Icon n="arrow" size={16} /></button>)}
          </div>
        ))}
      </>}

      {h.recent.length > 0 && <>
        <div className="sec"><h3>{t('recentProof')}</h3><Link href="/l/proof">{t('tProof')}</Link></div>
        {h.recent.map((e, i) => (
          <button key={i} className="event" onClick={() => openSkill(e.skill_id)}>
            <span className="ic"><Icon n={SRC[e.source] || 'check'} size={18} /></span>
            <span style={{ flex: 1 }}>{e.skill} <span className="lvl" style={{ marginLeft: 6 }}>{e.level}</span><div className="sub">{e.source}, {e.at.slice(0, 10)}</div></span>
          </button>
        ))}
      </>}

      <div className="sec"><h3>{t('credential')}</h3></div>
      <Link href="/l/proof" className="card" style={{ display: 'flex', gap: 12, alignItems: 'center', color: 'inherit', textDecoration: 'none' }}>
        <span className="ic" style={{ color: h.credential ? 'var(--ok)' : 'var(--dim)' }}><Icon n="shield" size={28} /></span>
        <span style={{ flex: 1 }}>
          <b>{h.credential ? t('credSigned', { date: h.credential.issued_at.slice(0, 10) }) : t('credNone')}</b>
          {h.credential?.stale && <div className="ac-t" style={{ fontSize: 13 }}>{t('improvedSince', { n: h.credential.improved.length })}</div>}
        </span>
        <Icon n="arrow" size={18} />
      </Link>
    </>
  )
}
