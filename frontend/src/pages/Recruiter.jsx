// Blind search by proven ability. Owner: P4 (ranking by P2).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import { api } from '../api'
import { useT } from '../i18n'
import { Icon, LevelPill, Meter, ScoreRing, Spark, ErrorBox, Empty, Skeleton, useAsync } from '../ui'
import { m, Reveal, EASE } from '../motion'

export default function Recruiter() {
  const t = useT()
  const init = useAsync(async () => { const [qs, meta] = await Promise.all([api.queries(), api.meta()]); return { qs, meta } }, [])
  const [need, setNeed] = useState(''), [active, setActive] = useState(null), [blind, setBlind] = useState(true)
  const [res, setRes] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(null), [open, setOpen] = useState(null)
  const name = id => init.data?.meta.skills.find(s => s.id === id)?.name || id

  async function go(text = need, b = blind) {
    if (!text.trim()) return
    setNeed(text); setBusy(true); setErr(null); setOpen(null)
    try { setRes(await api.search({ need_text: text, blind: b, limit: 10 })) } catch (e) { setErr(e) } finally { setBusy(false) }
  }
  const want = id => res?.parsed.skills.find(s => s.skill_id === id)?.min_level

  return (
    <div className="wrap page">
      <div className="page-head"><span className="eyebrow">{t('recruiter')}</span><h1>{t('recTitle')}</h1><p>{t('recSub')}</p></div>
      <div className="split">
        <Reveal className="stick" y={20}>
          <div className="card stack">
            <div><div className="label">{t('sample')}</div>
              <div className="row wrap" style={{ gap: 8 }}>
                {init.loading && <Skeleton h={40} w={220} />}
                {init.data?.qs.map(q => <button key={q.query_id} className="chip" aria-pressed={active === q.query_id} title={q.need} onClick={() => { setActive(q.query_id); go(q.need) }}>{q.query_id}</button>)}
              </div>
              {active && <p className="small muted" style={{ marginTop: 10 }}>{init.data.qs.find(q => q.query_id === active)?.need}</p>}</div>
            <form onSubmit={e => { e.preventDefault(); setActive(null); go() }} className="stack">
              <label className="sr" htmlFor="need">{t('recTitle')}</label>
              <textarea id="need" style={{ minHeight: 120 }} value={need} placeholder={t('needPh')} onChange={e => { setNeed(e.target.value); setActive(null) }} />
              <div className="row between">
                <div className="row"><button type="button" className="toggle" role="switch" aria-checked={blind} aria-label={t('blind')} onClick={() => { setBlind(!blind); res && go(need, !blind) }} />
                  <span><b className="small">{t('blind')}</b><span className="tiny muted" style={{ display: 'block' }}>{t('blindD')}</span></span></div>
              </div>
              <button className="btn block" disabled={!need.trim() || busy}>{busy ? <span className="spin" /> : <Icon n="search" />}{t('search')}</button>
            </form>
          </div>
        </Reveal>

        <div aria-live="polite">
          {init.error && <ErrorBox error={init.error} onRetry={init.reload} />}
          {err && <ErrorBox error={err} onRetry={() => go()} />}
          {busy && !res && <div className="cand-grid"><Skeleton h={190} /><Skeleton h={190} /></div>}
          {!res && !busy && !err && <Empty icon="search" title={t('noResults')} />}
          {res && <>
            <div className="row wrap" style={{ marginBottom: 16 }}>
              <span className="label" style={{ margin: 0 }}>{t('lookingFor')}</span>
              {res.parsed.skills.map(s => <span className="badge ok" key={s.skill_id}>{name(s.skill_id)} · {s.min_level}+</span>)}
              {res.parsed.languages.map(l => <span className="badge tan" key={l}>{l}</span>)}
              {!res.parsed.skills.length && <span className="small muted">{t('nothingParsed')}</span>}
            </div>
            {res.results.length === 0 && <Empty icon="search" title={t('noResults')} />}
            <div className="cand-grid">
              {res.results.map((c, idx) => {
                const isOpen = open === c.learner_id
                return (
                  <m.div className="card" key={c.learner_id} initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * .06, duration: .5, ease: EASE }} whileHover={{ y: -3 }}>
                    <div className="cand">
                      <div className="avatar" aria-hidden="true">{c.alias.replace(/\D/g, '') || idx + 1}</div>
                      <div><b style={{ fontSize: 17 }}>{c.display_name || c.alias}</b>
                        <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
                          {c.languages.map(l => <span className="badge" key={l}>{l}</span>)}
                          {c.growth > 0 ? <span className="badge ok"><Icon n="trend" />+{c.growth} {t('levelUp')}</span> : <span className="badge">{t('steady')}</span>}
                        </div></div>
                      <ScoreRing pct={Math.round(c.match * 100)} />
                    </div>
                    {c.skills.map(s => { const lv = s.level ?? s.min_level ?? 0, w = want(s.skill_id); return (
                      <div className="sk-row" key={s.skill_id}>
                        <span>{name(s.skill_id)}{w != null && <span className="tiny muted"> · {t('reqLevel')} {w}+</span>}</span><LevelPill level={lv} size="sm" />
                        <div style={{ gridColumn: '1 / -1' }}><Meter level={lv} need={w} /></div>
                      </div>) })}
                    <div className="row wrap" style={{ marginTop: 16 }}>
                      <button className="btn ghost sm" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : c.learner_id)}><Icon n="trend" />{t('trend')}</button>
                      {c.credential_id && <Link className="btn ghost sm" to={'/verify/' + encodeURIComponent(c.credential_id)}><Icon n="shield" />{t('verifyCred')}</Link>}
                    </div>
                    <AnimatePresence initial={false}>{isOpen && <m.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}><Growth id={c.learner_id} /></m.div>}</AnimatePresence>
                  </m.div>)
              })}
            </div>
          </>}
        </div>
      </div>
    </div>
  )
}

function Growth({ id }) {
  const t = useT()
  const q = useAsync(() => api.profile(id), [id])
  if (q.loading) return <Skeleton h={64} style={{ marginTop: 14 }} />
  if (q.error || !q.data?.history?.length) return null
  const vals = q.data.history.map(h => Object.values(h.levels).reduce((a, b) => a + b, 0))
  return <div style={{ marginTop: 14 }}><Spark values={vals.length > 1 ? vals : [vals[0], vals[0]]} label={t('trend')} /></div>
}
