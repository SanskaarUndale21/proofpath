'use client'
// Sandbox: practice the actual job, not trivia. Four kinds of real-work practice for a track:
// 1) job simulations (reconcile a statement, triage phishing, audit codes) scored as proof,
// 2) case questions you answer in your own words, 3) experiments on the canvas, 4) an AI interview drill.
import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { CAT_COUNT } from '@/components/canvas/catalog'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Empty, Icon, SkelCard } from '@/components/ui'
import { TrackIcon, modeHref, trackName } from '@/components/Tracks'

const KIND = { spot: 'trk.k.spot', parsons: 'trk.k.parsons', bugline: 'trk.k.bugline', predict_output: 'trk.k.predict', sort: 'trk.k.sort', slider: 'trk.k.slider' }

export default function Page() { return <Suspense fallback={<SkelCard />}><Sandbox /></Suspense> }

function Sandbox() {
  const t = useT(), q = useSearchParams()
  const { user } = useAuth()
  const [tracks, setTracks] = useState(null), [err, setErr] = useState(false)
  const [tid, setTid] = useState(q.get('track'))
  const [sb, setSb] = useState(null)
  const load = () => {
    setErr(false)
    api.tracks(user.learner_id).then(ts => {
      setTracks(ts)
      if (!tid) setTid((ts.find(x => x.active) || ts[0]).id)
    }).catch(() => setErr(true))
  }
  useEffect(load, [user.learner_id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tid) { setSb(null); api.sandbox(tid).then(setSb).catch(() => setErr(true)) } }, [tid])
  if (err) return <Empty title={t('c.cantReach')} body={t('c.checkConn')} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} />
  if (!tracks || !sb) return <><SkelCard /><SkelCard /></>
  const tr = sb.track
  const canvasTitle = id => t.has(`lab.ex.${id}.title`) ? t(`lab.ex.${id}.title`) : id

  return (
    <>
      <Link href={`/l/track?id=${tr.id}`} className="note" style={{ display: 'flex', width: 'fit-content', alignItems: 'center', gap: 4, marginBottom: 8 }}><Icon n="back" size={16} /> {trackName(t, tr)}</Link>
      <div className="kicker">{t('m_sandbox')}</div>
      <h1>{t('sbx.title')}</h1>
      <p className="lede">{t('sbx.lede')}</p>
      <div className="rolepick" aria-label={t('trk_tracks')}>
        {tracks.filter(x => x.joined || x.id === tid).concat(tracks.filter(x => !x.joined && x.id !== tid)).map(x =>
          <button key={x.id} className={'chip' + (x.id === tid ? ' on' : '')} onClick={() => setTid(x.id)}>{trackName(t, x)}</button>)}
      </div>
      {tr.id === 'health' && <div className="warnbox">{t('trk.healthNote')}</div>}

      <div className="sec"><h3>{t('sbx.sims')}</h3><span className="note">{t('sbx.simsNote', { n: 25 })}</span></div>
      {sb.sims.length === 0 ? <Empty title={t('sbx.noSims')} body={t('sbx.noSimsB')} /> : (
        <div className="simgrid">
          {sb.sims.map(s => (
            <Link key={s.skill_id} href={modeHref('sandbox', { skill: s.skill_id, track: tr.id })} className="sim lift">
              <span className="tag">{t.p(s.skill)}</span>
              <b>{s.sims[0].title}</b>
              <span className="mini">{s.sims.slice(1, 3).map(x => x.title).join(', ') || t(KIND[s.sims[0].kind] || 'trk.k.predict')}{s.sims.length > 3 ? ' ' + t('sbx.more', { n: s.sims.length - 3 }) : ''}</span>
              <span className="row" style={{ justifyContent: 'space-between' }}><span className="mini">{t('sbx.tasks', { n: s.sims.length })}</span><Icon n="arrow" size={16} /></span>
            </Link>
          ))}
        </div>
      )}

      {sb.cases.length > 0 && <>
        <div className="sec"><h3>{t('sbx.cases')}</h3><span className="note">{t('sbx.casesNote')}</span></div>
        <div className="cols2">{sb.cases.map(c => (
          <Link key={c.task_id} href={`/l/challenge?task=${c.task_id}&track=${tr.id}`} className="linkrow" style={{ textDecoration: 'none', alignItems: 'flex-start' }}>
            <span style={{ flex: 1 }}><span className="clamp2">{c.prompt}</span><span className="meta">{t.p(c.kind)}, {c.skills.map(s => t.p(s)).join(', ')}</span></span>
            <Icon n="arrow" size={16} />
          </Link>
        ))}</div>
      </>}

      {<>
        <div className="sec"><h3>{t('sbx.exp')}</h3><span className="note">{t('sbx.expNote')}</span></div>
        <div className="simgrid">
          <Link href="/l/canvas" className="sim lift">
            <TrackIcon icon="lab" />
            <b>{t('lab.mode.t')}</b>
            <span className="mini">{t('lab.mode.d', { n: CAT_COUNT })}</span>
          </Link>
          {sb.canvas.map(id => (
            <Link key={id} href={`/l/canvas?example=${id}&track=${tr.id}`} className="sim lift">
              <TrackIcon icon="lab" />
              <b>{canvasTitle(id)}</b>
              <span className="mini">{t('sbx.expSub', { n: 25 })}</span>
            </Link>
          ))}
        </div>
      </>}

      <div className="sec"><h3>{t('sbx.iv')}</h3></div>
      <div className="grid">
        {sb.interview_roles.map(r => (
          <Link key={r.role_id} href={modeHref('interview', { role: r.role_id })} className="sim lift">
            <TrackIcon icon="mic" />
            <b>{t.p(r.title)}</b>
            <span className="mini">{t('sbx.ivSub')}</span>
          </Link>
        ))}
      </div>
      <p className="note" style={{ marginTop: 14 }}>{t('xp.note')}</p>
    </>
  )
}
