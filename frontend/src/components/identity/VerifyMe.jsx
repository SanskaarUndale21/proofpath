'use client'
// "Verify it's you": consent, liveness (blink, turn both ways), then a face template made on this device.
// Only the numeric template is sent. No photo, no video. The learner can delete it here.
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import { Icon, useUI } from '@/components/ui'
import { useT } from '@/lib/i18n'
import * as F from './face'
import './identity.css'

// Step titles and hints: id.step.<step> / id.stepD.<step>; live hints: id.h.<key> (lib/i18n/interview.js).
const ORDER = ['straight', 'blink', 'turn1', 'turn2']
const STEP_SHORT = ['id.s.look', 'id.s.blink', 'id.s.turn', 'id.s.turnBack']

export default function VerifyMe() {
  const t = useT()
  const day = s => (s ? t.dateTime(s, { year: 'numeric' }) : '')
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
      setErr('id.errCam'); setPhase('error'); return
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
          setHint(!f || !f.faces ? 'noFace'
            : s.multi ? 'multi'
            : f.iod < 40 ? 'closer'
            : s.step === 'straight' && !F.frontal(f) ? 'straight'
            : s.step === 'straight' && !f.neutral ? 'mouth'
            : Date.now() - stepAt > 15000 ? 'time' : '')
          if (s.step === 'done') { finish(s); return }
        }
        timer = setTimeout(tick, 100)
      }
      tick()
    }).catch(() => { if (!stop) { setErr('id.errModel'); setPhase('error'); stopCam() } })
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
    if (!confirm(t('id.confirmDel'))) return
    await api.idDelete(); toast(t('id.deleted')); load(); setPhase('intro')
  }

  const enrolled = me?.identity_checked
  const stepIdx = ORDER.indexOf(live.step)
  return (
    <div className="idv">
      <div className="kicker">{t('id.kicker')}</div>
      <h1>{t('id.title')}</h1>
      <p className="muted">{t('id.lede')}</p>

      {phase === 'intro' && <>
        {enrolled && <div className="card idv-status">
          <div className="idbadge"><Icon n="face" size={14} /> {t('id.checked')}</div>
          <p className="note">{t('id.verifiedOn', { date: day(me.enrolled_at) })} {me.checks ? t('id.checks', { n: me.checks }) : t('id.noChecks')}{me.flags ? t('id.flagged', { n: me.flags }) : ''}.</p>
          <div className="row">
            <button className="btn ghost sm" onClick={() => { setConsent(true); start() }}><Icon n="again" size={16} /> {t('id.again')}</button>
            <button className="btn ghost sm bad-t" onClick={remove}>{t('id.delete')}</button>
          </div>
        </div>}
        {!enrolled && <>
          <ol className="idv-how">
            <li><b>{t('id.how1b')}</b> {t('id.how1')}</li>
            <li><b>{t('id.how2b')}</b> {t('id.how2')}</li>
            <li><b>{t('id.how3b')}</b> {t('id.how3')}</li>
          </ol>
          <div className="card idv-consent">
            <label className="idv-check">
              <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
              <span>{me?.consent_text ? t.p(me.consent_text) : t('id.consent')}</span>
            </label>
            <button className="btn block" disabled={!consent} onClick={start}><Icon n="cam" size={18} /> {t('id.startCam')}</button>
          </div>
          <div className="note idv-honest">
            {t('id.honest1')} {t('id.honest2')}
          </div>
        </>}
      </>}

      {(phase === 'camera' || phase === 'saving') && <div className="card idv-cam">
        <div className={'idv-view' + (live.multi || hint === 'noFace' ? ' warn' : '')}>
          <video ref={videoRef} autoPlay muted playsInline aria-label={t('id.camAria')} />
          <div className="idv-oval" aria-hidden="true" />
          {model === 'loading' && <div className="idv-load">{t('id.loadingModel')}</div>}
        </div>
        <div className="idv-step" aria-live="polite">
          <b>{t('id.step.' + live.step)}</b>
          <span className="muted">{phase === 'saving' ? t('id.saving') : hint ? t('id.h.' + hint) : t('id.stepD.' + live.step)}</span>
        </div>
        <ol className="idv-steps">
          {ORDER.map((k, i) => <li key={k} className={i < stepIdx || live.step === 'done' ? 'ok' : i === stepIdx ? 'on' : ''}>
            {i < stepIdx || live.step === 'done' ? <Icon n="tick" size={14} /> : t.num(i + 1)} {t(STEP_SHORT[i])}
          </li>)}
        </ol>
        {live.step === 'straight' && <div className="meter" aria-label={t('id.collecting')}><i style={{ width: Math.min(100, live.geos.length / 12 * 100) + '%' }} /></div>}
        <button className="btn ghost sm" onClick={() => { stopCam(); setPhase('intro') }}>{t('c.cancel')}</button>
      </div>}

      {phase === 'done' && <div className="card hot idv-done">
        <div className="idbadge big"><Icon n="face" size={18} /> {t('id.checked')}</div>
        <p>{t('id.saved')}</p>
        {test && <p className="note">{t('id.quickTest', { r: t(test.result === 'pass' ? 'id.r.pass' : test.result === 'flag' ? 'id.r.flag' : 'id.r.none') })}
          {test.similarity != null ? t('id.score', { s: t.num(test.similarity, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), th: t.num(F.THRESHOLD, { maximumFractionDigits: 2 }) }) : ''}.</p>}
        <div className="row">
          {next.current ? <button className="btn" onClick={() => router.push(next.current)}>{t('c.continue')} <Icon n="arrow" size={16} /></button>
            : <Link className="btn" href="/l/me">{t('id.backToMe')}</Link>}
          <button className="btn ghost sm" onClick={() => { setPhase('intro'); load() }}>{t('done')}</button>
        </div>
      </div>}

      {phase === 'error' && <div className="card idv-err" role="alert">
        <p className="bad-t">{err.startsWith('id.') ? t(err) : err}</p>
        <div className="row">
          <button className="btn sm" onClick={start}>{t('c.tryAgain')}</button>
          <button className="btn ghost sm" onClick={() => setPhase('intro')}>{t('back')}</button>
        </div>
      </div>}

      {phase === 'intro' && next.current && <Link className="note idv-skip" href={next.current}>{t('id.skip')}</Link>}
    </div>
  )
}
