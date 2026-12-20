'use client'
// Sandbox: practice the actual job, not trivia. Four kinds of real-work practice for a track:
// 1) job simulations (reconcile a statement, triage phishing, audit codes) scored as proof,
// 2) case questions you answer in your own words, 3) experiments on the canvas, 4) an AI interview drill.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Empty, Icon, SkelCard } from '@/components/ui'
import { TrackIcon, modeHref } from '@/components/Tracks'

const CANVAS_TITLE = { led: 'LED with a resistor', gate: 'AND gate truth table', rc: 'Charging a capacitor', motor: 'Mains to a 12 V motor',
  titration: 'HCl and NaOH titration', emi: 'Loan EMI', npv: 'Is the project worth it (NPV)', loop: 'Sum 1 to 5 with a loop',
  spring: 'Spring and mass', sine: 'Sine wave', fraud: 'Fraud detector', notice: 'Money recovery: time limit and notice' }
const KIND = { spot: 'Find the error', parsons: 'Put in order', bugline: 'Find the bug', predict_output: 'Work it out', sort: 'Drag and sort', slider: 'Set the value' }

export default function Sandbox() {
  const t = useT(), q = useSearchParams()
  const { user } = useAuth()
  const [tracks, setTracks] = useState(null)
  const [tid, setTid] = useState(q.get('track'))
  const [sb, setSb] = useState(null)
  useEffect(() => {
    api.tracks(user.learner_id).then(ts => {
      setTracks(ts)
      if (!tid) setTid((ts.find(x => x.active) || ts[0]).id)
    })
  }, [])
  useEffect(() => { if (tid) { setSb(null); api.sandbox(tid).then(setSb) } }, [tid])
  if (!tracks || !sb) return <><SkelCard /><SkelCard /></>
  const tr = sb.track

  return (
    <>
      <Link href={`/l/track?id=${tr.id}`} className="note" style={{ display: 'flex', width: 'fit-content', alignItems: 'center', gap: 4, marginBottom: 8 }}><Icon n="back" size={16} /> {tr.name}</Link>
      <div className="kicker">{t('m_sandbox')}</div>
      <h1>Practice the real job.</h1>
      <p className="lede">Work tasks you would get in week one, with fresh numbers every time. Simulations are scored and count as proof of skill.</p>
      <div className="rolepick" aria-label="Track">
        {tracks.filter(x => x.joined || x.id === tid).concat(tracks.filter(x => !x.joined && x.id !== tid)).map(x =>
          <button key={x.id} className={'chip' + (x.id === tid ? ' on' : '')} onClick={() => setTid(x.id)}>{x.name}</button>)}
      </div>
      {tr.id === 'health' && <div className="warnbox">Training simulations with fictional patients. Not medical advice.</div>}

      <div className="sec"><h3>Job simulations</h3><span className="note">3 to 8 min, +25 XP a day each</span></div>
      {sb.sims.length === 0 ? <Empty title="No simulations for this track yet" body="Try a case question or the AI interview below." /> : (
        <div className="simgrid">
          {sb.sims.map(s => (
            <Link key={s.skill_id} href={modeHref('sandbox', { skill: s.skill_id, track: tr.id })} className="sim lift">
              <span className="tag">{s.skill}</span>
              <b>{s.sims[0].title}</b>
              <span className="mini">{s.sims.slice(1, 3).map(x => x.title).join(', ') || KIND[s.sims[0].kind]}{s.sims.length > 3 ? ` and ${s.sims.length - 3} more` : ''}</span>
              <span className="row" style={{ justifyContent: 'space-between' }}><span className="mini">{s.sims.length} {s.sims.length === 1 ? 'task' : 'tasks'}</span><Icon n="arrow" size={16} /></span>
            </Link>
          ))}
        </div>
      )}

      {sb.cases.length > 0 && <>
        <div className="sec"><h3>Case questions</h3><span className="note">answer in your words, any language</span></div>
        <div className="cols2">{sb.cases.map(c => (
          <Link key={c.task_id} href={`/l/challenge?task=${c.task_id}&track=${tr.id}`} className="linkrow" style={{ textDecoration: 'none', alignItems: 'flex-start' }}>
            <span style={{ flex: 1 }}><span className="clamp2">{c.prompt}</span><span className="meta">{c.kind}, {c.skills.join(', ')}</span></span>
            <Icon n="arrow" size={16} />
          </Link>
        ))}</div>
      </>}

      {sb.canvas.length > 0 && <>
        <div className="sec"><h3>Experiments</h3><span className="note">build it, run it, meet the goal</span></div>
        <div className="simgrid">
          {sb.canvas.map(id => (
            <Link key={id} href={`/l/canvas?example=${id}&track=${tr.id}`} className="sim lift">
              <TrackIcon icon="lab" />
              <b>{CANVAS_TITLE[id] || id}</b>
              <span className="mini">Drag parts, change values and watch the result. Meet the goal for +25 XP.</span>
            </Link>
          ))}
        </div>
      </>}

      <div className="sec"><h3>Interview drill</h3></div>
      <div className="grid">
        {sb.interview_roles.map(r => (
          <Link key={r.role_id} href={modeHref('interview', { role: r.role_id })} className="sim lift">
            <TrackIcon icon="mic" />
            <b>{r.title}</b>
            <span className="mini">10 minute mock interview. Follow-up questions adapt to your answers.</span>
          </Link>
        ))}
      </div>
    </>
  )
}
