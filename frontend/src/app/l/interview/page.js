'use client'
// AI interview as a video call: lobby (job, interviewer, device check) -> full-screen room -> debrief.
// The interviewer is an agent: each question is planned from the job, the resume and the candidate's project,
// and adapts to every answer. The room shows why each question was asked.
import { Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { api, getMeta, roleTitle } from '@/lib/api'
import { useLang, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { recordInterviewConsent } from '@/lib/api_account'
import { PERSONAS } from '@/components/Avatar'
import RealAvatar from '@/components/RealAvatar'
import { MIC_ERR, unlockAudio, useBargeIn, useListener, useSpeaker, voiceLog } from '@/components/voice'
import Delta from '@/components/Delta'
import { Icon } from '@/components/ui'
import { useProctor } from '@/components/proctor'
import IntegrityGrid from '@/components/Integrity'
import { IntegrityRules, MyIntegrity } from '@/components/integrity/Timeline'
import '@/components/interview.css'

const STAGES = [['warmup', 'Warm-up'], ['job', 'Job'], ['resume', 'Resume'], ['project', 'Project'], ['wrap', 'Wrap-up']]
const CAT = Object.fromEntries(STAGES)
const MOVE = { harder: 'Went deeper', 'probe:example': 'Asked for an example', 'probe:reasoning': 'Asked why', 'probe:tradeoff_or_check': 'Asked how you checked',
  challenge: 'Challenged a claim', easier: 'Made it easier', next: 'Moved on' }
const KIND = { main: 'New topic', harder: 'Deeper follow-up', probe: 'Follow-up', easier: 'Simpler version', challenge: 'Checking a claim' }
const CRIT = { example: 'real example', reasoning: 'reasoning (why)', tradeoff_or_check: 'risks / how to check', specific: 'specific details' }
const TIP = { example: 'Add one real example: something you built, saw or fixed.', reasoning: 'Say why: "I would do X because Y".',
  tradeoff_or_check: 'Say what could go wrong and how you would check it worked.', specific: 'Use concrete details: names of tools, files, numbers, steps.' }
const FILL = { en: ['Okay.', 'Mm-hmm.', 'Got it.', 'Right.'], hi: ['ठीक है।', 'अच्छा।', 'हम्म।'], kn: ['ಸರಿ.', 'ಹೂಂ.', 'ಅರ್ಥ ಆಯಿತು.'] }
const FILLERS = /\b(um+|uh+|erm|like|basically|actually|you know|sort of|kind of|matlab)\b|मतलब|अं+|हम्म|ಅಂದ್ರೆ|ಅಂದರೆ/gi
const HEDGES = /\b(maybe|probably|i think|i guess|perhaps)\b|शायद|ಬಹುಶಃ/gi
const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
// Display text: the English maps above stay as fallback; hi/kn come from lib/i18n/interview.js (iv.st.*, iv.mv.*, iv.kd.*, iv.cr.*, iv.tip.*).
const tr = (t, pre, k, en) => (k != null && t.has(pre + k) ? t(pre + k) : en)

function InterviewInner() {
  const [phase, setPhase] = useState('lobby')
  const [cfg, setCfg] = useState({ persona: 'meera', style: 'standard', length: 'standard', voice: true, cam: true })
  const [res, setRes] = useState(null)
  const sp = useSearchParams(), appId = sp.get('app'), roleQ = sp.get('role') // ?role= from a track or the Sandbox: practise for that role
  const { user } = useAuth()
  const [job, setJob] = useState(null), [live, setLive] = useState(false), [role, setRole] = useState(null)
  useEffect(() => {
    api.avatarStatus().then(r => setLive(r.enabled)).catch(() => {})
    if (appId) api.myApplications().then(a => setJob(a.find(x => x.id === appId) || null)).catch(() => {})
    const lid = user?.learner_id
    if (lid) Promise.all([api.profile(lid), getMeta()]).then(([p, m]) => setRole(m.roles.find(r => r.role_id === (roleQ || p.target_role)) || null)).catch(() => {})
  }, [appId, roleQ, user?.learner_id])
  const cfgx = { ...cfg, app: appId, job, role }
  if (phase === 'lobby') return <Lobby cfg={cfgx} setCfg={setCfg} live={live} onEnter={() => setPhase('room')} />
  if (phase === 'room') return <Room cfg={cfgx} onDone={r => { setRes(r); setPhase('debrief') }} onLeave={() => setPhase('lobby')} />
  return <Debrief res={res} persona={cfg.persona} job={job} onAgain={() => { setRes(null); setPhase('lobby') }} />
}

/* ------------------------------------------------------------------ lobby */
function Lobby({ cfg, setCfg, live, onEnter }) {
  const t = useT()
  const set = (k, v) => setCfg({ ...cfg, [k]: v })
  const Seg = ({ k, opts }) => (
    <div className="iv-seg" role="radiogroup">
      {opts.map(([v, label]) => <button key={String(v)} role="radio" aria-checked={cfg[k] === v} className={cfg[k] === v ? 'on' : ''} onClick={() => set(k, v)}>{label}</button>)}
    </div>
  )
  const title = cfg.job?.job.title || cfg.role?.title
  return (
    <div className="iv-lobby">
      <div className="closebar"><Link href="/l" aria-label={t('close')}><Icon n="x" /></Link><span className="kicker">{t('interview')}</span></div>
      <header className="iv-head">
        <h1>{t('iv.meet')}</h1>
        <p className="muted">{t(cfg.job ? 'iv.ledeJob' : 'iv.ledeRole')}</p>
      </header>

      <section className="iv-jobcard">
        <div>
          <div className="iv-label">{t(cfg.job ? 'iv.forJob' : 'iv.practiceFor')}</div>
          <h2>{title || t('iv.targetRole')}</h2>
          {cfg.job && <div className="muted">{cfg.job.job.org}{cfg.job.job.location ? `, ${cfg.job.job.location}` : ''}</div>}
        </div>
        <ul className="iv-flow">
          {STAGES.map(([k, l], i) => <li key={k}><b>{i + 1}</b>{tr(t, 'iv.st.', k, l)}</li>)}
        </ul>
        {cfg.job && <p className="note">{t('iv.resultGoes')}</p>}
      </section>

      <div className="iv-label" style={{ marginTop: 18 }}>{t('iv.choose')}</div>
      <div className="iv-people">
        {Object.values(PERSONAS).map(p => (
          <button key={p.id} className={'iv-person' + (cfg.persona === p.id ? ' on' : '')} onClick={() => set('persona', p.id)} aria-pressed={cfg.persona === p.id}>
            <img src={p.photo} alt="" loading="lazy" />
            <span className="iv-person-txt">
              <b>{p.name}</b>
              <span className="iv-role">{tr(t, 'avatar.role.', p.id, p.role)}</span>
              <span className="note">{tr(t, 'avatar.blurb.', p.id, p.blurb)}</span>
            </span>
            {cfg.persona === p.id && <span className="iv-tick"><Icon n="tick" size={16} /></span>}
          </button>
        ))}
      </div>
      {live && <p className="note"><Icon n="cam" size={14} /> {t(cfg.persona === 'arjun' ? 'iv.liveNote.m' : 'iv.liveNote.f', { name: PERSONAS[cfg.persona].first })}</p>}

      <div className="iv-settings">
        <div><div className="iv-label">{t('iv.pressure')}</div><Seg k="style" opts={[['supportive', t('iv.supportive')], ['standard', t('iv.standard')], ['demanding', t('iv.demanding')]]} /></div>
        <div><div className="iv-label">{t('iv.length')}</div><Seg k="length" opts={[['short', t('c.minutes', { n: 5 })], ['standard', t('c.minutes', { n: 10 })], ['long', t('c.minutes', { n: 15 })]]} /></div>
        <div><div className="iv-label">{t('iv.answerBy')}</div><Seg k="voice" opts={[[true, t('iv.speaking')], [false, t('iv.typing')]]} /></div>
        <div><div className="iv-label">{t('iv.camera')}</div><Seg k="cam" opts={[[true, t('iv.camOnV')], [false, t('iv.camOffP')]]} /></div>
      </div>
      <p className="note">{t('iv.pressureNote')}</p>

      <DeviceCheck persona={cfg.persona} cam={cfg.cam} />

      <details className="iv-rules">
        <summary><Icon n="lock" size={16} /> {t('iv.rulesSum')}</summary>
        <ul>
          <li>{t('iv.rule1')}</li>
          <li>{t('iv.rule2')}</li>
          <li>{t('iv.rule3')}</li>
          <li>{t('iv.rule4')}</li>
        </ul>
      </details>
      <IntegrityRules mode="full" mic={!cfg.voice} />

      <button className="btn block iv-join" onClick={() => { unlockAudio(); recordInterviewConsent(cfg); document.documentElement.requestFullscreen?.().catch(() => {}); onEnter() }}>
        <Icon n="cam" size={20} /> {t('iv.join', { name: PERSONAS[cfg.persona].first })}
      </button>
      <div className="note" style={{ textAlign: 'center', marginTop: 8 }}>{t('iv.tip2g')}</div>
    </div>
  )
}

// Camera preview, live mic level and a voice sample, before joining.
function DeviceCheck({ persona, cam }) {
  const { lang } = useLang(), t = useT()
  const voice = useSpeaker(lang, persona)
  const vid = useRef(null)
  const [lvl, setLvl] = useState(0), [err, setErr] = useState(null), [on, setOn] = useState(false)
  useEffect(() => {
    if (!on) return
    let s, raf = 0, dead = false
    navigator.mediaDevices?.getUserMedia({ video: cam ? { width: 320, height: 240 } : false, audio: { echoCancellation: true } }).then(x => {
      if (dead) return x.getTracks().forEach(tr => tr.stop())
      s = x; if (vid.current && cam) vid.current.srcObject = x
      const ac = new (window.AudioContext || window.webkitAudioContext)(), an = ac.createAnalyser(); an.fftSize = 512
      ac.createMediaStreamSource(x).connect(an); const td = new Uint8Array(an.fftSize)
      const loop = () => { an.getByteTimeDomainData(td); let e = 0; for (const v of td) e += ((v - 128) / 128) ** 2; setLvl(Math.min(1, Math.sqrt(e / td.length) * 6)); raf = requestAnimationFrame(loop) }
      loop()
    }).catch(e => setErr(e.name === 'NotFoundError' ? 'nomic' : 'blocked'))
    return () => { dead = true; cancelAnimationFrame(raf); s?.getTracks().forEach(tr => tr.stop()) }
  }, [on, cam])
  const sample = { en: `Hi, I am ${PERSONAS[persona].first}. Can you hear me clearly?`, hi: 'नमस्ते। क्या आप मुझे साफ़ सुन पा रहे हैं?', kn: 'ನಮಸ್ಕಾರ. ನನ್ನ ಧ್ವನಿ ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸುತ್ತಿದೆಯೇ?' }[lang]
  return (
    <section className="iv-check">
      <div className="iv-check-cam">
        {on && cam ? <video ref={vid} autoPlay muted playsInline /> : <div className="iv-check-off"><Icon n={cam ? 'cam' : 'camoff'} size={28} /><span>{t(cam ? 'iv.camPreview' : 'iv.camOff')}</span></div>}
      </div>
      <div className="iv-check-side">
        <div className="iv-label">{t('iv.checkSetup')}</div>
        {!on ? <button className="btn ghost sm" onClick={() => setOn(true)}><Icon n="mic" size={16} /> {t('iv.testCam')}</button>
          : <div className="iv-meter" aria-label={t('iv.micLevel')}><i style={{ width: Math.round(lvl * 100) + '%' }} /></div>}
        {on && !err && <div className="note">{t(lvl > .08 ? 'iv.hearYou' : 'iv.saySomething')}</div>}
        {err && <div className="micline bad"><Icon n="micoff" size={15} /> {tr(t, 'iv.micErr.', err, MIC_ERR[err])}</div>}
        <button className="btn ghost sm" disabled={voice.speaking} onClick={() => { unlockAudio(); voice.say(sample) }}>
          <Icon n="sound" size={16} /> {voice.speaking ? t('iv.playing') : t('iv.hearVoice', { name: PERSONAS[persona].first })}</button>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ room */
function Room({ cfg, onDone, onLeave }) {
  const { lang } = useLang(), t = useT()
  const { user } = useAuth()
  const roleQ = useSearchParams().get('role')
  const P = PERSONAS[cfg.persona]
  const voice = useSpeaker(lang, cfg.persona)
  const [avatar, setAvatar] = useState('connecting')   // connecting | ready | failed
  const avatarP = useRef(null)
  if (!avatarP.current) { let r; avatarP.current = new Promise(x => { r = x }); avatarP.current.resolve = r }
  const [speak, setSpeak] = useState(() => { try { return localStorage.getItem('pp_speak') || lang } catch { return lang } })
  const mic = useListener(speak)
  const [iv, setIv] = useState(null), [q, setQ] = useState(null), [caption, setCaption] = useState('')
  const [plan, setPlan] = useState([]), [why, setWhy] = useState(null), [showWhy, setShowWhy] = useState(false)
  const [busy, setBusy] = useState(false), [cc, setCc] = useState(true), [muted, setMuted] = useState(false), [camOn, setCamOn] = useState(cfg.cam)
  const [typing, setTyping] = useState(!cfg.voice), [secs, setSecs] = useState(0), [now, setNow] = useState(Date.now())
  const [turn, setTurn] = useState(0), [stream, setStream] = useState(null), [ending, setEnding] = useState(false)
  const log = useRef([]), qEndAt = useRef(0), typeAt = useRef(0), t0 = useRef(Date.now()), sayText = useRef(''), started = useRef(false)
  const videoRef = useRef(null)
  const useMic = !typing && mic.supported && !muted
  // background voice check: only while the candidate types (the mic is not their answer) and the interviewer is quiet
  const [audio, setAudio] = useState(null)
  const quietRef = useRef(true)
  quietRef.current = typing && !voice.speaking
  const pr = useProctor({ kind: 'interview', sessionId: iv?.interview_id || null, active: true, videoRef,
    camera: !!stream, audioStream: audio, quietRef, identityRef: iv?.interview_id || null })
  useEffect(() => {
    if (!typing || !navigator.mediaDevices) { setAudio(null); return }
    let s
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false }).then(x => { s = x; setAudio(x) }).catch(() => {})
    return () => s?.getTracks().forEach(tr => tr.stop())
  }, [typing])

  useEffect(() => {
    const h = setInterval(() => { setSecs(Math.round((Date.now() - t0.current) / 1000)); setNow(Date.now()) }, 500)
    const to = setTimeout(() => avatarP.current.resolve('timeout'), 14000)   // never wait forever for the face
    return () => { clearInterval(h); clearTimeout(to); voice.stop() }
  }, [])
  useEffect(() => {
    if (!camOn || !navigator.mediaDevices) { setStream(null); return }
    let s
    navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 }, audio: false }).then(x => { s = x; setStream(x) }).catch(() => {})
    return () => s?.getTracks().forEach(tr => tr.stop())
  }, [camOn])
  useEffect(() => { if (videoRef.current && stream) videoRef.current.srcObject = stream }, [stream])

  const useMicRef = useRef(useMic)
  useEffect(() => { useMicRef.current = useMic; if (!useMic) mic.stop() }, [useMic])

  async function speakThen(text, showCaption = text) {
    sayText.current = text
    setCaption(showCaption)
    mic.stop()
    await voice.say(text)
    qEndAt.current = Date.now(); typeAt.current = 0
    // short gap so the mic does not catch the tail of the interviewer's voice from the speakers
    if (useMicRef.current) { mic.reset(); setTimeout(() => { if (useMicRef.current) mic.start() }, 450) }
  }

  useEffect(() => {
    if (started.current) return   // dev double-mount: one interview, one voice
    started.current = true
    FILL[lang].forEach(f => voice.prefetch(f))
    ;(async () => {
      setCaption(t('iv.connecting', { name: P.first }))
      const r = await api.ivStart({ learner_id: user.learner_id, lang, persona: cfg.persona, length: cfg.length, style: cfg.style, app_id: cfg.app || undefined,
        role_id: !cfg.app && roleQ ? roleQ : undefined })
      setIv(r); setQ(r.question); setPlan(r.plan || []); setWhy({ cat: r.question.cat, text: r.question.why, kind: 'main' })
      voice.prefetch(r.say)
      await avatarP.current
      await speakThen(r.say, r.question.text)
    })().catch(e => setCaption(t('iv.couldNotStart') + ' ' + e.message))
  }, [])

  async function send() {
    const text = mic.text.trim(); if (!text || busy) return
    const sentAt = Date.now()
    const spoke = !typing && mic.firstAt > 0
    const startAt = spoke ? mic.firstAt : (typeAt.current || sentAt)
    mic.stop(); setBusy(true)
    const fill = FILL[lang][log.current.length % FILL[lang].length]
    const filler = voice.say(fill)   // real-time feel: react at once while the next question is generated
    try {
      pr.answered(text, sentAt - startAt, { voice: spoke, item: q?.task_id || '' })
      const r = await api.ivAnswer(iv.interview_id, { text, mode: spoke ? 'voice' : 'text', ms: sentAt - qEndAt.current, integrity: pr.report() })
      const words = text.split(/\s+/).filter(Boolean).length
      log.current.push({ q: q.text, kind: q.kind, cat: q.cat || r.last.cat, askedWhy: q.why, a: text, words, voice: spoke, thinkMs: Math.max(0, startAt - qEndAt.current),
        talkMs: Math.max(1, sentAt - startAt), fillers: (text.match(FILLERS) || []).length, hedges: (text.match(HEDGES) || []).length, ...r.last })
      setTurn(r.turn); mic.reset(); setQ(r.question); if (r.plan) setPlan(r.plan)
      if (r.question) setCaption(r.question.text)
      if (r.question) setWhy({ cat: r.question.cat, text: r.question.why || r.last.why, kind: r.question.kind, move: r.last.move, moveWhy: r.last.why, by: r.last.by })
      await filler
      if (r.done) {
        const fin = await api.ivFinish(iv.interview_id)
        api.progress(user.learner_id, { kind: 'interview', ref: iv.interview_id, minutes: Math.round((Date.now() - t0.current) / 60000) }).catch(() => {})
        setBusy(false)
        await speakThen(r.say)
        return onDone({ log: log.current, elapsed: Math.round((Date.now() - t0.current) / 1000), fin, iid: iv.interview_id })
      }
      setBusy(false)
      await speakThen(r.say, r.question.text)
    } catch (e) { setBusy(false); setCaption(t('iv.netProblem') + ' ' + e.message) }
  }

  async function endEarly() {
    if (ending) return
    setEnding(true); voice.stop(); mic.stop()
    if (log.current.length && iv) { const fin = await api.ivFinish(iv.interview_id).catch(() => ({})); onDone({ log: log.current, elapsed: secs, fin, iid: iv.interview_id }) }
    else onLeave()
  }

  // barge-in: the candidate starts talking (or typing) while the interviewer speaks -> the interviewer stops
  const interrupt = () => { if (voice.speaking) { voiceLog('interrupted'); voice.stop() } }
  // Voice barge-in is off by default: on speakers the mic hears the interviewer's own voice and cut her off
  // mid-sentence (voice cutting, frozen video, mic flipping on and off). Typing or the mic button still interrupt.
  const bargeOk = typeof window !== 'undefined' && localStorage.getItem('pp_bargein') === '1'
  useBargeIn(bargeOk && voice.speaking && useMic && !busy, interrupt)

  // auto-send after a pause in speech
  const silence = useMic && mic.on && mic.text && mic.lastAt && !voice.speaking && !busy ? now - mic.lastAt : 0
  // auto-send is opt-in: a pause between sentences must never submit a half answer
  const [autoSend, setAutoSend] = useState(() => { try { return localStorage.getItem('pp_autosend') === '1' } catch { return false } })
  const AUTO = 8000
  useEffect(() => { if (autoSend && silence > AUTO) send() }, [autoSend && silence > AUTO])

  const state = voice.speaking ? 'speaking' : busy ? 'thinking' : mic.on ? 'listening' : 'idle'
  const label = { speaking: t('iv.isSpeaking', { name: P.first }), thinking: t('iv.isThinking', { name: P.first }), listening: t('iv.listeningYou'), idle: t(typing ? 'iv.yourTurnType' : 'iv.yourTurn') }[state]
  const stageIdx = Math.max(0, STAGES.findIndex(([k]) => k === (q?.cat || 'warmup')))
  const doneCats = new Set(log.current.map(x => x.cat))
  const planCats = new Set(plan.map(p => p.cat))

  return (
    <div className="ivr" data-theme="dark">
      <div className="ivr-top">
        <div className="ivr-title"><b>{P.name}</b><span>{tr(t, 'avatar.role.', cfg.persona, P.role)}{iv?.job?.title ? ` · ${iv.job.title}` : ''}</span></div>
        <span className={'ivr-state ' + state} aria-live="polite"><i /><span className="l">{label}</span><span className="s">{t({ speaking: 'iv.s.speaking', thinking: 'iv.s.thinking', listening: 'iv.s.listening', idle: 'iv.yourTurn' }[state])}</span></span>
        <span className="ivr-meta">{t('iv.q')} {Math.min(turn + 1, iv?.max_turns || 7)}/{iv?.max_turns || '…'}</span>
        <span className="ivr-meta ivr-time">{fmt(secs)}</span>
        <ProctorBar pr={pr} cam={!!stream} />
      </div>
      <ol className="ivr-plan" aria-label={t('iv.plan')}>
        {STAGES.map(([k, l], i) => {
          const cur = q && q.cat === k, done = !cur && (doneCats.has(k) && i < stageIdx)
          const skip = plan.length > 0 && !planCats.has(k) && k !== 'wrap'
          return <li key={k} className={(cur ? 'cur' : done ? 'done' : '') + (skip ? ' skip' : '')}><span>{done ? <Icon n="tick" size={12} /> : i + 1}</span>{tr(t, 'iv.st.', k, l)}</li>
        })}
      </ol>

      <div className="ivr-stage">
        <div className={'ivr-tile' + (voice.speaking ? ' speaking' : '')}>
          {avatar !== 'failed'
            ? <RealAvatar persona={cfg.persona} photo={P.photo} name={P.name}
                onReady={() => { setAvatar('ready'); avatarP.current.resolve('ready') }}
                onFail={() => { setAvatar('failed'); avatarP.current.resolve('failed') }} />
            : <div className="ivr-photo"><img src={P.photo} alt={t('avatar.alt', { name: P.name })} /></div>}
          <div className="ivr-plate"><b>{P.name}</b><span>{tr(t, 'avatar.role.', cfg.persona, P.role)}</span></div>
          {why && <div className={'ivr-why' + (showWhy ? ' open' : '')}>
            <button onClick={() => setShowWhy(!showWhy)} aria-expanded={showWhy}>
              <span className="ivr-cat">{tr(t, 'iv.st.', why.cat, CAT[why.cat] || t('iv.st.job'))}</span>{tr(t, 'iv.kd.', why.kind, KIND[why.kind] || t('iv.question'))} <Icon n="help" size={14} />
            </button>
            {showWhy && <div className="ivr-why-body">
              <div className="iv-label">{t('iv.whyQ')}</div>
              <p>{why.text || t('iv.plannedFrom')}</p>
              {why.move && why.moveWhy !== why.text && <p className="note">{tr(t, 'iv.mv.', why.move, MOVE[why.move] || why.move)}{t(why.by === 'agent' ? 'iv.decidedLive' : 'iv.fixedRule')}: {why.moveWhy}</p>}
            </div>}
          </div>}
          {pr.alert && <div className="proctor-alert" role="alert"><Icon n="alert" size={16} /> {t.p(pr.alert)}</div>}
          {pr.locked && <div className="lockscreen"><div>
            <Icon n="lock" size={36} />
            <h2>{t('iv.paused')}</h2>
            <p className="muted">{t(pr.locked === 'hidden' ? 'iv.leftTab' : 'iv.leftFs')} {t('iv.comeBack')}</p>
            <button className="btn" onClick={pr.resume}>{t('iv.return')}</button>
          </div></div>}
          {q?.code && <div className="share"><div className="note" style={{ marginBottom: 4 }}>{t('iv.shared')}</div><pre>{q.code}</pre></div>}
          <div className={'ivr-pip' + (['none', 'multi', 'away'].includes(pr.face) ? ' flag' : mic.on && mic.lastAt && now - mic.lastAt < 800 ? ' talking' : '')}>
            {stream ? <video ref={videoRef} autoPlay muted playsInline /> : <div className="me">{(user.learner?.display_name || 'Y')[0]}</div>}
            <span className="lbl">{t(muted ? 'iv.youMuted' : 'iv.you')}</span>
          </div>
        </div>
        {cc && caption && <div className="ivr-cc" aria-live="polite">{caption}</div>}
        {voice.noVoice && <div className="ivr-note"><Icon n="cc" size={14} /> {t('iv.noVoice')}</div>}
        {voice.deviceVoice && avatar === 'failed' && <div className="ivr-note"><Icon n="sound" size={14} /> {t('iv.deviceVoice')}</div>}
      </div>

      <div className="ivr-say">
        <textarea value={mic.text} aria-label={t('answer')}
          placeholder={t(useMic ? (state === 'listening' ? 'iv.phSpeak' : 'iv.phWait') : 'iv.typeAnswer')}
          onKeyDown={e => { pr.inputProps.onKeyDown(e); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send() }} onBeforeInput={pr.inputProps.onBeforeInput}
          onChange={e => { interrupt(); if (!typeAt.current) typeAt.current = Date.now(); pr.inputProps.onInputLen(e.target.value.length); mic.setText(e.target.value) }} />
        <div className="ivr-microw">
          <MicStatus mic={mic} useMic={useMic} speaking={voice.speaking} />
          {useMic && <label className="ivr-speak">{t('iv.speakIn')}
            <select value={speak} onChange={e => { const v = e.target.value; setSpeak(v); try { localStorage.setItem('pp_speak', v) } catch { } if (mic.on) { mic.stop(); setTimeout(() => mic.start(), 250) } }}>
              <option value="en">English</option><option value="hi">हिन्दी</option><option value="kn">ಕನ್ನಡ</option>
            </select></label>}
        </div>
        {useMic && <label className="ivr-speak"><input type="checkbox" checked={autoSend} style={{ width: 'auto', margin: 0 }}
          onChange={e => { setAutoSend(e.target.checked); try { localStorage.setItem('pp_autosend', e.target.checked ? '1' : '0') } catch { } }} /> {t('iv.autoSend')}</label>}
        {autoSend && silence > 3000 && <div className="autosend"><i style={{ width: Math.min(100, (silence - 3000) / (AUTO - 3000) * 100) + '%' }} /></div>}
      </div>

      <div className="ivr-ctl">
        {mic.supported && <button title={t(typing ? 'iv.byVoice' : muted ? 'iv.unmute' : 'iv.mute')} aria-label={t('iv.mic')} className={'ivr-btn ' + (typing ? '' : muted ? 'off' : mic.on ? 'on' : '')}
          onClick={() => { if (voice.speaking && !typing && !muted) { interrupt(); setTimeout(() => mic.start(), 300); return } if (typing) { setTyping(false); setMuted(false); setTimeout(() => mic.start(), 0) } else { setMuted(!muted); if (muted) setTimeout(() => mic.start(), 0) } }}>
          <Icon n={muted || typing ? 'micoff' : 'mic'} size={20} /><span>{t(typing ? 'iv.voice' : muted ? 'iv.unmute' : 'iv.mute')}</span></button>}
        <button title={t('iv.camera')} aria-label={t('iv.camera')} className={'ivr-btn ' + (camOn ? '' : 'off')} onClick={() => setCamOn(!camOn)}><Icon n={camOn ? 'cam' : 'camoff'} size={20} /><span>{t('iv.camera')}</span></button>
        <button title={t('iv.captions')} aria-label={t('iv.captions')} className={'ivr-btn ' + (cc ? 'on' : '')} onClick={() => setCc(!cc)}><Icon n="cc" size={20} /><span>{t('iv.captions')}</span></button>
        <button title={t('typeInstead')} aria-label={t('iv.typeAnswer')} className={'ivr-btn' + (typing ? ' on' : '')} onClick={() => { setTyping(!typing); mic.stop() }}><Icon n="keyboard" size={20} /><span>{t('iv.type')}</span></button>
        <button title={t('iv.repeatQ')} aria-label={t('iv.repeatQ')} className="ivr-btn" disabled={voice.speaking || !sayText.current} onClick={() => speakThen(sayText.current, q?.text)}><Icon n="again" size={20} /><span>{t('iv.repeat')}</span></button>
        <button className="btn ivr-send" disabled={busy || !mic.text.trim()} onClick={send}><Icon n="send" size={18} /> {t(busy ? 'iv.sending' : 'iv.sendAnswer')}</button>
        <button title={t('iv.endIv')} aria-label={t('iv.endIv')} className="ivr-btn end" onClick={endEarly}><Icon n="end" size={20} /><span>{t('iv.end')}</span></button>
      </div>
    </div>
  )
}

