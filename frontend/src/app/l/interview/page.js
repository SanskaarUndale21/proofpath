'use client'
// Immersive AI interview: lobby -> full-screen room (interviewer on a video-call tile) -> debrief.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, getMeta, roleTitle } from '@/lib/api'
import { useLang, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import Avatar, { PERSONAS } from '@/components/Avatar'
import RealAvatar from '@/components/RealAvatar'
import { MIC_ERR, pickVoice, unlockAudio, useListener, useSpeaker } from '@/components/voice'
import Delta from '@/components/Delta'
import { Icon } from '@/components/ui'
import { useProctor } from '@/components/proctor'
import IntegrityGrid from '@/components/Integrity'

const MOVE = { harder: 'Harder follow-up', 'probe:example': 'Asked for an example', 'probe:reasoning': 'Asked for reasoning',
  'probe:tradeoff_or_check': 'Asked about risks', easier: 'Rephrased simpler', next: 'Next topic' }
const CRIT = { example: 'real example', reasoning: 'reasoning (why)', tradeoff_or_check: 'risks / how to check', specific: 'specific details' }
const TIP = { example: 'Add one real example: something you built, saw or fixed.', reasoning: 'Say why: "I would do X because Y".',
  tradeoff_or_check: 'Say what could go wrong and how you would check it worked.', specific: 'Use concrete details: names of tools, numbers, steps.' }
// Sentence frames shown in the improvement plan: a concrete way to say the missing part.
const FRAME = { example: '"In my final-year project, we had ___. I fixed it by ___, and the result was ___."',
  reasoning: '"I would do ___ because ___, so that ___."', tradeoff_or_check: '"The risk is ___. I would check it worked by ___."',
  specific: '"I would use ___ (tool), look at ___ (number or field), then ___ (step)."' }
const WHY = { example: 'Interviewers trust what you have done more than what you know. One real example turns a claim into proof.',
  reasoning: 'Without the "why", a right answer sounds memorised. Reasons show you can handle a new situation.',
  tradeoff_or_check: 'Saying what could go wrong is what separates juniors who can be trusted alone.',
  specific: 'Vague answers ("I would check everything") score low. Names, numbers and steps show real experience.' }
const FILLERS = /\b(um+|uh+|erm|like|basically|actually|you know|sort of|kind of|matlab)\b|मतलब|अं+|हम्म|ಅಂದ್ರೆ|ಅಂದರೆ/gi
const HEDGES = /\b(maybe|probably|i think|i guess|perhaps)\b|शायद|ಬಹುಶಃ/gi
const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export default function Interview() {
  const [phase, setPhase] = useState('lobby')
  const [cfg, setCfg] = useState({ persona: 'meera', style: 'standard', length: 'standard', voice: true, cam: true })
  const [log, setLog] = useState([])
  const [delta, setDelta] = useState(null)
  const [integ, setInteg] = useState(null)
  const [elapsed, setElapsed] = useState(0)
  if (phase === 'lobby') return <Lobby cfg={cfg} setCfg={setCfg} onEnter={() => setPhase('room')} />
  if (phase === 'room') return <Room cfg={cfg} onDone={(l, secs, d, integ) => { setLog(l); setElapsed(secs); setDelta(d); setInteg(integ); setPhase('debrief') }} onLeave={() => setPhase('lobby')} />
  return <Debrief log={log} elapsed={elapsed} persona={cfg.persona} delta={delta} integ={integ} onAgain={() => { setLog([]); setPhase('lobby') }} />
}

function Lobby({ cfg, setCfg, onEnter }) {
  const t = useT()
  const set = (k, v) => setCfg({ ...cfg, [k]: v })
  const Opt = ({ k, v, label }) => <button className={'chip' + (cfg[k] === v ? ' on' : '')} onClick={() => set(k, v)}>{label}</button>
  return (
    <>
      <div className="closebar"><Link href="/l" aria-label="Close"><Icon n="x" /></Link><span className="kicker">{t('interview')}</span></div>
      <h1>Pick your interviewer.</h1>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        {Object.values(PERSONAS).map(p => (
          <div key={p.id} className={'card pick' + (cfg.persona === p.id ? ' on' : '')} onClick={() => set('persona', p.id)}>
            <div className="face"><Avatar persona={p.id} state={cfg.persona === p.id ? 'listening' : 'idle'} /></div>
            <div style={{ padding: 12 }}><b style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{p.name}</b>
              <div className="muted">{p.role}</div><div className="note" style={{ marginTop: 4 }}>{p.blurb}</div></div>
          </div>
        ))}
      </div>
      <div className="grid2">
        <div className="card">
          <div className="kicker">Pressure</div>
          <Opt k="style" v="supportive" label="Supportive" /><Opt k="style" v="standard" label="Standard" /><Opt k="style" v="demanding" label="Demanding" />
          <div className="note">changes how follow-ups push you. never changes how answers are scored</div>
          <div className="kicker" style={{ marginTop: 12 }}>Length</div>
          <Opt k="length" v="short" label="~5 min, 4 questions" /><Opt k="length" v="standard" label="~10 min, 7" /><Opt k="length" v="long" label="~15 min, 10" />
        </div>
        <div className="card">
          <div className="kicker">How you answer</div>
          <Opt k="voice" v={true} label="Speak" /><Opt k="voice" v={false} label="Type" />
          <div className="kicker" style={{ marginTop: 12 }}>Camera</div>
          <Opt k="cam" v={true} label="On, verified interview" /><Opt k="cam" v={false} label="Off, practice only" />
          <div className="note">Face checks run on your phone. Video never leaves it and is never scored. Without the camera the interview is marked unverified for employers.</div>
        </div>
      </div>
      <DeviceCheck persona={cfg.persona} />
      <div className="card">
        <h3 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Icon n="lock" size={18} /> Interview rules</h3>
        <p className="muted" style={{ margin: '4px 0 8px' }}>To keep results fair for everyone, the room watches for help from outside. Nothing fails you automatically: an employer sees a short integrity note next to your answers.</p>
        <ul className="rules">
          <li><Icon n="full" size={16} /> Full screen for the whole interview. Leaving it pauses the room.</li>
          <li><Icon n="screen" size={16} /> Switching tabs or apps, split screen and a second monitor are noted.</li>
          <li><Icon n="paste" size={16} /> Copy and paste are off. Text that appears without typing is noted.</li>
          <li><Icon n="face" size={16} /> With the camera on: no face, a second face, or looking away for long is noted.</li>
        </ul>
      </div>
      <button className="btn block" style={{ marginTop: 12, fontSize: 18 }} onClick={() => { unlockAudio(); document.documentElement.requestFullscreen?.().catch(() => {}); onEnter() }}>I agree, enter the interview room</button>
      <div className="note" style={{ marginTop: 8 }}>use headphones for best results, works on 2G with typing mode</div>
    </>
  )
}

function Room({ cfg, onDone, onLeave }) {
  const { lang } = useLang()
  const { user } = useAuth()
  const sp = useSearchParams()
  const P = PERSONAS[cfg.persona]
  const voice = useSpeaker(lang, cfg.persona)
  const [real, setReal] = useState(true)   // real human avatar when the server has a key, else the drawn one
  const mic = useListener(lang)
  const [iv, setIv] = useState(null), [q, setQ] = useState(null), [caption, setCaption] = useState('Joining…')
  const [busy, setBusy] = useState(false), [cc, setCc] = useState(true), [muted, setMuted] = useState(false)
  const [typing, setTyping] = useState(!cfg.voice), [secs, setSecs] = useState(0), [now, setNow] = useState(Date.now())
  const [turn, setTurn] = useState(0), [stream, setStream] = useState(null), [ending, setEnding] = useState(false)
  const log = useRef([]), qEndAt = useRef(0), typeAt = useRef(0), t0 = useRef(Date.now()), sayText = useRef('')
  const videoRef = useRef(null)
  const useMic = !typing && mic.supported && !muted
  const pr = useProctor({ active: true, videoRef, camera: !!stream })

  useEffect(() => {
    const h = setInterval(() => { setSecs(Math.round((Date.now() - t0.current) / 1000)); setNow(Date.now()) }, 200)
    return () => clearInterval(h)
  }, [])
  useEffect(() => {
    if (!cfg.cam || !navigator.mediaDevices) return
    let s
    navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 }, audio: false }).then(x => { s = x; setStream(x) }).catch(() => {})
    return () => s?.getTracks().forEach(tr => tr.stop())
  }, [cfg.cam])
  useEffect(() => { if (videoRef.current && stream) videoRef.current.srcObject = stream }, [stream])

  async function speakThen(text) {
    sayText.current = text
    setCaption(text)
    mic.stop()
    await voice.say(text)
    qEndAt.current = Date.now(); typeAt.current = 0
    if (useMicRef.current) { mic.reset(); mic.start() }
  }
  const useMicRef = useRef(useMic)
  useEffect(() => { useMicRef.current = useMic; if (!useMic) mic.stop() }, [useMic])

  useEffect(() => {
    (async () => {
      const role = sp.get('role') // from a track or the Sandbox: practise for that role
      const r = await api.ivStart({ learner_id: user.learner_id, lang, persona: cfg.persona, length: cfg.length, style: cfg.style, ...(role ? { role_id: role } : {}) })
      setIv(r); setQ(r.question)
      await speakThen(r.say)
    })().catch(e => setCaption('Could not start: ' + e.message))
  }, [])

  async function send() {
    const text = mic.text.trim(); if (!text || busy) return
    const sentAt = Date.now()
    const spoke = !typing && mic.firstAt > 0
    const startAt = spoke ? mic.firstAt : (typeAt.current || sentAt)
    mic.stop(); setBusy(true)
    try {
      const r = await api.ivAnswer(iv.interview_id, { text, mode: spoke ? 'voice' : 'text', ms: sentAt - qEndAt.current, integrity: pr.report() })
      const words = text.split(/\s+/).filter(Boolean).length
      log.current.push({ q: q.text, kind: q.kind, a: text, words, voice: spoke, thinkMs: Math.max(0, startAt - qEndAt.current),
        talkMs: Math.max(1, sentAt - startAt), fillers: (text.match(FILLERS) || []).length, hedges: (text.match(HEDGES) || []).length, ...r.last })
      setTurn(r.turn); mic.reset(); setQ(r.question)
      if (r.done) {
        const fin = await api.ivFinish(iv.interview_id)
        api.progress(user.learner_id, { kind: 'interview', ref: iv.interview_id, minutes: Math.round((Date.now() - t0.current) / 60000) }).catch(() => {})
        setBusy(false)
        await voice.say(r.say)
        return onDone(log.current, Math.round((Date.now() - t0.current) / 1000), fin.delta, fin.integrity)
      }
      setBusy(false)
      await speakThen(r.say)
    } catch (e) { setBusy(false); setCaption('Network problem, tap send again. ' + e.message) }
  }

  async function endEarly() {
    if (ending) return
    setEnding(true); voice.stop(); mic.stop()
    if (log.current.length && iv) { const fin = await api.ivFinish(iv.interview_id).catch(() => ({})); onDone(log.current, secs, fin.delta, fin.integrity) }
    else onLeave()
  }

  // auto-send after a pause in speech
  const silence = useMic && mic.on && mic.text && mic.lastAt && !voice.speaking && !busy ? now - mic.lastAt : 0
  const AUTO = 3500
  useEffect(() => { if (silence > AUTO) send() }, [silence > AUTO])

  const state = voice.speaking ? 'speaking' : busy ? 'thinking' : mic.on ? 'listening' : 'idle'
  const label = { speaking: `${P.name} is speaking`, thinking: 'Thinking…', listening: 'Listening', idle: typing ? 'Your turn: type' : 'Your turn' }[state]
  const followup = q && q.kind !== 'main'

  return (
    <div className="room">
      <div className="room-top">
        <div className="who"><b>{P.name}</b> <span> {P.role}</span></div>
        <span className={'status ' + state}><i />{label}</span>
        {followup && <span className="tag ac">Follow-up</span>}
        <span className="note" style={{ marginLeft: 'auto' }}>Q {Math.min(turn + 1, iv?.max_turns || 7)}/{iv?.max_turns || '…'}</span>
        <span className="timer">{fmt(secs)}</span>
        <button className="btn ghost sm" onClick={() => setCc(!cc)}>{cc ? 'CC on' : 'CC off'}</button>
      </div>
      <ProctorBar pr={pr} cam={!!stream} />

      <div className="room-stage">
        <div className={'tile' + (voice.speaking ? ' speaking' : '')} style={{ background: `linear-gradient(135deg, ${P.wall}, #0c0b0a)` }}>
          {real ? <RealAvatar persona={cfg.persona} onFail={() => setReal(false)} />
            : <Avatar persona={cfg.persona} open={voice.open} wide={voice.wide} state={state} fit="meet" />}
          <div className="name">{P.name}</div>
          {pr.alert && <div className="proctor-alert" role="alert"><Icon n="alert" size={16} /> {pr.alert}</div>}
          {pr.locked && <div className="lockscreen"><div>
            <Icon n="lock" size={36} />
            <h2>Interview paused</h2>
            <p className="muted">{pr.locked === 'hidden' ? 'You left the interview tab. That has been noted.' : 'You left full screen. That has been noted.'} Come back to continue where you left off.</p>
            <button className="btn" onClick={pr.resume}>Return to the interview</button>
          </div></div>}
          {q?.code && <div className="share"><div className="note" style={{ marginBottom: 4 }}>shared screen</div><pre>{q.code}</pre></div>}
          {cc && caption && <div className="cc">{followup && <span className="tagline">follow-up</span>}{caption}</div>}
          <div className={'pip' + (['none', 'multi', 'away'].includes(pr.face) ? ' flag' : mic.on && mic.lastAt && now - mic.lastAt < 800 ? ' talking' : '')}>
            {stream ? <video ref={videoRef} autoPlay muted playsInline /> : <div className="me">{(user.learner?.display_name || 'Y')[0]}</div>}
            <span className="lbl">You{muted ? ', muted' : ''}</span>
            {stream && <span className="rec"><Icon n="cam" size={12} /> on device</span>}
          </div>
        </div>
      </div>

      <div className="room-say">
        <textarea value={mic.text} placeholder={useMic ? (state === 'listening' ? 'Speak now. Your words appear here; edit if needed.' : 'Wait for the question…') : 'Type your answer'}
          onKeyDown={pr.inputProps.onKeyDown} onBeforeInput={pr.inputProps.onBeforeInput}
          onChange={e => { if (!typeAt.current) typeAt.current = Date.now(); pr.inputProps.onInputLen(e.target.value.length); mic.setText(e.target.value) }} />
        <MicStatus mic={mic} useMic={useMic} speaking={voice.speaking} noVoice={voice.noVoice} />
        {silence > 900 && <div className="autosend"><i style={{ width: Math.min(100, (silence - 900) / (AUTO - 900) * 100) + '%' }} /></div>}
      </div>

      <div className="room-ctl">
        {mic.supported && <button title={typing ? 'Use voice' : muted ? 'Unmute' : 'Mute'} className={'rbtn ' + (typing ? '' : muted ? 'off' : mic.on ? 'on' : '')}
          onClick={() => { if (typing) { setTyping(false); setMuted(false); setTimeout(() => mic.start(), 0) } else { setMuted(!muted); if (muted) setTimeout(() => mic.start(), 0) } }}>
          <Icon n={muted ? 'micoff' : 'mic'} size={20} /></button>}
        <button title="Repeat question" className="rbtn" disabled={voice.speaking} onClick={() => speakThen(sayText.current)}><Icon n="again" size={20} /></button>
        <button title="Type instead" className={'rbtn' + (typing ? ' on' : '')} onClick={() => { setTyping(!typing); mic.stop() }}><Icon n="keyboard" size={20} /></button>
        <button className="btn" style={{ minWidth: 160 }} disabled={busy || !mic.text.trim() || voice.speaking} onClick={send}>{busy ? 'Sending…' : 'Send answer'}</button>
        {voice.speaking && <button className="btn ghost sm" onClick={voice.stop}>Skip</button>}
        <button title="End interview" className="rbtn end" onClick={endEarly}><Icon n="end" size={20} /></button>
      </div>
    </div>
  )
}

