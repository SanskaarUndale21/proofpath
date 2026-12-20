'use client'
// "Verify it's you": consent, liveness (blink, turn both ways), then a face template made on this device.
// Only the numeric template is sent. No photo, no video. The learner can delete it here.
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import { Icon, useUI } from '@/components/ui'
import * as F from './face'
import './identity.css'

const STEP_TXT = {
  straight: ['Look straight at the camera', 'Keep your face inside the frame, mouth closed.'],
  blink: ['Blink once', 'A slow, full blink.'],
  turn1: ['Turn your head to one side', 'Slowly, then come back.'],
  turn2: ['Now turn to the other side', 'Slowly, then come back.'],
  done: ['Done', 'Making your face template on this device.'],
}
const ORDER = ['straight', 'blink', 'turn1', 'turn2']
const day = s => s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''

export default function VerifyMe() {
  const router = useRouter()
  const { toast } = useUI()
  const [me, setMe] = useState(null), [consent, setConsent] = useState(false)
  const [phase, setPhase] = useState('intro')   // intro | camera | saving | done | error
  const [err, setErr] = useState(''), [live, setLive] = useState(F.newLive()), [hint, setHint] = useState('')
  const [model, setModel] = useState('loading'), [test, setTest] = useState(null)
  const videoRef = useRef(null), streamRef = useRef(null), next = useRef('')

  const load = useCallback(() => api.idMe().then(setMe).catch(e => setErr(e.message)), [])
  useEffect(() => {
    load()
    const n = new URLSearchParams(window.location.search).get('next') || ''
    next.current = /^\/[a-z]/.test(n) && !n.startsWith('//') ? n : ''
    return () => streamRef.current?.getTracks().forEach(t => t.stop())
  }, [load])

  const stopCam = () => { streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null }

  async function start() {
    setErr(''); setLive(F.newLive()); setTest(null); setHint(''); setModel('loading')
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false })
    } catch {
      setErr('We could not open the camera. Allow camera access for this site and try again.'); setPhase('error'); return
    }
    setPhase('camera')
  }

  // Camera loop: ~10 frames a second through the face landmarker, feeding the liveness steps.
  useEffect(() => {
    if (phase !== 'camera') return
    let stop = false, timer, s = F.newLive(), stepAt = Date.now(), lastStep = s.step
    const v = videoRef.current
    if (v && streamRef.current) { v.srcObject = streamRef.current; v.play?.().catch(() => {}) }
    Promise.all([F.loadLandmarker('VIDEO'), F.loadEmbedder()]).then(([lm, emb]) => {
      if (stop) return
      setModel(emb ? 'ready' : 'geometry')
      const tick = () => {
        if (stop) return
        if (v.readyState >= 2) {
          let f = null
          try { f = F.read(F.detect(lm, v), v) } catch { /* skip frame */ }
          s = F.liveStep(s, f, () => F.appearance(emb, f, v))
          if (s.step !== lastStep) { lastStep = s.step; stepAt = Date.now() }
          setLive(s)
          setHint(!f || !f.faces ? 'We cannot see a face. Move into the light and face the camera.'
            : s.multi ? 'Only one person should be in view.'
            : f.iod < 40 ? 'Come a little closer.'
            : s.step === 'straight' && !F.frontal(f) ? 'Face the camera straight, head level.'
            : s.step === 'straight' && !f.neutral ? 'Close your mouth and relax your face.'
            : Date.now() - stepAt > 15000 ? 'Take your time. Good light from the front helps.' : '')
          if (s.step === 'done') { finish(s); return }
        }
        timer = setTimeout(tick, 100)
      }
      tick()
    }).catch(() => { if (!stop) { setErr('The face model did not load. Check your internet and try again.'); setPhase('error'); stopCam() } })
    return () => { stop = true; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  async function finish(s) {
    setPhase('saving')
    const desc = F.makeDescriptor(s.geos, s.apps)
    const template = F.encode(desc)
    try {
      const st = await api.idEnroll({ template, consent: true, liveness: { blink: true, turn_left: true, turn_right: true } })
      // quick self-test with fresh frames, so the learner sees the check working (not saved)
      const r = await F.checkVideo(videoRef.current, template, { frames: 5, gap: 250 }).catch(() => null)
      setTest(r); stopCam()
      setMe({ ...st, template }); setPhase('done')
    } catch (e) { setErr(e.message); setPhase('error'); stopCam() }
  }

  async function remove() {
    if (!confirm('Delete your face template and all identity check results?')) return
    await api.idDelete(); toast('Face template deleted'); load(); setPhase('intro')
  }

  const enrolled = me?.identity_checked
  const stepIdx = ORDER.indexOf(live.step)
  return (
    <div className="idv">
      <div className="kicker">Identity</div>
      <h1>Verify it&apos;s you</h1>
      <p className="muted">A 20 second check so employers know the person in your interviews and challenges is you. It runs on this device.</p>

      {phase === 'intro' && <>
        {enrolled && <div className="card idv-status">
          <div className="idbadge"><Icon n="face" size={14} /> Identity checked on device</div>
          <p className="note">Verified {day(me.enrolled_at)}. {me.checks ? `${me.checks} session ${me.checks === 1 ? 'check' : 'checks'}` : 'No session checks yet'}{me.flags ? `, ${me.flags} flagged for review` : ''}.</p>
          <div className="row">
            <button className="btn ghost sm" onClick={() => { setConsent(true); start() }}><Icon n="again" size={16} /> Verify again</button>
            <button className="btn ghost sm bad-t" onClick={remove}>Delete my face template</button>
          </div>
        </div>}
        {!enrolled && <>
          <ol className="idv-how">
            <li><b>Look, blink, turn.</b> This shows a real person is there, not a photo.</li>
            <li><b>A face template is made on your phone.</b> It is a list of numbers about your face shape. A photo cannot be rebuilt from it.</li>
            <li><b>During interviews and challenges</b> your face is compared with it every minute, on your phone. Only the match score is sent.</li>
          </ol>
          <div className="card idv-consent">
            <label className="idv-check">
              <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
              <span>{me?.consent_text || 'I agree that ProofPath measures my face on this device. Only a numeric face template is saved, never a photo or video. I can delete it at any time.'}</span>
            </label>
            <button className="btn block" disabled={!consent} onClick={start}><Icon n="cam" size={18} /> Start camera</button>
          </div>
          <div className="note idv-honest">
            Honest limits: this is a light check, not a bank grade face ID. Very different light, glasses or a new beard can cause a false flag, and a close look-alike may pass.
            A flag only asks a person to review. It never fails you on its own. You can skip this; your proof still counts.
          </div>
        </>}
      </>}

      {(phase === 'camera' || phase === 'saving') && <div className="card idv-cam">
        <div className={'idv-view' + (live.multi || hint.startsWith('We cannot') ? ' warn' : '')}>
          <video ref={videoRef} autoPlay muted playsInline aria-label="Camera preview, stays on this device" />
          <div className="idv-oval" aria-hidden="true" />
          {model === 'loading' && <div className="idv-load">Loading the face model, about 8 MB once</div>}
        </div>
        <div className="idv-step" aria-live="polite">
          <b>{STEP_TXT[live.step][0]}</b>
          <span className="muted">{phase === 'saving' ? 'Saving your template.' : hint || STEP_TXT[live.step][1]}</span>
        </div>
        <ol className="idv-steps">
          {ORDER.map((k, i) => <li key={k} className={i < stepIdx || live.step === 'done' ? 'ok' : i === stepIdx ? 'on' : ''}>
            {i < stepIdx || live.step === 'done' ? <Icon n="tick" size={14} /> : i + 1} {['Look', 'Blink', 'Turn', 'Turn back'][i]}
          </li>)}
        </ol>
        {live.step === 'straight' && <div className="meter" aria-label="Collecting face frames"><i style={{ width: Math.min(100, live.geos.length / 12 * 100) + '%' }} /></div>}
        <button className="btn ghost sm" onClick={() => { stopCam(); setPhase('intro') }}>Cancel</button>
      </div>}

      {phase === 'done' && <div className="card hot idv-done">
        <div className="idbadge big"><Icon n="face" size={18} /> Identity checked on device</div>
        <p>Your face template is saved. No photo left this phone.</p>
        {test && <p className="note">Quick test right now: {test.result === 'pass' ? 'match' : test.result === 'flag' ? 'no match, try again in better light' : 'no clear face'}
          {test.similarity != null ? ` (score ${test.similarity.toFixed(2)}, pass at ${F.THRESHOLD})` : ''}.</p>}
        <div className="row">
          {next.current ? <button className="btn" onClick={() => router.push(next.current)}>Continue <Icon n="arrow" size={16} /></button>
            : <Link className="btn" href="/l/me">Back to me</Link>}
          <button className="btn ghost sm" onClick={() => { setPhase('intro'); load() }}>Done</button>
        </div>
      </div>}

      {phase === 'error' && <div className="card idv-err" role="alert">
        <p className="bad-t">{err}</p>
        <div className="row">
          <button className="btn sm" onClick={start}>Try again</button>
          <button className="btn ghost sm" onClick={() => setPhase('intro')}>Back</button>
        </div>
      </div>}

      {phase === 'intro' && next.current && <Link className="note idv-skip" href={next.current}>Skip for now</Link>}
    </div>
  )
}