function ProctorBar({ pr, cam }) {
  const t = useT()
  const c = pr.counts
  const face = { ok: ['ok', t('iv.pf.ok')], away: ['warn', t('iv.pf.away')], none: ['bad', t('iv.pf.none')], multi: ['bad', t('iv.pf.multi')], starting: ['', t('iv.pf.starting')],
    unavailable: ['warn', t('iv.pf.unavailable')], off: ['warn', t('iv.camOff')] }[cam ? pr.face : 'off']
  const focus = c.tab_hidden + c.blur
  const flags = c.fs_exits + c.paste_blocked + c.copy_blocked + c.bulk_insert + c.robotic_typing + c.devtools + c.split_screen + c.multi_face
  const worst = face[0] === 'bad' ? 'bad' : focus || flags || face[0] === 'warn' ? 'warn' : 'ok'
  return (
    <details className={'ivr-proctor ' + worst}>
      <summary title={t('iv.proctoring')}><Icon n="lock" size={13} /><span>{t('iv.proctored')}</span><i /></summary>
      <div className="ivr-proctor-body" aria-live="polite">
        <span className={'pchip ' + face[0]}><Icon n="face" size={12} /> {face[1]}</span>
        <span className={'pchip ' + (focus ? 'warn' : 'ok')}>{t('iv.focus', { n: focus })}</span>
        <span className={'pchip ' + (flags ? 'warn' : 'ok')}>{t('iv.flags', { n: flags })}</span>
        <p className="note">{t('iv.reviewOnly')}</p>
      </div>
    </details>
  )
}

