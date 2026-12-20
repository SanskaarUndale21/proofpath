'use client'
// Not selected this time: the reason in plain words, what went well, each gap (proven level vs needed level), a short
// learning path for exactly those gaps, and when to apply again. Props: { feedback, job, reapply, onReapply }
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon, LevelDots } from '@/components/ui'
import './apps.css'

export default function FeedbackCard({ feedback: f, job, reapply, onReapply }) {
  const t = useT()
  if (!f) return null
  const st = f.strengths || {}
  const mins = (f.path || []).reduce((a, p) => a + (p.minutes || 0), 0)
  return (
    <section className="card pcl-card" id="feedback">
      <h3>{t('ma.fb.title')}</h3>
      <p className="pcl-reason"><b>{t('ma.fb.why')}</b> {t('ma.reason.' + f.reason_code)}</p>
      {f.note && <p className="quote">{f.note} <small className="muted">{job.org}</small></p>}

      {(st.skills?.length > 0 || st.interview != null || st.project) && <>
        <h4>{t('ma.fb.well')}</h4>
        <ul className="pcl-list ok">
          {(st.skills || []).map(s => <li key={s.skill_id}><Icon n="check" size={15} /> {t('ma.fb.met', { skill: s.name, level: s.level })}</li>)}
          {st.interview != null && <li><Icon n="mic" size={15} /> {t('ma.fb.iv', { n: st.interview })}</li>}
          {st.project && <li><Icon n="star" size={15} /> {t('ma.fb.project', { n: st.project.score })}</li>}
        </ul></>}

      {f.gaps?.length > 0 && <>
        <h4>{t('ma.fb.gaps')}</h4>
        <div className="pcl-gaps">{f.gaps.map(g => <div key={g.skill_id} className="pcl-gap">
          <div className="spread"><b>{g.name}</b>{g.must && <span className="tag bad">{t('ma.fb.must')}</span>}</div>
          <LevelDots level={g.have} need={g.need} />
          <small className="muted">{g.proven ? t('ma.fb.gap', { have: g.have, need: g.need }) : t('ma.fb.gapNone', { need: g.need })}</small>
          <Link className="btn ghost sm" href={`/l/challenge?skill=${g.skill_id}`}><Icon n="bolt" size={15} /> {t('ma.fb.prove', { skill: g.name })}</Link>
        </div>)}</div></>}

      {f.path?.length > 0 && <>
        <h4>{t('ma.fb.path', { n: f.path.length, m: mins })}</h4>
        <ol className="pcl-path">{f.path.map(p => <li key={p.resource_id + '-' + p.week}>
          <span>{p.title}</span><small className="muted">{p.skill}, {t('ma.fb.mins', { n: p.minutes })}{p.data_use ? ', ' + t.p(p.data_use) : ''}</small></li>)}</ol>
        <Link className="btn block" href="/l/path"><Icon n="path" size={17} /> {t('ma.fb.openPath')}</Link>
        <p className="note">{t('ma.fb.pinned')}</p></>}

      {f.reapply_when?.length > 0 && <p className="pcl-reapply"><Icon n="again" size={16} /> {t('ma.fb.reapplyWhen', { skills: f.reapply_when.map(r => `${r.name} ${r.level}`).join(', ') })}</p>}
      {reapply && (reapply.ok ? <button className="btn ghost block" onClick={onReapply}><Icon n="again" size={16} /> {t('ma.act.reapply')}</button>
        : <p className="note">{reapply.why === 'closed' ? t('ma.fb.closed') : t('ma.fb.wait', { n: reapply.days })}</p>)}
    </section>
  )
}
