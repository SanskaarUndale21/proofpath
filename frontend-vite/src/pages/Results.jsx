// Skill levels with WHY: tap a skill to see evidence, ability band and quoted lines. Owner: P4.
import { useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import { api, store } from '../api'
import { LangCtx, useT } from '../i18n'
import { Icon, Meter, LevelPill, Spark, Empty, PageSkeleton } from '../ui'
import { m, Reveal, EASE } from '../motion'

const LOCALE = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }

function BigRing({ value, label }) {
  const r = 78, c = 2 * Math.PI * r, [v, setV] = useState(0)
  useEffect(() => { const id = setTimeout(() => setV(value), 150); return () => clearTimeout(id) }, [value])
  return (
    <div className="big-ring" role="img" aria-label={`${label} ${value}%`}>
      <svg viewBox="0 0 180 180"><circle className="bg" cx="90" cy="90" r={r} /><circle className="fg" cx="90" cy="90" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} /></svg>
      <b><span>{(value / 25).toFixed(1)}<small>{label}</small></span></b>
    </div>
  )
}

export default function Results() {
  const t = useT(), { lang } = useContext(LangCtx), me = store.get('learner')
  const [p, setP] = useState(() => store.get('profile'))
  const [open, setOpen] = useState(null)
  useEffect(() => { if (me) api.profile(me.learner_id).then(x => { setP(x); store.set('profile', x) }).catch(() => {}) }, []) // eslint-disable-line
  const skills = useMemo(() => [...(p?.skills || [])].sort((a, b) => b.level - a.level), [p])
  useEffect(() => { if (skills[0] && open === null) setOpen(skills[0].skill_id) }, [skills]) // eslint-disable-line
  if (!p) return <div className="wrap page">{me ? <PageSkeleton /> : <Empty icon="target" title={t('noSession')}><Link className="btn" to="/onboard">{t('start')}</Link></Empty>}</div>

  const proven = skills.filter(s => s.level > 0)
  const avg = skills.length ? skills.reduce((a, s) => a + s.level, 0) / skills.length : 0
  const hist = (p.history || []).map(h => Object.values(h.levels).reduce((a, b) => a + b, 0))
  const fmt = d => { try { return new Date(d).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short' }) } catch { return '' } }

  return (
    <div className="wrap page">
      <div className="page-head"><span className="eyebrow">{t('stepLabel')} 3 / 4</span><h1>{t('results')}{p.display_name ? `, ${p.display_name}` : ''}</h1><p>{t('resultsSub')}</p></div>
      <div className="split">
        <Reveal className="stick" y={20}>
          <div className="card dark">
            <BigRing value={Math.round((avg / 4) * 100)} label={t('overall')} />
            <div className="side-stats">
              <div><b>{proven.length}</b><span>{t('skillsProven')}</span></div>
              <div><b>{skills[0]?.level ?? 0}</b><span>{t('topSkill')}: {skills[0]?.skill}</span></div>
            </div>
            {hist.length > 1 && <div style={{ marginTop: 18 }}><div className="row between small"><b>{t('history')}</b><span className="badge" style={{ background: 'rgba(254,250,224,.14)', color: '#FEFAE0', border: 0 }}><Icon n="trend" />{hist[hist.length - 1] - hist[0] >= 0 ? '+' : ''}{hist[hist.length - 1] - hist[0]}</span></div><Spark values={hist} label={t('history')} /></div>}
            <div className="cta-stack no-print">
              <Link className="btn block light" to="/roadmap"><Icon n="book" />{t('roadmap')}</Link>
              <Link className="btn block tan" to="/credential"><Icon n="award" />{t('getCred')}</Link>
            </div>
          </div>
        </Reveal>

        <div className="stack">
          {skills.map((s, idx) => {
            const isOpen = open === s.skill_id
            return (
              <m.div className={'card skill' + (isOpen ? ' open' : '')} key={s.skill_id} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(idx, 8) * .06, duration: .5, ease: EASE }}>
                <button className="skill-btn" aria-expanded={isOpen} aria-controls={'b-' + s.skill_id} onClick={() => setOpen(isOpen ? null : s.skill_id)}>
                  <LevelPill level={s.level} />
                  <span><span className="name">{s.skill}</span><span className="lvname" style={{ display: 'block' }}>{t('lvl' + s.level)} · {t('confidence')}: {t({ high: 'cHigh', medium: 'cMedium', low: 'cLow' }[s.confidence] || 'cLow')}</span><span style={{ display: 'block', marginTop: 10 }}><Meter level={s.level} /></span></span>
                  <Icon n="chev" className="chev" />
                </button>
                <AnimatePresence initial={false}>{isOpen && (
                  <m.div id={'b-' + s.skill_id} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: .4, ease: EASE }} style={{ overflow: 'hidden' }}>
                    <div className="skill-body-in">
                      <div className="eyebrow">{t('why')}</div>
                      <p className="small muted" style={{ marginTop: 10 }}>{t('lvl' + s.level + 'd')}</p>
                      {s.summary && <p className="small" style={{ marginTop: 8 }}><b>{s.summary}</b></p>}
                      {s.why?.map((e, i) => (
                        <div className="evid" key={i}>
                          <div className="src"><span className={'badge ' + (e.source === 'task' ? 'tan' : e.source === 'items' ? 'ok' : '')}>{t(e.source === 'task' ? 'writing' : e.source === 'items' ? 'items' : 'seed')}</span><LevelPill level={e.level} size="sm" />{e.at && <span className="tiny muted">{fmt(e.at)}</span>}</div>
                          <div className="small">{e.detail}</div>
                          {e.quotes?.map(q => <div className="quote" key={q}>“{q}”</div>)}
                        </div>
                      ))}
                      {!s.why?.some(e => e.quotes?.length) && <p className="tiny muted" style={{ marginTop: 14 }}>{t('noQuotes')}</p>}
                    </div>
                  </m.div>)}</AnimatePresence>
              </m.div>
            )
          })}
        </div>
      </div>
      <div className="m-cta no-print"><Link className="btn block" to="/roadmap"><Icon n="book" />{t('roadmap')}</Link><Link className="btn block tan" to="/credential"><Icon n="award" />{t('getCred')}</Link></div>
    </div>
  )
}
