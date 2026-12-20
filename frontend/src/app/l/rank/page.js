'use client'
// Leaderboard: weekly Effort leagues (Bronze to Diamond, top 5 up, bottom 5 down) and boards across everyone.
// Two separate rankings, never mixed: Proven skill (verified evidence only) and Effort (XP). Handles or initials,
// never full names; opt-out hides you everywhere; small boards are not shown. Rules are on the page.
import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { rankApi } from '@/components/rank/rankApi'
import '@/components/rank/rank.css'

const BOARDS = ['global', 'track', 'role', 'city', 'state', 'college', 'friends']
const PERIODS = ['week', 'month', 'all']
const DIV_ICON = ['award', 'award', 'trophy', 'gem', 'gem']

export default function RankPage() { return <Suspense><Rank /></Suspense> }

function Move({ m, isNew }) {
  const t = useT()
  if (isNew) return <span className="cp-mv new">{t('cp.new')}</span>
  if (!m) return <span className="cp-mv same" aria-label={t('cp.same')}>=</span>
  return m > 0 ? <span className="cp-mv up" aria-label={t('cp.upN', { n: m })}>&#9650;{m}</span>
    : <span className="cp-mv down" aria-label={t('cp.downN', { n: -m })}>&#9660;{-m}</span>
}

function Rank() {
  const t = useT()
  const q = useSearchParams()
  const [view, setView] = useState(q.get('view') === 'boards' ? 'boards' : 'league')
  return (
    <div className="rk">
      <div>
        <div className="kicker">{t('home.leaderboard')}</div>
        <h1 style={{ margin: '2px 0 0' }}>{t('cp.title')}</h1>
        <p className="muted" style={{ margin: '4px 0 0' }}>{t('cp.lede')}</p>
      </div>
      <div className="tabs" role="tablist" aria-label={t('cp.viewsAria')} style={{ display: 'flex' }}>
        {[['league', t('cp.tab.league')], ['boards', t('cp.tab.boards')]].map(([k, l]) =>
          <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} style={{ flex: 1 }} onClick={() => setView(k)}>{l}</button>)}
      </div>
      {view === 'league' ? <League /> : <Boards />}
      <Settings />
    </div>
  )
}

