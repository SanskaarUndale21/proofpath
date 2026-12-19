// Skill levels with WHY: tap a skill to see evidence, ability band and quoted lines. Owner: P4.
import { useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, store } from '../api'
import { LangCtx, useT } from '../i18n'
import { Icon, Meter, LevelPill, Spark, Empty, PageSkeleton } from '../ui'

const LOCALE = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }

export default function Results() {
  const t = useT(), { lang } = useContext(LangCtx), me = store.get('learner')
  const [p, setP] = useState(() => store.get('profile'))
  const [open, setOpen] = useState(null)
  useEffect(() => { if (me) api.profile(me.learner_id).then(x => { setP(x); store.set('profile', x) }).catch(() => {}) }, []) // eslint-disable-line
  const skills = useMemo(() => [...(p?.skills || [])].sort((a, b) => b.level - a.level), [p])
  if (!p) return me ? <PageSkeleton /> : <Empty icon="target" title={t('noSession')}><Link className="btn" to="/onboard">{t('start')}</Link></Empty>

  const proven = skills.filter(s => s.level > 0)
  const avg = skills.length ? (skills.reduce((a, s) => a + s.level, 0) / skills.length).toFixed(1) : '0'
  const hist = (p.history || []).map(h => Object.values(h.levels).reduce((a, b) => a + b, 0))
  const fmt = d => { try { return new Date(d).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short' }) } catch { return '' } }

  return (
    <div className="page-in">
      <div className="page-head"><span className="eyebrow">3 / 4</span><h1 style={{ marginTop: 8 }}>{t('results')}{p.display_name ? `, ${p.display_name}` : ''}</h1><p>{t('resultsSub')}</p></div>

      <div className="summary" aria-label="summary">
        <div className="stat"><b>{proven.length}</b><span>{t('skillsProven')}</span></div>
        <div className="stat"><b>{avg}</b><span>{t('avgLevel')}</span></div>
        <div className="stat"><b>{skills[0]?.level ?? 0}</b><span>{t('topSkill')}</span><span className="tiny" style={{ display: 'block', fontWeight: 700 }}>{skills[0]?.skill}</span></div>
      </div>

      {hist.length > 1 && <div className="card" style={{ marginBottom: 12 }}><div className="row between small"><b>{t('history')}</b><span className="badge ok"><Icon n="trend" />{hist[hist.length - 1] - hist[0] >= 0 ? '+' : ''}{hist[hist.length - 1] - hist[0]}</span></div><Spark values={hist} label={t('history')} /></div>}

      <div className="stack">
        {skills.map((s, idx) => {
          const isOpen = open === s.skill_id
          return (
            <div className={'card skill' + (isOpen ? ' open' : '')} key={s.skill_id} style={{ animation: `rise .45s ${Math.min(idx, 8) * 50}ms var(--ease) both` }}>
              <button className="skill-btn" aria-expanded={isOpen} aria-controls={'b-' + s.skill_id} onClick={() => setOpen(isOpen ? null : s.skill_id)}>
                <LevelPill level={s.level} />
                <span><span className="name">{s.skill}</span><span className="lvname" style={{ display: 'block' }}>{t('lvl' + s.level)} · {t('confidence')}: {t({ high: 'cHigh', medium: 'cMedium', low: 'cLow' }[s.confidence] || 'cLow')}</span><span style={{ display: 'block', marginTop: 8 }}><Meter level={s.level} /></span></span>
                <Icon n="chev" className="chev" />
              </button>
              <div className="skill-body" id={'b-' + s.skill_id}><div><div className="skill-body-in">
                <div className="eyebrow">{t('why')}</div>
                <p className="small muted" style={{ marginTop: 6 }}>{t('lvl' + s.level + 'd')}</p>
                {s.summary && <p className="small" style={{ marginTop: 8 }}><b>{s.summary}</b></p>}
                {s.why?.map((e, i) => (
                  <div className="evid" key={i}>
                    <div className="src"><span className={'badge ' + (e.source === 'task' ? 'tan' : e.source === 'items' ? 'ok' : '')}>{t(e.source === 'task' ? 'writing' : e.source === 'items' ? 'items' : 'seed')}</span><LevelPill level={e.level} size="sm" />{e.at && <span className="tiny muted">{fmt(e.at)}</span>}</div>
                    <div className="small">{e.detail}</div>
                    {e.quotes?.map(q => <div className="quote" key={q}>“{q}”</div>)}
                  </div>
                ))}
                {!s.why?.some(e => e.quotes?.length) && <p className="tiny muted" style={{ marginTop: 12 }}>{t('noQuotes')}</p>}
              </div></div></div>
            </div>
          )
        })}
      </div>

      <div className="sticky-cta no-print">
        <Link className="btn block" to="/roadmap"><Icon n="book" />{t('roadmap')}</Link>
        <Link className="btn block tan" to="/credential"><Icon n="award" />{t('getCred')}</Link>
      </div>
    </div>
  )
}