function MicStatus({ mic, useMic, speaking }) {
  const t = useT()
  if (mic.error) return <div className="micline bad"><Icon n="micoff" size={15} /> {tr(t, 'iv.micErr.', mic.error, MIC_ERR[mic.error])}</div>
  if (!useMic) return null
  if (speaking) return <div className="micline"><Icon n="sound" size={15} /> {t('iv.ms.speaking')}</div>
  if (!mic.on) return <div className="micline"><Icon n="mic" size={15} /> {t('iv.ms.off')}</div>
  return (
    <div className={'micline ' + (mic.hearing ? 'ok' : '')}>
      <span className={'eq' + (mic.hearing ? ' live' : '')}><i /><i /><i /><i /></span>
      {t(mic.hearing ? 'iv.ms.hearing' : 'iv.ms.listening')}{mic.mode === 'server' ? ' ' + t('iv.ms.server') : ''}
    </div>
  )
}

/* ------------------------------------------------------------------ debrief */
function Debrief({ res, persona, onAgain, job }) {
  const t = useT()
  const P = PERSONAS[persona]
  const { user } = useAuth()
  const roleQ = useSearchParams().get('role')
  const [meta, setMeta] = useState(null)
  useEffect(() => { getMeta().then(setMeta).catch(() => {}) }, [])
  const log = res?.log || [], fin = res?.fin || {}, elapsed = res?.elapsed || 0
  if (!log.length) return <div className="narrow"><h1>{t('iv.noAnswers')}</h1><button className="btn" onClick={onAgain}>{t('c.tryAgain')}</button></div>
  // per topic the final rubric score is the combined one (last turn on that topic)
  const byTopic = {}
  log.forEach(x => { byTopic[x.task_id] = x })
  const cats = fin.categories?.length ? fin.categories
    : STAGES.map(([k, l]) => { const v = Object.values(byTopic).filter(x => x.cat === k); return v.length ? { cat: k, label: l, score: +(v.reduce((a, x) => a + x.score, 0) / v.length).toFixed(1) } : null }).filter(Boolean)
  const content = Object.values(byTopic).reduce((a, x) => a + x.score, 0) / (4 * Object.keys(byTopic).length)
  const voiced = log.filter(x => x.voice)
  const words = log.reduce((a, x) => a + x.words, 0)
  const wpm = voiced.length ? Math.round(voiced.reduce((a, x) => a + x.words, 0) / (voiced.reduce((a, x) => a + x.talkMs, 0) / 60000)) : null
  const fill100 = +(100 * log.reduce((a, x) => a + x.fillers, 0) / Math.max(words, 1)).toFixed(1)
  const think = Math.round(log.reduce((a, x) => a + x.thinkMs, 0) / log.length / 1000)
  const parts = [1 - Math.min(1, fill100 / 8), think <= 10 ? 1 : Math.max(0, 1 - (think - 10) / 30)]
  if (wpm) parts.push(wpm >= 90 && wpm <= 170 ? 1 : Math.max(0, 1 - Math.abs(wpm - 130) / 120))
  const delivery = parts.reduce((a, b) => a + b, 0) / parts.length
  const score = Math.round(70 * content + 30 * delivery)
  const verdict = t(score >= 85 ? 'iv.v.outstanding' : score >= 70 ? 'iv.v.strong' : score >= 55 ? 'iv.v.getting' : 'iv.v.keep')
  const missing = x => Object.keys(CRIT).filter(k => x.criteria && x.criteria[k] === false)
  const weakest = [...cats].sort((a, b) => a.score - b.score)[0]
  const rework = [...Object.values(byTopic)].sort((a, b) => a.score - b.score)[0]
  const best = [...log].sort((a, b) => b.score - a.score)[0]
  const crit = k => { const l = tr(t, 'iv.cr.', k, CRIT[k]); return l[0].toUpperCase() + l.slice(1) }
  // rubric hit rate per criterion, across the answers where it was judged
  const rubric = Object.keys(CRIT).map(k => {
    const judged = log.filter(x => x.criteria && k in x.criteria), hit = judged.filter(x => x.criteria[k]).length
    return { k, hit, n: judged.length, rate: judged.length ? hit / judged.length : null }
  }).filter(r => r.n)
  const avgWords = Math.round(words / log.length)
  const hedge100 = +(100 * log.reduce((a, x) => a + (x.hedges || 0), 0) / Math.max(words, 1)).toFixed(1)
  // improvement plan: rubric gaps first (they move your score), then delivery habits
  const plan = []
  rubric.filter(r => r.rate < 0.6).sort((a, b) => a.rate - b.rate).forEach(r => plan.push({
    title: tr(t, 'iv.tip.', r.k, TIP[r.k]), why: `${t('iv.missingIn', { a: r.n - r.hit, n: r.n })} ${t('iv.why.' + r.k)}`, ex: t('iv.fr.' + r.k) }))
  if (avgWords < 35) plan.push({ title: t('iv.p.more'), why: t('iv.p.moreW', { n: avgWords }), ex: t('iv.p.moreX') })
  if (think > 15) plan.push({ title: t('iv.p.fast'), why: t('iv.p.fastW', { n: think }), ex: t('iv.p.fastX') })
  if (fill100 > 4) plan.push({ title: t('iv.p.fill'), why: t('iv.p.fillW', { n: fill100 }), ex: t('iv.p.fillX') })
  if (hedge100 > 3) plan.push({ title: t('iv.p.hedge'), why: t('iv.p.hedgeW', { n: hedge100 }), ex: t('iv.p.hedgeX') })
  if (wpm && (wpm < 90 || wpm > 170)) plan.push({ title: t(wpm > 170 ? 'iv.p.slow' : 'iv.p.pace'), why: t('iv.p.paceW', { n: wpm }), ex: t('iv.p.paceX') })
  if (!plan.length) plan.push({ title: t('iv.p.deeper'), why: t('iv.p.deeperW'), ex: t('iv.p.deeperX') })
  const strengths = [
    ...rubric.filter(r => r.rate >= 0.7).map(r => t('iv.s.crit', { c: crit(r.k), a: r.hit, n: r.n })),
    ...(fill100 <= 2 ? [t('iv.s.fewFill')] : []), ...(think <= 8 ? [t('iv.s.quick')] : []),
    ...(avgWords >= 60 ? [t('iv.s.full', { n: avgWords })] : []), ...(best.score >= 3 ? [t('iv.s.strong', { n: best.score })] : []),
  ]
  const who = user?.learner?.display_name || user?.display_name || user?.handle || ''
  const roleId = roleQ || user?.learner?.target_role
  const forWhat = job?.job?.title || (roleId ? roleTitle(meta, roleId) : '')
  const today = new Date().toISOString().slice(0, 10)
  function downloadPdf() {
    document.querySelectorAll('details.card').forEach(d => { d.open = true })
    const old = document.title
    document.title = t('iv.rep.file', { who, date: today }).replace(/\s+/g, ' ').trim() // default file name when saving as PDF
    const back = () => { document.title = old; window.removeEventListener('afterprint', back) }
    window.addEventListener('afterprint', back)
    window.print()
  }

  return (
    <div className="iv-debrief">
      <div className="closebar"><Link href="/l" aria-label={t('close')}><Icon n="x" /></Link><span className="kicker">{t('iv.debrief')}</span>
        <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={downloadPdf}><Icon n="download" size={16} /> {t('iv.pdf')}</button></div>
      <div className="report-head">
        <div className="note">{t('iv.rep.kicker')}</div>
        <h1>{who || t('iv.rep.learner')}{forWhat ? `, ${forWhat}` : ''}</h1>
        <div className="note">{t('iv.rep.meta', { date: today, name: P.name, role: tr(t, 'avatar.role.', persona, P.role), n: log.length, time: fmt(elapsed) })}</div>
      </div>
      {job && <div className="banner ok" style={{ marginBottom: 12 }}><Icon n="send" /> {t('iv.sentTo', { org: job.job.org, title: job.job.title })} <Link href="/l/feed">{t('iv.seeStatus')}</Link></div>}
      <header className="iv-dhead">
        <img src={P.photo} alt="" />
        <div><div className="iv-label">{t('iv.withName', { name: P.name, role: tr(t, 'avatar.role.', persona, P.role) })}</div><h1>{verdict}</h1>
          <div className="note">{t('iv.answersIn', { n: log.length, time: fmt(elapsed) })}{fin.agent === 'llm' ? t('iv.agentNote') : ''}</div></div>
        <div className="iv-score"><b>{score}</b><span>/ 100</span></div>
      </header>

      <section className="iv-cards">
        <div className="card">
          <div className="iv-label">{t('iv.scorecard')}</div>
          {cats.map(c => (
            <div key={c.cat} className="iv-bar"><span>{tr(t, 'iv.st.', c.cat, c.label)}</span><div><i style={{ width: (c.score / 4 * 100) + '%' }} /></div><b>{c.score}/4</b></div>
          ))}
          <div className="note" style={{ marginTop: 8 }}>{t('iv.rubricNote')}</div>
        </div>
        <div className="card">
          <div className="iv-label">{t('iv.howSpoke')}</div>
          <div className="metric"><span>{t('iv.quality')}</span><span>{Math.round(content * 100)}</span></div>
          <div className="metric"><span>{t('iv.conversation')}</span><span>{Math.round(delivery * 100)}</span></div>
          <div className="metric"><span>{t('iv.wpm')}</span><span>{wpm ?? t('iv.typed')}</span></div>
          <div className="metric"><span>{t('iv.think')}</span><span>{t('iv.secs', { n: think })}</span></div>
          <div className="metric"><span>{t('iv.fillers')}</span><span>{fill100}</span></div>
          <div className="metric"><span>{t('iv.followups')}</span><span>{log.filter(x => x.kind !== 'main').length}</span></div>
        </div>
      </section>

      <section className="iv-cards">
        <div className="card"><div className="iv-label">{t('iv.best')}</div><div className="muted">{best.q}</div>
          <div className="quote">"{(best.quotes?.[0] || best.a).slice(0, 220)}"</div></div>
        <div className="card"><div className="iv-label">{t('iv.nextSteps')}</div>
          <ul className="iv-next">
            {weakest && <li>{t('iv.practiceTopic', { topic: tr(t, 'iv.st.', weakest.cat, weakest.label), s: weakest.score })}</li>}
            {missing(rework).slice(0, 2).map(k => <li key={k}>{tr(t, 'iv.tip.', k, TIP[k])}</li>)}
            <li>{t('iv.proveClaimed')}</li>
          </ul>
          <div className="row" style={{ marginTop: 8 }}><Link className="btn sm" href="/l/path">{t('iv.openPath')}</Link>{fin.interview_id && <Link className="btn ghost sm" href={`/report/interview?id=${fin.interview_id}`}>{t('iv.download')}</Link>}<button className="btn ghost sm" onClick={onAgain}>{t('iv.again')}</button></div>
        </div>
      </section>

      <h2 style={{ marginTop: 22 }}>{t('iv.planH')}</h2>
      <p className="muted" style={{ marginTop: 0 }}>{t('iv.planSub', { n: Math.min(plan.length, 3) })}</p>
      <div className="plan">
        {plan.slice(0, 3).map((x, i) => <div key={i} className="planitem"><div><b>{x.title}</b><div className="pwhy">{x.why}</div><div className="ex">{t('iv.try', { x: x.ex })}</div></div></div>)}
      </div>

      <section className="iv-cards" style={{ marginTop: 12 }}>
        <div className="card">
          <div className="iv-label">{t('iv.rubricAcross')}</div>
          <ul className="rubric">
            {rubric.map(r => (
              <li key={r.k}><span>{crit(r.k)}</span>
                <div className={'pbar' + (r.rate >= 0.7 ? ' good' : '')} role="img" aria-label={t('iv.rubricN', { a: r.hit, n: r.n })}><i style={{ width: Math.round(100 * r.rate) + '%' }} /></div>
                <span className="fig">{t('iv.rubricN', { a: r.hit, n: r.n })}</span></li>
            ))}
          </ul>
          <div className="note" style={{ marginTop: 6 }}>{t('iv.rubricFoot')}</div>
        </div>
        <div className="card">
          <div className="iv-label">{t('iv.wentWell')}</div>
          {strengths.length ? <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{strengths.map((x, i) => <li key={i} style={{ margin: '4px 0' }}>{x}</li>)}</ul>
            : <p className="muted">{t('iv.wellNone')}</p>}
          {plan.length > 3 && <><div className="iv-label" style={{ marginTop: 12 }}>{t('iv.alsoWork')}</div>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{plan.slice(3).map((x, i) => <li key={i} style={{ margin: '4px 0' }}>{x.title}</li>)}</ul></>}
        </div>
      </section>

      {fin.delta && <div className="card" style={{ marginTop: 12 }}><Delta d={fin.delta} /></div>}
      {fin.integrity && <div className="card"><h3>{t('iv.integrityNote')}</h3><IntegrityGrid g={fin.integrity} /></div>}
      {res?.iid && <div className="card"><MyIntegrity kind="interview" sid={res.iid} /></div>}

      <h2>{t('iv.transcript')}</h2>
      <ol className="iv-transcript">
        {log.map((x, i) => (
          <li key={i} className="card">
            <div className="iv-tq"><span className="iv-chip">{tr(t, 'iv.st.', x.cat, CAT[x.cat] || t('iv.st.job'))}</span><span className="iv-chip ghost">{tr(t, 'iv.kd.', x.kind, KIND[x.kind] || x.kind)}</span><span className="lvl">{x.score}/4</span></div>
            <p className="iv-q"><b>{P.first}:</b> {x.q}</p>
            {x.askedWhy && <p className="note">{t('iv.askedBecause')} {x.askedWhy}</p>}
            <p className="iv-a"><b>{t('iv.youLabel')}</b> {x.a}</p>
            <div>{Object.entries(CRIT).map(([k, l]) => x.criteria && k in x.criteria &&
              <span key={k} className={'tag ' + (x.criteria[k] ? 'ok' : 'bad')}><Icon n={x.criteria[k] ? 'tick' : 'x'} size={13} /> {tr(t, 'iv.cr.', k, l)}</span>)}</div>
            {x.reason && <p className="note">{t('iv.rubric')} {x.reason}</p>}
            {x.score < 4 && <div className="improve"><b>{t('iv.reach', { n: x.score + 1 })}</b>
              {missing(x).length ? missing(x).slice(0, 2).map(k => <div key={k}>{tr(t, 'iv.tip.', k, TIP[k])} {t('iv.fr.' + k)}</div>)
                : <div>{x.words < 35 ? t('iv.reachMore') : t('iv.reachNum')}</div>}</div>}
            <p className="note"><b>{t('iv.then')}</b> {tr(t, 'iv.mv.', x.move, MOVE[x.move] || x.move)}. {x.why}{x.by === 'agent' ? t('iv.liveP') : ''}</p>
          </li>
        ))}
      </ol>
      <div className="row" style={{ marginTop: 12 }}>
        <Link className="btn" href="/l">{t('tHome')}</Link>
        <button className="btn ghost" onClick={onAgain}>{t('iv.again')}</button>
        <button className="btn ghost" onClick={downloadPdf}><Icon n="download" size={18} /> {t('iv.pdf')}</button>
      </div>
    </div>
  )
}

export default function Interview() { return <Suspense><InterviewInner /></Suspense> }
