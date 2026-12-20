'use client'
// One track (Finance, Cybersecurity, Law...): progress + XP, the role you aim for, the four ways to learn,
// and the Duolingo-style pathway. Viewing a track never changes anything; "Start this track" does.
// Without ?id= it lists every track: yours first, then the rest to explore.
import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { Bar, ExploreTile, FocusSheet, MODE, Pathway, TrackCard, TrackIcon, modeHref, trackName, trackTag } from '@/components/Tracks'

export default function Page() { return <Suspense fallback={<SkelCard />}><TrackPage /></Suspense> }

function AllTracks() {
  const t = useT()
  const { user } = useAuth()
  const [ts, setTs] = useState(null), [err, setErr] = useState(false)
  const load = () => { setErr(false); api.tracks(user.learner_id).then(setTs).catch(() => setErr(true)) }
  useEffect(load, [user.learner_id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Empty title={t('c.cantReach')} body={t('c.checkConn')} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} />
  if (!ts) return <><SkelCard /><SkelCard /></>
  const mine = ts.filter(x => x.joined).sort((a, b) => b.active - a.active)
  return (
    <>
      <div className="kicker">{t('trk_tracks')}</div>
      <h1>{t('trk.allTitle')}</h1>
      <p className="lede">{t('trk.allLede')}</p>
      {mine.length > 0 && <>
        <div className="sec"><h3>{t('trk_yours')}</h3></div>
        <div className="tcards">{mine.map(x => <TrackCard key={x.id} tr={x} />)}</div>
      </>}
      <div className="sec"><h3>{t('trk_explore')}</h3><span className="note">{t('trk.nTracks', { n: ts.length })}</span></div>
      <div className="tgrid">{ts.map(x => <ExploreTile key={x.id} tr={x} />)}</div>
    </>
  )
}

function TrackPage() {
  const t = useT(), q = useSearchParams(), tid = q.get('id')
  const { user, refresh } = useAuth()
  const { toast } = useUI()
  const lid = user.learner_id
  const [p, setP] = useState(null), [role, setRole] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const [joined, setJoined] = useState(null), [fOpen, setFOpen] = useState(false)
  const load = r => api.track(lid, tid, r).then(x => { setP(x); setRole(x.role_id) }).catch(e => setErr(e.message))
  useEffect(() => {
    if (!tid) return
    setP(null); setErr('')
    load()
    api.tracks(lid).then(ts => setJoined(!!ts.find(x => x.id === tid)?.joined)).catch(() => {})
  }, [tid]) // eslint-disable-line react-hooks/exhaustive-deps

  async function start(makeActive = true) {
    setBusy(true)
    try {
      await api.joinTrack(lid, tid, { role_id: role, active: makeActive })
      await refresh()
      setJoined(true); await load(role)
      toast(t(makeActive ? 'trk.nowMain' : 'trk.added', { name: trackName(t, p.track) }))
    } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  function pickRole(r) { setRole(r); load(r) }
  async function pickFocus(sid) {
    setBusy(true)
    try {
      await api.setFocus(lid, sid)
      const u = p.units.find(x => x.skill_id === sid)
      toast(sid ? t('trk.focus.set', { s: t.p(u?.skill || '') }) : t('trk.focus.cleared'))
      setFOpen(false); await load(role)
    } catch (e) { toast(e.message) } finally { setBusy(false) }
  }

  if (!tid) return <AllTracks />
  if (err) return <Empty title={t('trk.cantOpen')} body={err} action={<Link className="btn" href="/l/track">{t('trk_tracks')}</Link>} />
  if (!p) return <><SkelCard /><SkelCard /><SkelCard /></>
  const cur = p.units.find(u => u.current) || p.units.find(u => u.skill_id)
  const isActive = p.active && p.role_id === user.learner.target_role
  const canFocus = isActive && 'focus' in p  // older API: no focus info, no control
  const skills = p.units.filter(u => u.skill_id).map(u => ({ ...u, foundation: !!u.prereq_of?.length }))
  const fUnit = p.focus ? skills.find(u => u.skill_id === p.focus) : null
  const role_ = t.p(p.role)

  return (
    <>
      <Link href="/l/track" className="note" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginBottom: 8 }}><Icon n="back" size={16} /> {t('trk_tracks')}</Link>
      <div className="trackhead">
        <TrackIcon icon={p.track.icon} lg on={isActive} />
        <div style={{ minWidth: 0 }}>
          <h1>{trackName(t, p.track)}</h1>
          <div className="muted">{trackTag(t, p.track)}</div>
          {isActive && <span className="tag ok" style={{ marginTop: 6 }}><Icon n="tick" size={12} /> {t('trk.mainNow')}</span>}
        </div>
      </div>
      {p.track.id === 'health' && <div className="warnbox">{t('trk.healthNote')}</div>}

      <div className="rolepick" role="radiogroup" aria-label={t('trk.roleAria')}>
        {p.roles.map(r => <button key={r.role_id} role="radio" aria-checked={role === r.role_id} className={'chip' + (role === r.role_id ? ' on' : '')} onClick={() => pickRole(r.role_id)}>{t.p(r.title)}</button>)}
      </div>

      <div className={'card' + (isActive ? '' : ' hot')}>
        <div className="spread"><b>{t('trk.readyFor', { role: role_ })}</b><span className="xpchip ghost" title={t('xp.note')}>{t('xp.n', { n: p.xp })}</span></div>
        <div style={{ margin: '10px 0 4px' }}><Bar pct={p.ready_pct} /></div>
        <div className="stats3"><span><b>{t.pct(p.ready_pct)}</b>{t('trk.ready')}</span><span><b>{p.met}/{p.total}</b>{t('trk.proven')}</span><span><b>{p.units.filter(u => u.skill_id).length}</b>{t('trk.units')}</span></div>
        <div className="note" style={{ marginTop: 6 }}>{t('xp.note')}</div>
        {!isActive && <div className="row" style={{ marginTop: 12 }}>
          <button className="btn" disabled={busy} onClick={() => start(true)}><Icon n="play" size={18} /> {joined ? t('trk.makeMain') : t('trk_join')}</button>
          {!joined && <button className="btn ghost" disabled={busy} onClick={() => start(false)}>{t('trk.later')}</button>}
        </div>}
        {!isActive && <div className="note" style={{ marginTop: 8 }}>{t('trk.mainNote')}</div>}
      </div>

      <div className="sec"><h3>{t('trk_ways')}</h3>{cur && <span className="note">{t('trk.forSkill', { s: t.p(cur.skill) })}</span>}</div>
      <div className="modes">
        {['read', 'watch'].map(k => (
          <Link key={k} href={modeHref(k, { skill: cur?.skill_id, track: tid })} className="mode lift">
            <span className="ticon"><Icon n={MODE[k].icon} size={20} /></span><b>{t(MODE[k].key)}</b><span className="mini">{t(MODE[k].sub)}</span>
          </Link>
        ))}
        <Link href={modeHref('hub', { track: tid })} className="mode lift">
          <span className="ticon"><Icon n="sandbox" size={20} /></span><b>{t('m_sandbox')}</b><span className="mini">{t('trk.sbxSub')}</span>
        </Link>
        <Link href={modeHref('interview', { role: p.role_id })} className="mode lift">
          <span className="ticon"><Icon n="mic" size={20} /></span><b>{t('m_interview')}</b><span className="mini">{t('trk.ivSub', { role: role_ })}</span>
        </Link>
      </div>

      <div className="sec"><h3>{t('trk_pathway')}</h3><span className="note">{t('trk.tapStep')}</span></div>
      {canFocus && <div className="card focusline">
        <span className="grow"><span className="note">{t('trk.focus.label')}</span> <b>{fUnit ? t.p(fUnit.skill) : t('trk.focus.auto')}</b></span>
        <button className="btn ghost sm" disabled={busy} onClick={() => setFOpen(true)}><Icon n="target" size={16} /> {t('trk.focus.change')}</button>
      </div>}
      {!isActive && joined && <div className="note" style={{ marginBottom: 8 }}>{t('trk.focus.onlyMain')}</div>}
      <Pathway path={p} track={tid} onFocus={canFocus ? pickFocus : null} />
      {canFocus && <FocusSheet open={fOpen} onClose={() => setFOpen(false)} skills={skills} focus={p.focus} busy={busy}
        track={trackName(t, p.track)} role={role_} onPick={pickFocus} />}
    </>
  )
}