// ---------------------------------------------------------------- weekly league
function League() {
  const t = useT()
  const [d, setD] = useState(null), [err, setErr] = useState(''), [gone, setGone] = useState(true)
  const load = () => { setErr(''); rankApi.league().then(x => { setD(x); setGone(!x.last || localStorage.getItem('pp_league_seen') === x.last.week) }).catch(e => setErr(e.message)) }
  useEffect(load, [])
  if (err) return <Empty title={t('rank.loadFail')} body={err} action={<button className="btn" onClick={load}>{t('c.tryAgain')}</button>} />
  if (!d) return <><SkelCard /><SkelCard /></>
  const days = Math.max(0, Math.ceil((new Date(d.ends_at) - Date.now()) / 864e5))
  const L = d.last
  const dismiss = () => { localStorage.setItem('pp_league_seen', L.week); setGone(true) }
  return (
    <>
      {L && !gone && L.result !== 'stayed' && (
        <div className={'cp-banner ' + L.result} role="status">
          <Icon n={L.result === 'promoted' ? 'up' : 'alert'} size={22} />
          <div><b>{t('cp.lg.banner.' + L.result, { div: t('cp.div.' + L.to) })}</b>
            <small>{t('cp.lg.bannerSub', { place: L.place, size: L.size, xp: L.xp })}</small></div>
          <button className="btn sm ghost" onClick={dismiss} aria-label={t('cp.dismiss')}><Icon n="x" size={16} /></button>
        </div>
      )}
      {d.hidden ? <div className="card cp-note"><Icon n="eye" size={18} /> {t('cp.lg.hidden')}</div> : <>
        <section className="card hot cp-league">
          <div className="cp-divs" aria-label={t('cp.lg.divisions')}>
            {d.divisions.map((x, i) => <span key={x} className={'cp-div' + (i === d.division ? ' on' : i < d.division ? ' past' : '')} title={t('cp.div.' + x)}>
              <Icon n={DIV_ICON[i]} size={i === d.division ? 22 : 16} />{i === d.division && <b>{t('cp.div.' + x)}</b>}</span>)}
          </div>
          <div className="cp-lg-top">
            <div className="rk-place">#{d.you.place}<small>{t('cp.lg.ofN', { n: d.group_size })}</small></div>
            <div>
              <div className="rk-pct">{t('cp.lg.league', { div: t('cp.div.' + d.division_name) })}</div>
              <div className="muted">{t('cp.lg.xpWeek', { n: d.you.xp })} · {t('cp.lg.endsIn', { n: days })}</div>
              {d.you.to_pass > 0 && <div className="muted">{t('cp.lg.toPass', { n: d.you.to_pass })}</div>}
              {d.you.to_promote > 0 && <div className="muted">{t('cp.lg.toPromote', { n: d.you.to_promote })}</div>}
            </div>
          </div>
          <p className="note" style={{ margin: 0 }}>{t('cp.lg.rule', { up: d.promote, down: d.demote })}</p>
        </section>
        <div className="rk-list cp-lg-list">
          {d.rows.map((r, i) => {
            const next = d.rows[i + 1]
            return <div key={i}>
              <div className={'rk-row cp-row' + (r.you ? ' you' : '') + (r.zone ? ' z-' + r.zone : '')}>
                <span className="n">{r.place}</span>
                <span className="who"><b>{r.you ? t('cp.you') : r.label}</b>{r.streak > 1 && <small><Icon n="flame" size={12} /> {t('cp.streak', { n: r.streak })}</small>}</span>
                <span className="sc">{r.xp}<small className="cp-unit">{t('cp.xp')}</small></span>
              </div>
              {r.zone === 'up' && next && next.zone !== 'up' && <div className="cp-zone up">{t('cp.lg.upZone')}</div>}
              {next && next.zone === 'down' && r.zone !== 'down' && <div className="cp-zone down">{t('cp.lg.downZone')}</div>}
            </div>
          })}
        </div>
      </>}
      {d.recap && <section className="card cp-recap">
        <h2 style={{ marginTop: 0 }}>{t('cp.lg.recap')}</h2>
        <div className="cp-stats">
          <span><b>{d.recap.xp}</b><small>{t('cp.lg.recapXp')}</small></span>
          <span><b>#{d.recap.place}</b><small>{t('cp.lg.recapPlace', { n: d.recap.size })}</small></span>
          <span><b>+{d.recap.proof}</b><small>{t('cp.lg.recapProof')}</small></span>
          <span><b>{t('cp.res.' + d.recap.result)}</b><small>{t('cp.lg.recapResult')}</small></span>
        </div>
      </section>}
      <section>
        <h2>{t('cp.lg.badges')}</h2>
        {d.badges.length ? <div className="rk-badges">{d.badges.map(b => <span key={b.id} className="rk-badge">
          <Icon n={b.kind === 'promoted' ? 'up' : 'trophy'} size={15} />{t('cp.bd.' + b.kind, { div: t('cp.div.' + b.division), place: b.place })} <small>{t.date(b.week)}</small></span>)}</div>
          : <div className="note">{t('cp.lg.noBadges')}</div>}
      </section>
    </>
  )
}

// ---------------------------------------------------------------- boards
function Boards() {
  const t = useT()
  const [o, setO] = useState({ board: 'global', period: 'week', metric: 'proof' })
  const [d, setD] = useState(null), [err, setErr] = useState('')
  const load = () => { setErr(''); rankApi.board(o).then(setD).catch(e => setErr(e.message)) }
  useEffect(() => { setD(null); load() }, [o.board, o.period, o.metric, o.field])  // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, v) => setO(x => ({ ...x, [k]: v }))
  return (
    <>
      <div className="cp-metric" role="radiogroup" aria-label={t('cp.metricAria')}>
        {['proof', 'effort'].map(m => <button key={m} role="radio" aria-checked={o.metric === m} className={o.metric === m ? 'on' : ''} onClick={() => set('metric', m)}>
          <Icon n={m === 'proof' ? 'shield' : 'flame'} size={18} /><span><b>{t('cp.m.' + m)}</b><small>{t('cp.m.' + m + 'Sub')}</small></span></button>)}
      </div>
      <div className="rk-scope" role="tablist" aria-label={t('cp.periodAria')}>
        {PERIODS.map(p => <button key={p} className={'chip' + (o.period === p ? ' on' : '')} onClick={() => set('period', p)}>{t('cp.p.' + p)}</button>)}
      </div>
      <div className="rk-scope" role="tablist" aria-label={t('cp.boardAria')}>
        {BOARDS.map(b => <button key={b} className={'chip' + (o.board === b ? ' on' : '')} onClick={() => setO(x => ({ ...x, board: b, field: undefined }))}>{t('cp.b.' + b)}</button>)}
      </div>
      {err ? <Empty title={t('rank.loadFail')} body={err} action={<button className="btn" onClick={load}>{t('c.tryAgain')}</button>} />
        : !d ? <><SkelCard /><SkelCard /></> : <BoardBody d={d} o={o} reload={load} onField={f => set('field', f)} />}
    </>
  )
}

