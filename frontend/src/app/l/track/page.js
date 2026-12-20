'use client'
// One track (Finance, Cybersecurity, Law...): progress + XP, the role you aim for, the four ways to learn,
// and the Duolingo-style pathway. Viewing a track never changes anything; "Start this track" does.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { Bar, MODE, Pathway, TrackIcon, modeHref } from '@/components/Tracks'

export default function TrackPage() {
  const t = useT(), q = useSearchParams(), tid = q.get('id')
  const { user, refresh } = useAuth()
  const { toast } = useUI()
  const lid = user.learner_id
  const [p, setP] = useState(null), [role, setRole] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const [joined, setJoined] = useState(null)
  const load = r => api.track(lid, tid, r).then(x => { setP(x); setRole(x.role_id) }).catch(e => setErr(e.message))
  useEffect(() => {
    if (!tid) return
    load()
    api.tracks(lid).then(ts => setJoined(!!ts.find(x => x.id === tid)?.joined)).catch(() => {})
  }, [tid])

  async function start(makeActive = true) {
    setBusy(true)
    try {
      await api.joinTrack(lid, tid, { role_id: role, active: makeActive })
      await refresh()
      setJoined(true); await load(role)
      toast(makeActive ? `${p.track.name} is now your main track` : `Added ${p.track.name}`)
    } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  function pickRole(r) { setRole(r); load(r) }

  if (!tid) return <Empty title="Pick a track" action={<Link className="btn" href="/l">Back home</Link>} />
  if (err) return <Empty title="Can't open this track" body={err} action={<Link className="btn" href="/l">Back home</Link>} />
  if (!p) return <><SkelCard /><SkelCard /><SkelCard /></>
  const cur = p.units.find(u => u.current) || p.units.find(u => u.skill_id)
  const isActive = p.active && p.role_id === user.learner.target_role

  return (
    <>
      <Link href="/l" className="note" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginBottom: 8 }}><Icon n="back" size={16} /> {t('trk_tracks')}</Link>
      <div className="trackhead">
        <TrackIcon icon={p.track.icon} lg on={isActive} />
        <div style={{ minWidth: 0 }}>
          <h1>{p.track.name}</h1>
          <div className="muted">{p.track.tagline}</div>
        </div>
      </div>
      {p.track.id === 'health' && <div className="warnbox">Training simulations with fictional patients. Not medical advice.</div>}

      <div className="split">
      <aside className="split-side stick">
      <div className="rolepick" role="radiogroup" aria-label="Role you are aiming for">
        {p.roles.map(r => <button key={r.role_id} role="radio" aria-checked={role === r.role_id} className={'chip' + (role === r.role_id ? ' on' : '')} onClick={() => pickRole(r.role_id)}>{r.title}</button>)}
      </div>

      <div className={'card' + (isActive ? '' : ' hot')}>
        <div className="spread"><b>Ready for {p.role}</b><span className="xpchip ghost">{p.xp} XP</span></div>
        <div style={{ margin: '10px 0 4px' }}><Bar pct={p.ready_pct} /></div>
        <div className="stats3"><span><b>{p.ready_pct}%</b>ready</span><span><b>{p.met}/{p.total}</b>skills proven</span><span><b>{p.units.filter(u => u.skill_id).length}</b>units</span></div>
        {!isActive && <div className="row" style={{ marginTop: 12 }}>
          <button className="btn" disabled={busy} onClick={() => start(true)}><Icon n="play" size={18} /> {joined ? 'Make this my main track' : t('trk_join')}</button>
          {!joined && <button className="btn ghost" disabled={busy} onClick={() => start(false)}>Save for later</button>}
        </div>}
        {!isActive && <div className="note" style={{ marginTop: 8 }}>Your main track sets the role on Home, your plan and what recruiters see. Your proof in every track is kept.</div>}
      </div>
      </aside>

      <div className="split-main">

      <div className="sec"><h3>{t('trk_ways')}</h3>{cur && <span className="note">for {cur.skill}</span>}</div>
      <div className="modes">
        {['read', 'watch'].map(k => (
          <Link key={k} href={modeHref(k, { skill: cur?.skill_id, track: tid })} className="mode lift">
            <span className="ticon"><Icon n={MODE[k].icon} size={20} /></span><b>{t(MODE[k].key)}</b><span className="mini">{MODE[k].sub}</span>
          </Link>
        ))}
        <Link href={modeHref('hub', { track: tid })} className="mode lift">
          <span className="ticon"><Icon n="sandbox" size={20} /></span><b>{t('m_sandbox')}</b><span className="mini">Job simulations, case questions and experiments for this track.</span>
        </Link>
        <Link href={modeHref('interview', { role: p.role_id })} className="mode lift">
          <span className="ticon"><Icon n="mic" size={20} /></span><b>{t('m_interview')}</b><span className="mini">Mock interview for {p.role}.</span>
        </Link>
      </div>

      <div className="sec"><h3>{t('trk_pathway')}</h3><span className="note">tap any step</span></div>
      <Pathway path={p} track={tid} />
      </div>
      </div>
    </>
  )
}
