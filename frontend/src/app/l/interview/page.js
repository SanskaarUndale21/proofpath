'use client'
// AI interview as a video call: lobby (job, interviewer, device check) -> full-screen room -> debrief.
// The interviewer is an agent: each question is planned from the job, the resume and the candidate's project,
// and adapts to every answer. The room shows why each question was asked.
import { Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { api, getMeta } from '@/lib/api'
import { useLang, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { PERSONAS } from '@/components/Avatar'
import RealAvatar from '@/components/RealAvatar'
import { MIC_ERR, unlockAudio, useBargeIn, useListener, useSpeaker, voiceLog } from '@/components/voice'
import Delta from '@/components/Delta'
import { Icon } from '@/components/ui'
import { useProctor } from '@/components/proctor'
import IntegrityGrid from '@/components/Integrity'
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

function InterviewInner() {
  const [phase, setPhase] = useState('lobby')
  const [cfg, setCfg] = useState({ persona: 'meera', style: 'standard', length: 'standard', voice: true, cam: true })
  const [res, setRes] = useState(null)
  const appId = useSearchParams().get('app')
  const { user } = useAuth()
  const [job, setJob] = useState(null), [live, setLive] = useState(false), [role, setRole] = useState(null)
  useEffect(() => {
    api.avatarStatus().then(r => setLive(r.enabled)).catch(() => {})
    if (appId) api.myApplications().then(a => setJob(a.find(x => x.id === appId) || null)).catch(() => {})
    const lid = user?.learner_id
    if (lid) Promise.all([api.profile(lid), getMeta()]).then(([p, m]) => setRole(m.roles.find(r => r.role_id === p.target_role) || null)).catch(() => {})
  }, [appId, user?.learner_id])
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
      <div className="closebar"><Link href="/l" aria-label="Close"><Icon n="x" /></Link><span className="kicker">{t('interview')}</span></div>
      <header className="iv-head">
        <h1>Meet your interviewer.</h1>
        <p className="muted">A live video interview. Every question is planned from {cfg.job ? 'this job' : 'your target job'}, your resume and your own project, and changes with each answer.</p>
      </header>

      <section className="iv-jobcard">
        <div>
          <div className="iv-label">{cfg.job ? 'Interview for a job you applied to' : 'Practice interview for'}</div>
          <h2>{title || 'Your target role'}</h2>
          {cfg.job && <div className="muted">{cfg.job.job.org}{cfg.job.job.location ? `, ${cfg.job.job.location}` : ''}</div>}
        </div>
        <ul className="iv-flow">
          {STAGES.map(([k, l], i) => <li key={k}><b>{i + 1}</b>{l}</li>)}
        </ul>
        {cfg.job && <p className="note">Your result goes to the recruiter with this application.</p>}
      </section>

      <div className="iv-label" style={{ marginTop: 18 }}>Choose your interviewer</div>
      <div className="iv-people">
        {Object.values(PERSONAS).map(p => (
          <button key={p.id} className={'iv-person' + (cfg.persona === p.id ? ' on' : '')} onClick={() => set('persona', p.id)} aria-pressed={cfg.persona === p.id}>
            <img src={p.photo} alt="" loading="lazy" />
            <span className="iv-person-txt">
              <b>{p.name}</b>
              <span className="iv-role">{p.role}</span>
              <span className="note">{p.blurb}</span>
            </span>
            {cfg.persona === p.id && <span className="iv-tick"><Icon n="tick" size={16} /></span>}
          </button>
        ))}
      </div>
      {live && <p className="note"><Icon n="cam" size={14} /> Real-time video: {PERSONAS[cfg.persona].first} speaks to you on video in {cfg.persona === 'arjun' ? 'his' : 'her'} own voice, lips in sync.</p>}

      <div className="iv-settings">
        <div><div className="iv-label">Pressure</div><Seg k="style" opts={[['supportive', 'Supportive'], ['standard', 'Standard'], ['demanding', 'Demanding']]} /></div>
        <div><div className="iv-label">Length</div><Seg k="length" opts={[['short', '5 min'], ['standard', '10 min'], ['long', '15 min']]} /></div>
        <div><div className="iv-label">Answer by</div><Seg k="voice" opts={[[true, 'Speaking'], [false, 'Typing']]} /></div>
        <div><div className="iv-label">Camera</div><Seg k="cam" opts={[[true, 'On, verified'], [false, 'Off, practice only']]} /></div>
      </div>
      <p className="note">Pressure changes how follow-ups push you, never how answers are scored.</p>

      <DeviceCheck persona={cfg.persona} cam={cfg.cam} />

      <details className="iv-rules">
        <summary><Icon n="lock" size={16} /> Interview rules: full screen, no tab switching, no copy or paste, face checks stay on your device.</summary>
        <ul>
          <li>Leaving full screen pauses the room. Switching tabs, split screen and a second monitor are noted.</li>
          <li>Copy and paste are off. Text that appears without typing is noted.</li>
          <li>With the camera on: no face, a second face or looking away for long is noted. Video never leaves your device.</li>
          <li>Nothing fails you automatically. An employer sees a short integrity note next to your answers.</li>
        </ul>
      </details>

      <button className="btn block iv-join" onClick={() => { unlockAudio(); document.documentElement.requestFullscreen?.().catch(() => {}); onEnter() }}>
        <Icon n="cam" size={20} /> Join interview with {PERSONAS[cfg.persona].first}
      </button>
      <div className="note" style={{ textAlign: 'center', marginTop: 8 }}>headphones work best. typing mode works on 2G</div>
    </div>
  )
}

// Camera preview, live mic level and a voice sample, before joining.
function DeviceCheck({ persona, cam }) {
  const { lang } = useLang()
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
        {on && cam ? <video ref={vid} autoPlay muted playsInline /> : <div className="iv-check-off"><Icon n={cam ? 'cam' : 'camoff'} size={28} /><span>{cam ? 'Camera preview' : 'Camera off'}</span></div>}
      </div>
      <div className="iv-check-side">
        <div className="iv-label">Check your setup</div>
        {!on ? <button className="btn ghost sm" onClick={() => setOn(true)}><Icon n="mic" size={16} /> Test camera and mic</button>
          : <div className="iv-meter" aria-label="Microphone level"><i style={{ width: Math.round(lvl * 100) + '%' }} /></div>}
        {on && !err && <div className="note">{lvl > .08 ? 'We can hear you.' : 'Say something to see the level move.'}</div>}
        {err && <div className="micline bad"><Icon n="micoff" size={15} /> {MIC_ERR[err]}</div>}
        <button className="btn ghost sm" disabled={voice.speaking} onClick={() => { unlockAudio(); voice.say(sample) }}>
          <Icon n="sound" size={16} /> {voice.speaking ? 'Playing' : `Hear ${PERSONAS[persona].first}'s voice`}</button>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ room */
function Room({ cfg, onDone, onLeave }) {
  const { lang } = useLang()
  const { user } = useAuth()
  const P = PERSONAS[cfg.persona]
  const voice = useSpeaker(lang, cfg.persona)
  const [avatar, setAvatar] = useState('connecting')   // connecting | ready | failed
  const avatarP = useRef(null)
  if (!avatarP.current) { let r; avatarP.current = new Promise(x => { r = x }); avatarP.current.resolve = r }
  const mic = useListener(lang)
  const [iv, setIv] = useState(null), [q, setQ] = useState(null), [caption, setCaption] = useState('')
  const [plan, setPlan] = useState([]), [why, setWhy] = useState(null), [showWhy, setShowWhy] = useState(false)
  const [busy, setBusy] = useState(false), [cc, setCc] = useState(true), [muted, setMuted] = useState(false), [camOn, setCamOn] = useState(cfg.cam)
  const [typing, setTyping] = useState(!cfg.voice), [secs, setSecs] = useState(0), [now, setNow] = useState(Date.now())
  const [turn, setTurn] = useState(0), [stream, setStream] = useState(null), [ending, setEnding] = useState(false)
  const log = useRef([]), qEndAt = useRef(0), typeAt = useRef(0), t0 = useRef(Date.now()), sayText = useRef(''), started = useRef(false)
  const videoRef = useRef(null)
  const useMic = !typing && mic.supported && !muted
  const pr = useProctor({ active: true, videoRef, camera: !!stream, identityRef: iv?.interview_id || null })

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
      setCaption(`Connecting to ${P.first}…`)
      const r = await api.ivStart({ learner_id: user.learner_id, lang, persona: cfg.persona, length: cfg.length, style: cfg.style, app_id: cfg.app || undefined })
      setIv(r); setQ(r.question); setPlan(r.plan || []); setWhy({ cat: r.question.cat, text: r.question.why, kind: 'main' })
      voice.prefetch(r.say)
      await avatarP.current
      await speakThen(r.say, r.question.text)
    })().catch(e => setCaption('Could not start: ' + e.message))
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
        return onDone({ log: log.current, elapsed: Math.round((Date.now() - t0.current) / 1000), fin })
      }
      setBusy(false)
      await speakThen(r.say, r.question.text)
    } catch (e) { setBusy(false); setCaption('Network problem, tap send again. ' + e.message) }
  }

  async function endEarly() {
    if (ending) return
    setEnding(true); voice.stop(); mic.stop()
    if (log.current.length && iv) { const fin = await api.ivFinish(iv.interview_id).catch(() => ({})); onDone({ log: log.current, elapsed: secs, fin }) }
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
  const AUTO = 3500
  useEffect(() => { if (silence > AUTO) send() }, [silence > AUTO])

  const state = voice.speaking ? 'speaking' : busy ? 'thinking' : mic.on ? 'listening' : 'idle'
  const label = { speaking: `${P.first} is speaking`, thinking: `${P.first} is thinking`, listening: 'Listening to you', idle: typing ? 'Your turn: type your answer' : 'Your turn' }[state]
  const stageIdx = Math.max(0, STAGES.findIndex(([k]) => k === (q?.cat || 'warmup')))
  const doneCats = new Set(log.current.map(x => x.cat))
  const planCats = new Set(plan.map(p => p.cat))

  return (
    <div className="ivr" data-theme="dark">
      <div className="ivr-top">
        <div className="ivr-title"><b>{P.name}</b><span>{P.role}{iv?.job?.title ? ` · ${iv.job.title}` : ''}</span></div>
        <span className={'ivr-state ' + state} aria-live="polite"><i /><span className="l">{label}</span><span className="s">{{ speaking: 'Speaking', thinking: 'Thinking', listening: 'Listening', idle: 'Your turn' }[state]}</span></span>
        <span className="ivr-meta">Q {Math.min(turn + 1, iv?.max_turns || 7)}/{iv?.max_turns || '…'}</span>
        <span className="ivr-meta ivr-time">{fmt(secs)}</span>
        <ProctorBar pr={pr} cam={!!stream} />
      </div>
      <ol className="ivr-plan" aria-label="Interview plan">
        {STAGES.map(([k, l], i) => {
          const cur = q && q.cat === k, done = !cur && (doneCats.has(k) && i < stageIdx)
          const skip = plan.length > 0 && !planCats.has(k) && k !== 'wrap'
          return <li key={k} className={(cur ? 'cur' : done ? 'done' : '') + (skip ? ' skip' : '')}><span>{done ? <Icon n="tick" size={12} /> : i + 1}</span>{l}</li>
        })}
      </ol>

      <div className="ivr-stage">
        <div className={'ivr-tile' + (voice.speaking ? ' speaking' : '')}>
          {avatar !== 'failed'
            ? <RealAvatar persona={cfg.persona} photo={P.photo} name={P.name}
                onReady={() => { setAvatar('ready'); avatarP.current.resolve('ready') }}
                onFail={() => { setAvatar('failed'); avatarP.current.resolve('failed') }} />
            : <div className="ivr-photo"><img src={P.photo} alt={`${P.name}, interviewer`} /></div>}
          <div className="ivr-plate"><b>{P.name}</b><span>{P.role}</span></div>
          {why && <div className={'ivr-why' + (showWhy ? ' open' : '')}>
            <button onClick={() => setShowWhy(!showWhy)} aria-expanded={showWhy}>
              <span className="ivr-cat">{CAT[why.cat] || 'Job'}</span>{KIND[why.kind] || 'Question'} <Icon n="help" size={14} />
            </button>
            {showWhy && <div className="ivr-why-body">
              <div className="iv-label">Why this question</div>
              <p>{why.text || 'Planned from your job, resume and project.'}</p>
              {why.move && why.moveWhy !== why.text && <p className="note">{MOVE[why.move] || why.move}{why.by === 'agent' ? ', decided live from your answer' : ', by the fixed rule'}: {why.moveWhy}</p>}
            </div>}
          </div>}
          {pr.alert && <div className="proctor-alert" role="alert"><Icon n="alert" size={16} /> {pr.alert}</div>}
          {pr.locked && <div className="lockscreen"><div>
            <Icon n="lock" size={36} />
            <h2>Interview paused</h2>
            <p className="muted">{pr.locked === 'hidden' ? 'You left the interview tab. That has been noted.' : 'You left full screen. That has been noted.'} Come back to continue where you left off.</p>
            <button className="btn" onClick={pr.resume}>Return to the interview</button>
          </div></div>}
          {q?.code && <div className="share"><div className="note" style={{ marginBottom: 4 }}>shared screen</div><pre>{q.code}</pre></div>}
          <div className={'ivr-pip' + (['none', 'multi', 'away'].includes(pr.face) ? ' flag' : mic.on && mic.lastAt && now - mic.lastAt < 800 ? ' talking' : '')}>
            {stream ? <video ref={videoRef} autoPlay muted playsInline /> : <div className="me">{(user.learner?.display_name || 'Y')[0]}</div>}
            <span className="lbl">You{muted ? ', muted' : ''}</span>
          </div>
        </div>
        {cc && caption && <div className="ivr-cc" aria-live="polite">{caption}</div>}
        {voice.noVoice && <div className="ivr-note"><Icon n="cc" size={14} /> The voice did not load, so read the question above.</div>}
        {voice.deviceVoice && avatar === 'failed' && <div className="ivr-note"><Icon n="sound" size={14} /> Using your device voice because the interviewer's voice could not load.</div>}
      </div>

      <div className="ivr-say">
        <textarea value={mic.text} aria-label="Your answer"
          placeholder={useMic ? (state === 'listening' ? 'Speak now. Your words appear here; you can edit them.' : 'Wait for the question, or start typing to interrupt') : 'Type your answer'}
          onKeyDown={e => { pr.inputProps.onKeyDown(e); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send() }} onBeforeInput={pr.inputProps.onBeforeInput}
          onChange={e => { interrupt(); if (!typeAt.current) typeAt.current = Date.now(); pr.inputProps.onInputLen(e.target.value.length); mic.setText(e.target.value) }} />
        <MicStatus mic={mic} useMic={useMic} speaking={voice.speaking} />
        {silence > 900 && <div className="autosend"><i style={{ width: Math.min(100, (silence - 900) / (AUTO - 900) * 100) + '%' }} /></div>}
      </div>

      <div className="ivr-ctl">
        {mic.supported && <button title={typing ? 'Answer by voice' : muted ? 'Unmute' : 'Mute'} aria-label="Microphone" className={'ivr-btn ' + (typing ? '' : muted ? 'off' : mic.on ? 'on' : '')}
          onClick={() => { if (voice.speaking && !typing && !muted) { interrupt(); setTimeout(() => mic.start(), 300); return } if (typing) { setTyping(false); setMuted(false); setTimeout(() => mic.start(), 0) } else { setMuted(!muted); if (muted) setTimeout(() => mic.start(), 0) } }}>
          <Icon n={muted || typing ? 'micoff' : 'mic'} size={20} /><span>{typing ? 'Voice' : muted ? 'Unmute' : 'Mute'}</span></button>}
        <button title="Camera" aria-label="Camera" className={'ivr-btn ' + (camOn ? '' : 'off')} onClick={() => setCamOn(!camOn)}><Icon n={camOn ? 'cam' : 'camoff'} size={20} /><span>Camera</span></button>
        <button title="Captions" aria-label="Captions" className={'ivr-btn ' + (cc ? 'on' : '')} onClick={() => setCc(!cc)}><Icon n="cc" size={20} /><span>Captions</span></button>
        <button title="Type instead" aria-label="Type answer" className={'ivr-btn' + (typing ? ' on' : '')} onClick={() => { setTyping(!typing); mic.stop() }}><Icon n="keyboard" size={20} /><span>Type</span></button>
        <button title="Repeat question" aria-label="Repeat question" className="ivr-btn" disabled={voice.speaking || !sayText.current} onClick={() => speakThen(sayText.current, q?.text)}><Icon n="again" size={20} /><span>Repeat</span></button>
        <button className="btn ivr-send" disabled={busy || !mic.text.trim()} onClick={send}><Icon n="send" size={18} /> {busy ? 'Sending' : 'Send answer'}</button>
        <button title="End interview" aria-label="End interview" className="ivr-btn end" onClick={endEarly}><Icon n="end" size={20} /><span>End</span></button>
      </div>
    </div>
  )
}

function ProctorBar({ pr, cam }) {
  const c = pr.counts
  const face = { ok: ['ok', 'Face visible'], away: ['warn', 'Looking away'], none: ['bad', 'No face'], multi: ['bad', 'Two faces'], starting: ['', 'Starting face check'],
    unavailable: ['warn', 'Face check unavailable'], off: ['warn', 'Camera off'] }[cam ? pr.face : 'off']
  const focus = c.tab_hidden + c.blur
  const flags = c.fs_exits + c.paste_blocked + c.copy_blocked + c.bulk_insert + c.robotic_typing + c.devtools + c.split_screen + c.multi_face
  const worst = face[0] === 'bad' ? 'bad' : focus || flags || face[0] === 'warn' ? 'warn' : 'ok'
  return (
    <details className={'ivr-proctor ' + worst}>
      <summary title="Proctoring"><Icon n="lock" size={13} /><span>Proctored</span><i /></summary>
      <div className="ivr-proctor-body" aria-live="polite">
        <span className={'pchip ' + face[0]}><Icon n="face" size={12} /> {face[1]}</span>
        <span className={'pchip ' + (focus ? 'warn' : 'ok')}>{focus} focus {focus === 1 ? 'change' : 'changes'}</span>
        <span className={'pchip ' + (flags ? 'warn' : 'ok')}>{flags} other {flags === 1 ? 'flag' : 'flags'}</span>
        <p className="note">Noted for human review only. Nothing fails you automatically.</p>
      </div>
    </details>
  )
}

function MicStatus({ mic, useMic, speaking }) {
  if (mic.error) return <div className="micline bad"><Icon n="micoff" size={15} /> {MIC_ERR[mic.error]}</div>
  if (!useMic) return null
  if (speaking) return <div className="micline"><Icon n="sound" size={15} /> Interviewer is speaking. Tap the mic or start typing to answer now.</div>
  if (!mic.on) return <div className="micline"><Icon n="mic" size={15} /> Mic is off. Tap the mic button to answer by voice.</div>
  return (
    <div className={'micline ' + (mic.hearing ? 'ok' : '')}>
      <span className={'eq' + (mic.hearing ? ' live' : '')}><i /><i /><i /><i /></span>
      {mic.hearing ? 'Hearing you' : 'Listening. Start speaking.'}{mic.mode === 'server' ? ' Text appears after each pause.' : ''}
    </div>
  )
}

/* ------------------------------------------------------------------ debrief */
function Debrief({ res, persona, onAgain, job }) {
  const t = useT()
  const P = PERSONAS[persona]
  const log = res?.log || [], fin = res?.fin || {}, elapsed = res?.elapsed || 0
  if (!log.length) return <div className="narrow"><h1>No answers recorded.</h1><button className="btn" onClick={onAgain}>Try again</button></div>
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
  const verdict = score >= 85 ? 'Outstanding' : score >= 70 ? 'Strong' : score >= 55 ? 'Getting there' : 'Keep practicing'
  const missing = x => Object.keys(CRIT).filter(k => x.criteria && x.criteria[k] === false)
  const weakest = [...cats].sort((a, b) => a.score - b.score)[0]
  const rework = [...Object.values(byTopic)].sort((a, b) => a.score - b.score)[0]
  const best = [...log].sort((a, b) => b.score - a.score)[0]

  return (
    <div className="iv-debrief">
      <div className="closebar"><Link href="/l" aria-label="Close"><Icon n="x" /></Link><span className="kicker">Debrief</span></div>
      {job && <div className="banner ok" style={{ marginBottom: 12 }}><Icon n="send" /> Sent to {job.job.org} with your application for {job.job.title}. <Link href="/l/feed">See status</Link></div>}
      <header className="iv-dhead">
        <img src={P.photo} alt="" />
        <div><div className="iv-label">Interview with {P.name}, {P.role}</div><h1>{verdict}</h1>
          <div className="note">{log.length} answers in {fmt(elapsed)}{fin.agent === 'llm' ? ', questions planned and adapted live from your resume, project and job' : ''}</div></div>
        <div className="iv-score"><b>{score}</b><span>/ 100</span></div>
      </header>

      <section className="iv-cards">
        <div className="card">
          <div className="iv-label">Scorecard by topic</div>
          {cats.map(c => (
            <div key={c.cat} className="iv-bar"><span>{c.label}</span><div><i style={{ width: (c.score / 4 * 100) + '%' }} /></div><b>{c.score}/4</b></div>
          ))}
          <div className="note" style={{ marginTop: 8 }}>Rubric 0 to 4: understanding, reasoning, a real example, checks and trade-offs. Accent, grammar and speed are never scored.</div>
        </div>
        <div className="card">
          <div className="iv-label">How you spoke</div>
          <div className="metric"><span>Answer quality (70%)</span><span>{Math.round(content * 100)}</span></div>
          <div className="metric"><span>Conversation (30%)</span><span>{Math.round(delivery * 100)}</span></div>
          <div className="metric"><span>Words per minute</span><span>{wpm ?? 'typed'}</span></div>
          <div className="metric"><span>Thinking time (avg)</span><span>{think}s</span></div>
          <div className="metric"><span>Filler words / 100</span><span>{fill100}</span></div>
          <div className="metric"><span>Follow-ups you got</span><span>{log.filter(x => x.kind !== 'main').length}</span></div>
        </div>
      </section>

      <section className="iv-cards">
        <div className="card"><div className="iv-label">Your best moment</div><div className="muted">{best.q}</div>
          <div className="quote">"{(best.quotes?.[0] || best.a).slice(0, 220)}"</div></div>
        <div className="card"><div className="iv-label">Next steps</div>
          <ul className="iv-next">
            {weakest && <li>Practice <b>{weakest.label}</b> questions next: it was your lowest topic ({weakest.score}/4).</li>}
            {missing(rework).slice(0, 2).map(k => <li key={k}>{TIP[k]}</li>)}
            <li>Prove the skills you claimed: open your path and take the matching challenge.</li>
          </ul>
          <div className="row" style={{ marginTop: 8 }}><Link className="btn sm" href="/l/path">Open my path</Link>{fin.interview_id && <Link className="btn ghost sm" href={`/report/interview?id=${fin.interview_id}`}>Download report</Link>}<button className="btn ghost sm" onClick={onAgain}>Practice again</button></div>
        </div>
      </section>

      {fin.delta && <div className="card" style={{ marginTop: 12 }}><Delta d={fin.delta} /></div>}
      {fin.integrity && <div className="card"><h3>Integrity note employers see</h3><IntegrityGrid g={fin.integrity} /></div>}

      <h2>Transcript, with the interviewer's reasons</h2>
      <ol className="iv-transcript">
        {log.map((x, i) => (
          <li key={i} className="card">
            <div className="iv-tq"><span className="iv-chip">{CAT[x.cat] || 'Job'}</span><span className="iv-chip ghost">{KIND[x.kind] || x.kind}</span><span className="lvl">{x.score}/4</span></div>
            <p className="iv-q"><b>{P.first}:</b> {x.q}</p>
            {x.askedWhy && <p className="note">Asked because: {x.askedWhy}</p>}
            <p className="iv-a"><b>You:</b> {x.a}</p>
            <div>{Object.entries(CRIT).map(([k, l]) => x.criteria && k in x.criteria &&
              <span key={k} className={'tag ' + (x.criteria[k] ? 'ok' : 'bad')}><Icon n={x.criteria[k] ? 'tick' : 'x'} size={13} /> {l}</span>)}</div>
            {x.reason && <p className="note">Rubric: {x.reason}</p>}
            <p className="note"><b>Then:</b> {MOVE[x.move] || x.move}. {x.why}{x.by === 'agent' ? ' (decided live)' : ''}</p>
          </li>
        ))}
      </ol>
      <div className="row" style={{ marginTop: 12 }}>
        <Link className="btn" href="/l">{t('tHome')}</Link>
        <button className="btn ghost" onClick={onAgain}>Practice again</button>
      </div>
    </div>
  )
}

export default function Interview() { return <Suspense><InterviewInner /></Suspense> }