function BoardBody({ d, o, reload, onField }) {
  const t = useT()
  const y = d.you
  const unit = o.metric === 'proof' ? t('cp.pts') : t('cp.xp')
  const scopeTitle = d.scope.kind === 'global' ? t('cp.b.global') : d.scope.title ? t.p(d.scope.title) : t('cp.b.' + d.board)
  return (
    <>
      {d.board === 'track' && <div className="rk-scope">{d.fields.map(f => <button key={f.id} className={'chip' + (d.scope.id === f.id ? ' on' : '')} onClick={() => onField(f.id)}>{t.p(f.name)}</button>)}</div>}
      <section className="card hot rk-hero">
        <div className="kicker">{t('cp.heroK', { m: t('cp.m.' + d.metric), p: t('cp.p.' + d.period), b: scopeTitle })}</div>
        <div className="top">
          <div className="rk-place">{d.need || d.too_small ? '-' : '#' + y.rank}{d.total ? <small>{t('rank.ofTotal', { n: d.total })}</small> : null}</div>
          <div>
            <div className="rk-pct">{t('cp.yourScore', { s: y.score, u: unit })} <Move m={y.move} isNew={y.new} /></div>
            {!d.need && !d.too_small && <div className="muted">{d.total > 1 ? t('rank.ahead', { p: y.percentile }) : t('rank.first')}{y.to_next > 0 ? ' · ' + t('cp.toNext', { n: y.to_next, u: unit }) : ''}</div>}
          </div>
        </div>
        {y.passed_week > 0 && !d.need && !d.too_small && <div className="cp-passed"><Icon n="up" size={18} /> {t('cp.passed', { n: y.passed_week })}</div>}
        {y.hidden && <div className="note"><Icon n="eye" size={14} /> {t('cp.youHidden')}</div>}
      </section>
      {d.need === 'follow' ? <Friends onChange={reload} empty />
        : d.need ? <div className="card cp-note"><Icon n="target" size={18} /> {t('cp.need.' + d.need)} <a href="#cp-settings">{t('cp.need.go')}</a></div>
          : d.too_small ? <div className="card cp-note"><Icon n="lock" size={18} /> {t('cp.small', { n: d.min_group })}</div>
            : <div className="rk-list">
              {d.rows.map(r => (
                <div key={r.label + r.rank} className={'rk-row cp-row' + (r.you ? ' you' : '')}>
                  <span className="n">{r.rank}</span>
                  <span className="who"><b>{r.you ? t('cp.you') : r.label}</b>
                    <small>{o.metric === 'proof' ? t('cp.provenN', { n: r.skills }) : r.streak > 0 ? t('cp.streak', { n: r.streak }) : t('cp.noStreak')}</small></span>
                  <span className="sc">{r.score}<small className="cp-unit">{unit}</small><Move m={r.move} isNew={r.new} /></span>
                </div>))}
              {d.zero > 0 && <div className="rk-row"><span className="n">-</span><span className="who"><b>{t('rank.more', { n: d.zero })}</b><small>{t(o.metric === 'proof' ? 'cp.zeroProof' : 'cp.zeroXp')}</small></span><span className="sc">0</span></div>}
            </div>}
      {d.board === 'friends' && !d.need && <Friends onChange={reload} />}
      <section className="card" style={{ padding: 16 }}>
        <h2 style={{ marginTop: 0 }}>{t('cp.how.' + d.metric)}</h2>
        <p className="muted" style={{ margin: 0 }}>{t('cp.howText.' + d.metric)}</p>
        <p className="note" style={{ margin: '8px 0 0' }}>{t('cp.never')} {t('cp.arrows')}</p>
        {d.metric === 'proof' && <div className="row" style={{ marginTop: 10 }}><Link className="btn sm" href="/l/prove">{t('cp.climbProof')}</Link></div>}
      </section>
    </>
  )
}