function Debrief({ log, elapsed, persona, onAgain, delta, integ }) {
  const t = useT()
  const P = PERSONAS[persona]
  const { user } = useAuth()
  const sp = useSearchParams()
  const [meta, setMeta] = useState(null)
  useEffect(() => { getMeta().then(setMeta).catch(() => {}) }, [])
  if (!log.length) return <div className="narrow"><h1>No answers recorded.</h1><button className="btn" onClick={onAgain}>Try again</button></div>
  const content = log.reduce((a, x) => a + x.score, 0) / (4 * log.length)
  const voiced = log.filter(x => x.voice)
  const words = log.reduce((a, x) => a + x.words, 0)
  const wpm = voiced.length ? Math.round(voiced.reduce((a, x) => a + x.words, 0) / (voiced.reduce((a, x) => a + x.talkMs, 0) / 60000)) : null
  const fill100 = +(100 * log.reduce((a, x) => a + x.fillers, 0) / Math.max(words, 1)).toFixed(1)
  const hedge100 = +(100 * log.reduce((a, x) => a + x.hedges, 0) / Math.max(words, 1)).toFixed(1)
  const think = Math.round(log.reduce((a, x) => a + x.thinkMs, 0) / log.length / 1000)
  const parts = [1 - Math.min(1, fill100 / 8), think <= 10 ? 1 : Math.max(0, 1 - (think - 10) / 30)]
  if (wpm) parts.push(wpm >= 90 && wpm <= 170 ? 1 : Math.max(0, 1 - Math.abs(wpm - 130) / 120))
  const delivery = parts.reduce((a, b) => a + b, 0) / parts.length
  const score = Math.round(70 * content + 30 * delivery)
  const verdict = score >= 85 ? 'Outstanding' : score >= 70 ? 'Strong' : score >= 55 ? 'Getting there' : 'Keep practicing'
  const best = [...log].sort((a, b) => b.score - a.score)[0]
  const rework = [...log].sort((a, b) => a.score - b.score)[0]
  const missing = x => Object.keys(CRIT).filter(k => x.criteria && x.criteria[k] === false)
  // rubric hit rate per criterion, across the answers where it was judged
  const rubric = Object.keys(CRIT).map(k => {
    const judged = log.filter(x => x.criteria && k in x.criteria), hit = judged.filter(x => x.criteria[k]).length
    return { k, hit, n: judged.length, rate: judged.length ? hit / judged.length : null }
  }).filter(r => r.n)
  const avgWords = Math.round(words / log.length)
  // improvement plan: rubric gaps first (they move your score), then delivery habits
  const plan = []
  rubric.filter(r => r.rate < 0.6).sort((a, b) => a.rate - b.rate).forEach(r => plan.push({
    title: TIP[r.k], why: `Missing in ${r.n - r.hit} of ${r.n} answers. ${WHY[r.k]}`, ex: FRAME[r.k] }))
  if (avgWords < 35) plan.push({ title: 'Say more in each answer: aim for 60 to 120 words.', why: `Your answers averaged ${avgWords} words. Short answers leave no room for reasons or examples.`,
    ex: 'Use 3 beats: what the situation was, what you did and why, what happened.' })
  if (think > 15) plan.push({ title: 'Start faster with a thinking frame.', why: `You took ${think}s on average before answering. A pause is fine; a frame gets you going.`,
    ex: '"Let me take that in two parts: first ___, then ___."' })
  if (fill100 > 4) plan.push({ title: 'Cut filler words.', why: `${fill100} fillers per 100 words (um, like, basically). Above 4 starts to distract.`, ex: 'Pause silently instead of filling the gap. Silence sounds confident.' })
  if (hedge100 > 3) plan.push({ title: 'Sound decisive.', why: `${hedge100} hedges per 100 words (maybe, I think, probably).`, ex: 'Replace "I think maybe I would" with "I would ___, and if that fails, ___."' })
  if (wpm && (wpm < 90 || wpm > 170)) plan.push({ title: wpm > 170 ? 'Slow down a little.' : 'Pick up the pace a little.', why: `You spoke at ${wpm} words per minute; 110 to 160 is easiest to follow.`, ex: 'Breathe at each full stop. Stress one key word per sentence.' })
  if (!plan.length) plan.push({ title: 'Go one level deeper.', why: 'You covered the basics in every answer. Strong candidates add numbers and trade-offs.', ex: 'Add one number (time, cost, count) and one risk to every answer.' })
  const strengths = [
    ...rubric.filter(r => r.rate >= 0.7).map(r => `${CRIT[r.k][0].toUpperCase() + CRIT[r.k].slice(1)} in ${r.hit} of ${r.n} answers`),
    ...(fill100 <= 2 ? ['Very few filler words'] : []), ...(think <= 8 ? ['Quick to start answering'] : []),
    ...(avgWords >= 60 ? [`Full answers (${avgWords} words on average)`] : []), ...(best.score >= 3 ? [`A strong answer scored ${best.score}/4`] : []),
  ]
  const who = user?.learner?.display_name || user?.display_name || user?.handle || ''
  const roleId = sp.get('role') || user?.learner?.target_role
  const today = new Date().toISOString().slice(0, 10)
  function downloadPdf() {
    document.querySelectorAll('details.card').forEach(d => { d.open = true })
    const old = document.title
    document.title = `ProofPath interview report ${who} ${today}`.trim() // default file name when saving as PDF
    const back = () => { document.title = old; window.removeEventListener('afterprint', back) }
    window.addEventListener('afterprint', back)
    window.print()
  }

  return (
    <>
      <div className="closebar"><Link href="/l" aria-label="Close"><Icon n="x" /></Link><span className="kicker">Debrief, with {P.name}</span>
        <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={downloadPdf}><Icon n="download" size={16} /> Download PDF report</button></div>
      <div className="report-head">
        <div className="note">ProofPath, practice interview report</div>
        <h1>{who || 'Learner'}{roleId ? `, ${roleTitle(meta, roleId)}` : ''}</h1>
        <div className="note">{today}. Interviewer: {P.name} ({P.role}). {log.length} answers in {fmt(elapsed)}. Practice report: only answer quality counts toward skill levels.</div>
      </div>
      <div className="grid2">
        <div className="card hot">
          <div className="spread"><div><div className="score100">{score}</div><div className="muted">practice score / 100</div></div>
            <div style={{ textAlign: 'right' }}><h2 style={{ margin: 0 }}>{verdict}</h2><div className="note">{log.length} answers, {fmt(elapsed)}</div></div></div>
          <div style={{ marginTop: 12 }}>
            <div className="metric"><span>Answer quality (70%)</span><span>{Math.round(content * 100)}</span></div>
            <div className="metric"><span>Conversation (30%)</span><span>{Math.round(delivery * 100)}</span></div>
          </div>
          <div className="note" style={{ marginTop: 10 }}>only answer quality, judged on the public rubric, counts toward your skill levels. accent, grammar, speed and camera are never scored</div>
        </div>
        <div className="card">
          <div className="kicker">How you spoke</div>
          <div className="metric"><span>Words per minute</span><span>{wpm ?? 'typed'}{wpm ? (wpm < 90 ? ', slow' : wpm > 170 ? ', fast' : ', good') : ''}</span></div>
          <div className="metric"><span>Thinking time (avg)</span><span>{think}s</span></div>
          <div className="metric"><span>Filler words / 100</span><span>{fill100}</span></div>
          <div className="metric"><span>Hedging / 100</span><span>{hedge100}</span></div>
          <div className="metric"><span>Total words</span><span>{words}</span></div>
          <div className="metric"><span>Follow-ups you got</span><span>{log.filter(x => x.kind !== 'main').length}</span></div>
        </div>
      </div>

      <div className="grid2">
        <div className="card"><div className="kicker ok-t">Standout moment</div><div className="muted">{best.q}</div>
          <div className="quote">"{(best.quotes?.[0] || best.a).slice(0, 220)}"</div></div>
        <div className="card"><div className="kicker">Rework this one</div><div className="muted">{rework.q}</div>
          {missing(rework).slice(0, 2).map(k => <div key={k} style={{ marginTop: 6 }}>{TIP[k]}</div>)}
          {!missing(rework).length && <div style={{ marginTop: 6 }}>Go one level deeper: add a check or a trade-off.</div>}</div>
      </div>

      <h2 style={{ marginTop: 22 }}>Your improvement plan</h2>
      <p className="muted" style={{ marginTop: 0 }}>The {Math.min(plan.length, 3)} changes that would lift your score most, in order.</p>
      <div className="plan">
        {plan.slice(0, 3).map((x, i) => <div key={i} className="planitem"><div><b>{x.title}</b><div className="pwhy">{x.why}</div><div className="ex">Try: {x.ex}</div></div></div>)}
      </div>

      <div className="grid2" style={{ marginTop: 12 }}>
        <div className="card">
          <div className="kicker">Rubric, across your answers</div>
          <ul className="rubric">
            {rubric.map(r => (
              <li key={r.k}><span>{CRIT[r.k][0].toUpperCase() + CRIT[r.k].slice(1)}</span>
                <div className={'pbar' + (r.rate >= 0.7 ? ' good' : '')} role="img" aria-label={`${r.hit} of ${r.n}`}><i style={{ width: Math.round(100 * r.rate) + '%' }} /></div>
                <span className="fig">{r.hit}/{r.n} answers</span></li>
            ))}
          </ul>
          <div className="note" style={{ marginTop: 6 }}>the same public rubric is used for everyone. lime = a habit you already have</div>
        </div>
        <div className="card">
          <div className="kicker">What went well</div>
          {strengths.length ? <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{strengths.map((x, i) => <li key={i} style={{ margin: '4px 0' }}>{x}</li>)}</ul>
            : <p className="muted">You finished the interview. That is the hardest part. Use the plan above and try again.</p>}
          {plan.length > 3 && <><div className="kicker" style={{ marginTop: 12 }}>Also work on</div>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{plan.slice(3).map((x, i) => <li key={i} style={{ margin: '4px 0' }}>{x.title}</li>)}</ul></>}
        </div>
      </div>

      {delta && <div className="card" style={{ marginTop: 12 }}><Delta d={delta} /></div>}
      {integ && <div className="card"><h3>Integrity note employers see</h3><IntegrityGrid g={integ} /></div>}
      <h2>Answer by answer</h2>
      {log.map((x, i) => (
        <details key={i} className="card" open={i === 0}>
          <summary className="spread" style={{ cursor: 'pointer', listStyle: 'none' }}>
            <span>Q{i + 1}. {x.q.slice(0, 90)}{x.q.length > 90 ? '…' : ''}</span><span className="lvl">{x.score}/4</span></summary>
          <p style={{ margin: '8px 0' }}>{x.a}</p>
          <div>{Object.entries(CRIT).map(([k, l]) => x.criteria && k in x.criteria &&
            <span key={k} className={'tag ' + (x.criteria[k] ? 'ok' : 'bad')}><Icon n={x.criteria[k] ? 'tick' : 'x'} size={13} /> {l}</span>)}</div>
          <div className="row" style={{ marginTop: 6 }}><span className="tag ac">{MOVE[x.move] || x.move}</span><span className="note">{x.why}</span></div>
          <div className="note">{x.voice ? 'spoken' : 'typed'}, thought {Math.round(x.thinkMs / 1000)}s, {x.words} words</div>
          {x.score < 4 && <div className="improve"><b>How to reach {x.score + 1}/4 on this one</b>
            {missing(x).length ? missing(x).slice(0, 2).map(k => <div key={k}>{TIP[k]} {FRAME[k]}</div>)
              : <div>{x.words < 35 ? 'Say more: give the situation, what you did and why, and the result.' : 'Add a number and say how you would check it worked.'}</div>}</div>}
        </details>
      ))}
      <div className="row" style={{ marginTop: 12 }}>
        <Link className="btn" href="/l">{t('tHome')}</Link>
        <button className="btn ghost" onClick={onAgain}>Practice again</button>
        <button className="btn ghost" onClick={downloadPdf}><Icon n="download" size={18} /> Download PDF report</button>
      </div>
    </>
  )
}

