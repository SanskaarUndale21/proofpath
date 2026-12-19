// Blind search by proven ability. Owner: P4 (ranking by P2).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useT } from '../i18n'
import { Icon, LevelPill, Meter, ScoreRing, Spark, ErrorBox, Empty, Skeleton, useAsync } from '../ui'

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
    <div className="page-in">
      <div className="page-head"><span className="eyebrow">{t('recruiter')}</span><h1 style={{ marginTop: 8 }}>{t('recTitle')}</h1><p>{t('recSub')}</p></div>

      <div className="card stack">
        <div><div className="label">{t('sample')}</div>
          <div className="row wrap" style={{ gap: 8 }}>
            {init.loading && <Skeleton h={38} w={200} />}
            {init.data?.qs.map(q => <button key={q.query_id} className="chip" aria-pressed={active === q.query_id} title={q.need} onClick={() => { setActive(q.query_id); go(q.need) }}>{q.query_id}</button>)}
          </div>
          {active && <p className="small muted" style={{ marginTop: 8 }}>{init.data.qs.find(q => q.query_id === active)?.need}</p>}</div>
        <form onSubmit={e => { e.preventDefault(); setActive(null); go() }} className="stack">
          <label className="sr" htmlFor="need">{t('recTitle')}</label>
          <textarea id="need" style={{ minHeight: 90 }} value={need} placeholder={t('needPh')} onChange={e => { setNeed(e.target.value); setActive(null) }} />
          <div className="row between">
            <div className="row"><button type="button" className="toggle" role="switch" aria-checked={blind} aria-label={t('blind')} onClick={() => { setBlind(!blind); res && go(need, !blind) }} />
              <span><b className="small">{t('blind')}</b><span className="tiny muted" style={{ display: 'block' }}>{t('blindD')}</span></span></div>
            <button className="btn" disabled={!need.trim() || busy}>{busy ? <span className="spin" /> : <Icon n="search" />}{t('search')}</button>
          </div>
        </form>
      </div>

      {init.error && <ErrorBox error={init.error} onRetry={init.reload} />}
      {err && <div style={{ marginTop: 12 }}><ErrorBox error={err} onRetry={() => go()} /></div>}
      {busy && !res && <div className="stack" style={{ marginTop: 16 }}><Skeleton h={110} /><Skeleton h={110} /></div>}

      {res && <div style={{ marginTop: 20 }} aria-live="polite">
        <div className="row wrap" style={{ marginBottom: 12 }}>
          <span className="label" style={{ margin: 0 }}>{t('lookingFor')}</span>
          {res.parsed.skills.map(s => <span className="badge ok" key={s.skill_id}>{name(s.skill_id)} · {s.min_level}+</span>)}
          {res.parsed.languages.map(l => <span className="badge tan" key={l}>{l}</span>)}
          {!res.parsed.skills.length && <span className="small muted">{t('nothingParsed')}</span>}
        </div>
        {res.results.length === 0 && <Empty icon="search" title={t('noResults')} />}
        <div className="stack">
          {res.results.map((c, idx) => {
            const isOpen = open === c.learner_id
            return (
              <div className="card" key={c.learner_id} style={{ animation: `rise .4s ${idx * 50}ms var(--ease) both` }}>
                <div className="cand">
                  <div className="avatar" aria-hidden="true">{c.alias.replace(/\D/g, '') || idx + 1}</div>
                  <div><b>{c.display_name || c.alias}</b>
                    <div className="row wrap" style={{ gap: 6, marginTop: 4 }}>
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
                <div className="row wrap" style={{ marginTop: 14 }}>
                  <button className="btn ghost sm" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : c.learner_id)}><Icon n="trend" />{t('trend')}</button>
                  {c.credential_id && <Link className="btn ghost sm" to={'/verify/' + encodeURIComponent(c.credential_id)}><Icon n="shield" />{t('verifyCred')}</Link>}
                </div>
                {isOpen && <Growth id={c.learner_id} />}
              </div>)
          })}
        </div>
      </div>}
    </div>
  )
}

function Growth({ id }) {
  const t = useT()
  const q = useAsync(() => api.profile(id), [id])
  if (q.loading) return <Skeleton h={56} style={{ marginTop: 12 }} />
  if (q.error || !q.data?.history?.length) return null
  const vals = q.data.history.map(h => Object.values(h.levels).reduce((a, b) => a + b, 0))
  return <div style={{ marginTop: 12 }}><Spark values={vals.length > 1 ? vals : [vals[0], vals[0]]} label={t('trend')} /></div>
}