function Friends({ onChange, empty }) {
  const t = useT()
  const { toast } = useUI()
  const [list, setList] = useState([]), [h, setH] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { rankApi.following().then(x => setList(x.following)).catch(() => {}) }, [])
  async function add(e) {
    e.preventDefault()
    if (!h.trim()) return
    setBusy(true)
    try { const x = await rankApi.follow(h.trim()); setList(x.following); setH(''); toast(t('cp.fr.added')); onChange() }
    catch (er) { toast(/handle/.test(er.message) ? t('cp.fr.none') : er.message) } finally { setBusy(false) }
  }
  async function drop(x) { const r = await rankApi.unfollow(x); setList(r.following); onChange() }
  return (
    <section className="card cp-friends">
      <h2 style={{ marginTop: 0 }}>{t('cp.fr.title')}</h2>
      {empty && <p className="muted" style={{ marginTop: 0 }}>{t('cp.fr.empty')}</p>}
      <form className="cp-follow" onSubmit={add}>
        <input value={h} onChange={e => setH(e.target.value)} placeholder={t('cp.fr.ph')} aria-label={t('cp.fr.ph')} maxLength={40} />
        <button className="btn sm" disabled={busy}>{t('cp.fr.follow')}</button>
      </form>
      {list.length > 0 && <div className="cp-chips">{list.map(x => <span key={x.handle} className="chip">@{x.handle}{x.hidden ? ` (${t('cp.fr.hidden')})` : ''}
        <button className="cp-x" onClick={() => drop(x.handle)} aria-label={t('cp.fr.unfollow', { h: x.handle })}><Icon n="x" size={12} /></button></span>)}</div>}
      <p className="note" style={{ marginBottom: 0 }}>{t('cp.fr.note')}</p>
    </section>
  )
}

// ---------------------------------------------------------------- privacy and profile settings
function Settings() {
  const t = useT()
  const { toast } = useUI()
  const [s, setS] = useState(null), [busy, setBusy] = useState(false)
  useEffect(() => { rankApi.settings().then(setS).catch(() => {}) }, [])
  if (!s) return null
  const set = (k, v) => setS(x => ({ ...x, [k]: v }))
  async function save(patch) {
    setBusy(true)
    try { const r = await rankApi.saveSettings(patch || { hidden: s.hidden, name_mode: s.name_mode, city: s.city, state: s.state, institution: s.institution, spotlight: s.spotlight }); setS(r); toast(t('cp.st.saved')) }
    catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  return (
    <section className="card cp-settings" id="cp-settings">
      <h2 style={{ marginTop: 0 }}>{t('cp.st.title')}</h2>
      <label className="rk-toggle"><input type="checkbox" checked={s.hidden} onChange={e => { set('hidden', e.target.checked); save({ hidden: e.target.checked }) }} />{t('cp.st.hide')}</label>
      <label className="rk-toggle"><input type="checkbox" checked={s.spotlight} onChange={e => { set('spotlight', e.target.checked); save({ spotlight: e.target.checked }) }} />{t('cp.st.spot')}</label>
      <p className="note" style={{ margin: '-4px 0 6px 30px' }}>{t('cp.st.spotNote')}</p>
      <div className="cp-form">
        <label>{t('cp.st.showAs')}
          <select value={s.name_mode} onChange={e => set('name_mode', e.target.value)}>
            <option value="handle">{t('cp.st.mode.handle', { h: s.handle || '' })}</option>
            <option value="initials">{t('cp.st.mode.initials')}</option>
            <option value="code">{t('cp.st.mode.code')}</option>
          </select></label>
        <label>{t('cp.st.city')}<input value={s.city} maxLength={60} onChange={e => set('city', e.target.value)} placeholder={t('cp.st.cityPh')} /></label>
        <label>{t('cp.st.state')}<input value={s.state} maxLength={60} onChange={e => set('state', e.target.value)} placeholder={t('cp.st.statePh')} /></label>
        <label>{t('cp.st.inst')}<input value={s.institution} maxLength={60} onChange={e => set('institution', e.target.value)} placeholder={t('cp.st.instPh')} /></label>
      </div>
      <p className="note" style={{ margin: '0 0 10px' }}>{t('cp.st.instNote')}</p>
      <button className="btn sm" disabled={busy} onClick={() => save()}>{t('cp.st.save')}</button>
    </section>
  )
}