function ProctorBar({ pr, cam }) {
  const c = pr.counts
  const face = { ok: ['ok', 'Face visible'], away: ['warn', 'Looking away'], none: ['bad', 'No face'], multi: ['bad', 'Two faces'], starting: ['', 'Starting face check'],
    unavailable: ['warn', 'Face check unavailable'], off: ['warn', 'Camera off'] }[cam ? pr.face : 'off']
  const focus = c.tab_hidden + c.blur
  const flags = c.fs_exits + c.paste_blocked + c.copy_blocked + c.bulk_insert + c.robotic_typing + c.devtools + c.split_screen + c.multi_face
  return (
    <div className="proctor-bar" aria-live="polite">
      <Icon n="lock" size={14} /> Proctored
      <span className={'pchip ' + face[0]}><Icon n="face" size={13} /> {face[1]}</span>
      <span className={'pchip ' + (focus ? 'warn' : 'ok')}><Icon n="screen" size={13} /> {focus} focus {focus === 1 ? 'change' : 'changes'}</span>
      <span className={'pchip ' + (flags ? 'warn' : 'ok')}><Icon n="alert" size={13} /> {flags} other {flags === 1 ? 'flag' : 'flags'}</span>
    </div>
  )
}

function MicStatus({ mic, useMic, speaking, noVoice }) {
  if (mic.error) return <div className="micline bad"><Icon n="micoff" size={15} /> {MIC_ERR[mic.error]}</div>
  if (noVoice) return <div className="micline"><Icon n="cc" size={15} /> This phone has no voice for this language, so read the captions.</div>
  if (!useMic) return null
  if (speaking) return <div className="micline"><Icon n="sound" size={15} /> Interviewer is speaking. The mic turns on when they finish.</div>
  if (!mic.on) return <div className="micline"><Icon n="mic" size={15} /> Mic is off. Tap the mic button to answer by voice.</div>
  return (
    <div className={'micline ' + (mic.hearing ? 'ok' : '')}>
      <span className={'eq' + (mic.hearing ? ' live' : '')}><i /><i /><i /><i /></span>
      {mic.hearing ? 'Hearing you' : 'Listening. Start speaking.'}{mic.mode === 'server' ? ' Text appears after each pause.' : ''}
    </div>
  )
}

// Lets the learner hear the interviewer and test the mic before entering. Fixes most "nothing works" reports.
function DeviceCheck({ persona }) {
  const { lang } = useLang()
  const voice = useSpeaker(lang, persona), mic = useListener(lang)
  const [vname, setVname] = useState('')
  useEffect(() => { pickVoice(lang, persona === 'arjun' ? 'm' : 'f').then(v => setVname(v ? v.name : '')) }, [lang, persona])
  const sample = { en: 'Hello. Can you hear me clearly?', hi: 'नमस्ते। क्या आप मुझे साफ़ सुन पा रहे हैं?', kn: 'ನಮಸ್ಕಾರ. ನನ್ನ ಧ್ವನಿ ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸುತ್ತಿದೆಯೇ?' }[lang]
  return (
    <div className="card">
      <h3 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Icon n="sound" size={18} /> Check your sound and mic</h3>
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn ghost sm" disabled={voice.speaking} onClick={() => { unlockAudio(); voice.say(sample) }}><Icon n="play" size={16} /> {voice.speaking ? 'Playing' : 'Play interviewer voice'}</button>
        {mic.supported ? <button className={'btn sm ' + (mic.on ? '' : 'ghost')} onClick={() => { if (mic.on) mic.stop(); else { mic.reset(); mic.start() } }}>
          <Icon n={mic.on ? 'micoff' : 'mic'} size={16} /> {mic.on ? 'Stop mic test' : 'Test mic'}</button> : <span className="muted">Voice answers are not supported in this browser. You can type.</span>}
      </div>
      <p className="note" style={{ margin: '8px 0 0' }}>{vname ? `Voice: ${vname}` : 'No device voice found for this language; captions will be shown.'}</p>
      {(mic.on || mic.text || mic.error) && <div style={{ marginTop: 8 }}>
        <MicStatus mic={mic} useMic speaking={false} />
        {mic.text && <div className="quote">{mic.text}</div>}
      </div>}
    </div>
  )
}
