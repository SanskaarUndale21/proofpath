'use client'
// Technical round: lobby (consent, camera, entire-screen share) -> proctored room (workspace large, interviewer and
// candidate tiles small, timer, task) -> follow-up questions about the candidate's own work -> result.
// /l/technical?round=<id> (an employer invite), ?app=<application id>, or practice: ?kind=code|logic|circuit, ?task=, ?skill=
import { Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { useLang, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { tech } from '@/lib/api_tech'
import { PERSONAS } from '@/components/Avatar'
import RealAvatar from '@/components/RealAvatar'
import { MIC_ERR, unlockAudio, useListener, useSpeaker } from '@/components/voice'
import { useProctor } from '@/components/proctor'
import { Icon } from '@/components/ui'
import Editor from '@/components/technical/Editor'
import { CircuitBench, LogicPad, measure } from '@/components/technical/Workspaces'
import TechResult, { Tests } from '@/components/technical/TechResult'
import { IntegrityRules, MyIntegrity } from '@/components/integrity/Timeline'
import { canon, createRunner } from '@/components/technical/runner'
import { useCamera, useScreenShare, useSnapshots } from '@/components/technical/screen'
import '@/components/technical/technical.css'

const fmt = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`
const IDLE_MS = 75000
const KINDS = ['', 'code', 'logic', 'circuit']

function TechInner() {
  const sp = useSearchParams()
  const q = { round: sp.get('round'), app: sp.get('app'), kind: sp.get('kind'), task: sp.get('task'), skill: sp.get('skill') }
  const [phase, setPhase] = useState('lobby')
  const [session, setSession] = useState(null), [result, setResult] = useState(null)
  const cam = useCamera(), screen = useScreenShare()
  const stopAll = () => { cam.stop(); screen.stop(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}) }
  useEffect(() => () => stopAll(), [])
  if (phase === 'lobby') return <Lobby q={q} cam={cam} screen={screen} onStart={s => { setSession(s); setPhase('room') }} />
  if (phase === 'room') return <Room s={session} cam={cam} screen={screen} onDone={r => { stopAll(); setResult(r); setPhase('result') }} />
  return <Result r={result} />
}

/* ------------------------------------------------------------------ lobby */
function Lobby({ q, cam, screen, onStart }) {
  const t = useT(), { lang } = useLang()
  const [mine, setMine] = useState(null)
  const [kind, setKind] = useState(KINDS.includes(q.kind) ? q.kind || '' : '')
  const [persona, setPersona] = useState('kavya')
  const [ok, setOk] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(null)
  const vid = useRef(null)
  useEffect(() => { tech.mine().then(setMine).catch(() => setMine({ invites: [], recent: [] })) }, [])
  useEffect(() => { if (vid.current) vid.current.srcObject = cam.stream || null }, [cam.stream])
  const invite = mine?.invites?.find(i => i.id === q.round || (q.app && i.app_id === q.app))
  const job = invite?.job
  const scr = screen.state
  const screenOk = ['monitor', 'unknown', 'unsupported'].includes(scr)
  const ready = ok && !!cam.stream && screenOk && !busy
  async function start() {
    setBusy(true); setErr(null)
    unlockAudio()
    try { await document.documentElement.requestFullscreen?.() } catch { /* flagged by the proctor if it matters */ }
    try {
      const s = await tech.start({ round_id: invite?.id || q.round || undefined, app_id: !invite && q.app ? q.app : undefined, kind: kind || undefined,
        task_id: q.task || undefined, skill: q.skill || undefined, lang, persona })
      onStart(s)
    } catch (e) { setErr(e.message); setBusy(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}) }
  }
  const scrMsg = { off: 'tx.l.scrOff', monitor: 'tx.l.scrOk', unknown: 'tx.l.scrOk', window: 'tx.l.scrWindow', browser: 'tx.l.scrWindow', stopped: 'tx.l.scrStopped',
    denied: 'tx.l.scrDenied', unsupported: 'tx.l.scrUnsupported' }[scr]
  return (
    <div className="tx-lobby">
      <div className="closebar"><Link href="/l/prove" aria-label={t('close')}><Icon n="x" /></Link><span className="kicker">{t('tx.name')}</span></div>
      <header className="tx-head">
        <h1>{t('tx.l.title')}</h1>
        <p className="muted">{t('tx.l.lede')}</p>
      </header>

      <section className="tx-card">
        {job ? <><div className="tx-lbl">{t('tx.l.forJob')}</div><h2 className="tx-h2">{job.title}</h2><div className="muted">{job.org}</div>
          {invite.note && <p className="tx-small">{invite.note}</p>}</>
          : <><div className="tx-lbl">{t('tx.l.practice')}</div>
            <div className="seg tx-seg" role="radiogroup" aria-label={t('tx.l.kind')}>
              {KINDS.map(k => <button key={k || 'auto'} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{t('tx.kind.' + (k || 'auto'))}</button>)}
            </div>
            <p className="tx-small">{t('tx.kindD.' + (kind || 'auto'))}</p></>}
        <ol className="tx-flow">
          <li><b>1</b>{t('tx.l.step1')}</li><li><b>2</b>{t('tx.l.step2')}</li><li><b>3</b>{t('tx.l.step3')}</li>
        </ol>
      </section>

      <div className="tx-lbl" style={{ marginTop: 16 }}>{t('tx.l.who')}</div>
      <div className="tx-people">
        {Object.values(PERSONAS).map(p => (
          <button key={p.id} className={'tx-person' + (persona === p.id ? ' on' : '')} aria-pressed={persona === p.id} onClick={() => setPersona(p.id)}>
            <img src={p.photo} alt="" loading="lazy" /><span><b>{p.name}</b><small>{t.has('avatar.role.' + p.id) ? t('avatar.role.' + p.id) : p.role}</small></span>
          </button>
        ))}
      </div>

      <section className="tx-card tx-consent">
        <h3><Icon n="lock" size={17} /> {t('tx.l.captureH')}</h3>
        <ul>
          <li>{t('tx.l.cap1')}</li><li>{t('tx.l.cap2')}</li><li>{t('tx.l.cap3')}</li><li>{t('tx.l.cap4')}</li><li>{t('tx.l.cap5')}</li>
        </ul>
        <IntegrityRules mode="full" />
        <p className="tx-small">{t(job ? 'tx.l.capWhoJob' : 'tx.l.capWhoPractice')}</p>
        <label className="tx-check"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /> {t('tx.l.agree')}</label>
      </section>

      <section className="tx-card tx-checks">
        <div className="tx-checkrow">
          <div className="tx-camprev">{cam.stream ? <video ref={vid} autoPlay muted playsInline /> : <Icon n="cam" size={26} />}</div>
          <div className="tx-checktxt">
            <b>{t('tx.l.camH')}</b>
            <span className={'tx-small' + (cam.err ? ' bad' : cam.stream ? ' good' : '')}>{t(cam.err ? 'tx.l.camErr.' + cam.err : cam.stream ? 'tx.l.camOk' : 'tx.l.camNeed')}</span>
          </div>
          {!cam.stream && <button className="btn ghost sm" onClick={cam.start}><Icon n="cam" size={15} /> {t('tx.l.camBtn')}</button>}
        </div>
        <div className="tx-checkrow">
          <div className="tx-camprev"><Icon n="screen" size={24} /></div>
          <div className="tx-checktxt">
            <b>{t('tx.l.scrH')}</b>
            <span className={'tx-small' + (['window', 'browser', 'denied', 'stopped'].includes(scr) ? ' bad' : screenOk && scr !== 'unsupported' ? ' good' : '')}>{t(scrMsg)}</span>
          </div>
          {!['monitor', 'unknown', 'unsupported'].includes(scr) && <button className="btn ghost sm" onClick={screen.request}><Icon n="screen" size={15} /> {t(scr === 'off' ? 'tx.l.scrBtn' : 'tx.l.scrAgain')}</button>}
        </div>
        <div className="tx-checkrow">
          <div className="tx-camprev"><Icon n="full" size={24} /></div>
          <div className="tx-checktxt"><b>{t('tx.l.fsH')}</b><span className="tx-small">{t('tx.l.fsSub')}</span></div>
        </div>
      </section>

      {err && <p className="tx-warn"><Icon n="alert" size={14} /> {err}</p>}
      <button className="btn block tx-go" disabled={!ready} onClick={start}><Icon n="play" size={18} /> {t(busy ? 'tx.l.starting' : 'tx.l.start')}</button>
      {!ready && !busy && <p className="tx-small" style={{ textAlign: 'center' }}>{t(!ok ? 'tx.l.needAgree' : !cam.stream ? 'tx.l.needCam' : 'tx.l.needScreen')}</p>}
      <p className="tx-small" style={{ textAlign: 'center' }}>{t('tx.l.fair')}</p>
    </div>
  )
}

/* ------------------------------------------------------------------ room */
function Room({ s, cam, screen, onDone }) {
  const t = useT()
  const task = s.task, rid = s.round_id, kind = task.kind
  const P = PERSONAS[s.persona?.id] || PERSONAS.kavya
  const { lang } = useLang()
  const voice = useSpeaker(lang, P.id)
  const [speakLang, setSpeakLang] = useState(() => { try { return localStorage.getItem('pp_speak') || lang } catch { return lang } })
  const mic = useListener(speakLang)
  const [avatar, setAvatar] = useState('connecting')
  const avatarP = useRef(null)
  if (!avatarP.current) { let r; avatarP.current = new Promise(x => { r = x }); avatarP.current.resolve = r }
  const camVideo = useRef(null)
  const pr = useProctor({ kind: 'technical', sessionId: rid, active: true, videoRef: camVideo, camera: !!cam.stream, identityContext: 'interview', identityRef: rid })
  const runner = useRef(null), qAt = useRef(0)
  if (!runner.current && typeof window !== 'undefined') runner.current = createRunner()

  const [stage, setStage] = useState(s.status === 'followup' ? 'followup' : 'solve')   // solve | checking | followup | finishing
  const stageRef = useRef(stage); stageRef.current = stage
  const [caption, setCaption] = useState('')
  const [left, setLeft] = useState(task.minutes * 60 - (s.elapsed || 0))
  const endAt = useRef(Date.now() + (task.minutes * 60 - (s.elapsed || 0)) * 1000)
  const lastAct = useRef(Date.now()), lastNudge = useRef(Date.now()), warned = useRef(false), saidPass = useRef(false)
  // code
  const [codeLang, setCodeLang] = useState(s.code_lang || 'js')
  const [drafts, setDrafts] = useState(() => ({ js: task.starter?.js || '', py: task.starter?.py || '', ...(s.draft ? { [s.code_lang || 'js']: s.draft } : {}) }))
  const code = drafts[codeLang] || ''
  const [sample, setSample] = useState(null), [running, setRunning] = useState(false), [pyWarm, setPyWarm] = useState(false)
  const [grade, setGrade] = useState(null)
  // logic / circuit
  const [answer, setAnswer] = useState(''), [steps, setSteps] = useState('')
  const [values, setValues] = useState({}), [reading, setReading] = useState(null), [measures, setMeasures] = useState(0)
  // follow-up
  const [question, setQuestion] = useState(s.question || null), [qi, setQi] = useState(s.qi || 0), [nq, setNq] = useState(s.n_questions || 0)
  const [typing, setTyping] = useState(false), [busy, setBusy] = useState(false), [taskOpen, setTaskOpen] = useState(true)
  const voiceUsed = useRef(false)
  const textRef = useRef(''); textRef.current = mic.text || ''
  const typingRef = useRef(false); typingRef.current = typing

  const integ = () => ({ ...pr.report(), ...screen.counts(), camera_lost: cam.lost })
  useEffect(() => { if (camVideo.current) camVideo.current.srcObject = cam.stream || null }, [cam.stream])
  useSnapshots({ active: stage !== 'finishing', screen, camVideo, counts: integ, send: b => tech.snap(rid, b).catch(() => {}) })
  useEffect(() => { const h = setInterval(() => tech.integrity(rid, integ()).catch(() => {}), 30000); return () => clearInterval(h) }, [])
  useEffect(() => () => { voice.stop(); mic.stop(); runner.current?.dispose() }, [])
  useEffect(() => { if (codeLang === 'py') runner.current?.preload('py') }, [codeLang])

  async function say(text, after) {
    setCaption(text)
    mic.stop()
    await voice.say(text)
    // start listening after the question, unless the candidate already typed (never wipe their words)
    if (after === 'listen' && !typingRef.current && mic.supported && !textRef.current.trim()) setTimeout(() => { if (stageRef.current === 'followup' && !textRef.current.trim()) mic.start() }, 450)
  }

  // intro once the avatar is ready (or after a short wait)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    const to = setTimeout(() => avatarP.current.resolve('timeout'), 9000)
    ;(async () => {
      await avatarP.current
      if (s.question) await say(s.question.text, 'listen')
      else if (s.say) await say(s.say)
    })()
    return () => clearTimeout(to)
  }, [])

  // clock, time warning, auto-submit, stall nudges (the tick reads the latest state through a ref)
  const tick = useRef(null)
  useEffect(() => { const h = setInterval(() => tick.current?.(), 1000); return () => clearInterval(h) }, [])
  tick.current = () => {
      const l = Math.round((endAt.current - Date.now()) / 1000)
      setLeft(l)
      if (stageRef.current !== 'solve') return
      if (l <= 120 && !warned.current) { warned.current = true; say(t('tx.say.time')) }
      if (l <= 0) { submit(true); return }
      const idle = Date.now() - lastAct.current
      if (idle > IDLE_MS && Date.now() - lastNudge.current > IDLE_MS && !voice.speaking) {
        lastNudge.current = Date.now()
        tech.nudge(rid, { code: kind === 'code' ? code : steps, idle_s: Math.round(idle / 1000) }).then(r => { if (r.say && stageRef.current === 'solve') say(r.say) }).catch(() => {})
      }
  }

  const act = () => { lastAct.current = Date.now() }
  const setCode = v => { act(); setDrafts(d => ({ ...d, [codeLang]: v })) }
  // autosave the draft every 20 s (resume after a reload)
  const savedRef = useRef('')
  useEffect(() => {
    if (kind !== 'code') return
    const h = setInterval(() => { const c = drafts[codeLang]; if (c !== savedRef.current && stageRef.current === 'solve') { savedRef.current = c; tech.event(rid, { type: 'draft', code: c, code_lang: codeLang }).catch(() => {}) } }, 20000)
    return () => clearInterval(h)
  }, [drafts, codeLang])

  async function runSamples() {
    if (running) return
    act(); setRunning(true)
    const r = await runner.current.run(codeLang, code, task.fn[codeLang], task.samples)
    const rows = task.samples.map((x, i) => {
      const o = r.results[i] || {}
      return { kind: 'sample', args: x.args, expected: x.expected, got: o.value, error: r.compileError || o.error, ms: o.ms, pass: !r.compileError && 'value' in o && canon(o.value) === canon(x.expected) }
    })
    setSample({ rows, logs: r.logs || [], compileError: r.compileError })
    setRunning(false); setPyWarm(true)
    const passed = rows.filter(x => x.pass).length
    tech.event(rid, { type: 'run', code, code_lang: codeLang, passed, total: rows.length }).catch(() => {})
    if (passed === rows.length && !saidPass.current) { saidPass.current = true; say(t('tx.say.allPass')) }
  }

  function doMeasure() {
    act()
    const m = measure(task.bench, task.params, values)
    if (!m) return
    setReading(m); setMeasures(n => n + 1)
    tech.event(rid, { type: 'measure', values }).catch(() => {})
  }

  async function submit(auto = false) {
    if (stageRef.current !== 'solve') return
    setStage('checking'); stageRef.current = 'checking'; act()
    try {
      let body = { integrity: integ(), auto }
      if (kind === 'code') {
        setCaption(t('tx.checking'))
        const h = await tech.hidden(rid)
        const all = [...task.samples, ...h.tests]
        const r = await runner.current.run(codeLang, code, task.fn[codeLang], all)
        const outs = r.results.map(o => (r.compileError ? { error: r.compileError } : o))
        body = { ...body, code, code_lang: codeLang, sample_outputs: outs.slice(0, task.samples.length), outputs: outs.slice(task.samples.length) }
      } else if (kind === 'logic') body = { ...body, answer, steps }
      else body = { ...body, values, steps, measures }
      const res = await tech.submit(rid, body)
      setGrade(res.grade); setQuestion(res.question); setQi(res.qi); setNq(res.n_questions)
      setStage('followup'); stageRef.current = 'followup'; setTaskOpen(false); qAt.current = Date.now()
      await say(res.say, 'listen')
    } catch (e) { setStage('solve'); stageRef.current = 'solve'; setCaption(t('tx.err') + ' ' + e.message) }
  }

  async function sendAnswer(skip = false) {
    const text = skip ? '' : mic.text.trim()
    if ((!text && !skip) || busy) return
    mic.stop(); setBusy(true)
    try {
      if (text && qAt.current) pr.answered(text, Date.now() - qAt.current, { voice: voiceUsed.current && !typing, item: 'followup' })
      const r = await tech.answer(rid, { text, mode: voiceUsed.current && !typing ? 'voice' : 'text', integrity: integ() })
      qAt.current = Date.now()
      mic.reset(); voiceUsed.current = false
      if (r.done) { setStage('finishing'); stageRef.current = 'finishing'; setBusy(false); await say(r.say); onDone(r.result); return }
      setQuestion(r.question); setQi(r.qi); setBusy(false)
      await say(r.say, 'listen')
    } catch (e) { setBusy(false); setCaption(t('tx.err') + ' ' + e.message) }
  }

  async function endEarly() {
    if (!window.confirm(t('tx.endConfirm'))) return
    setStage('finishing'); stageRef.current = 'finishing'; voice.stop(); mic.stop()
    try { onDone(await tech.finish(rid, { integrity: integ() })) } catch (e) { setCaption(t('tx.err') + ' ' + e.message) }
  }

  useEffect(() => { if (mic.on && mic.text) voiceUsed.current = true }, [mic.text])
  const ro = stage !== 'solve'
  const faceFlag = ['none', 'multi', 'away'].includes(pr.face)
  const camOff = !cam.stream
  const scrLost = screen.state === 'stopped'
  const sig = task.fn ? `${task.fn[codeLang]}(${task.params.join(', ')})` : ''

  return (
    <div className="tx-room">
      <header className="tx-top">
        <div className="tx-ttl"><b>{task.title}</b><span>{t('tx.kind.' + kind)}{s.job ? ` · ${s.job.title}` : ` · ${t('tx.practiceShort')}`}</span></div>
        <span className={'tx-timer' + (left <= 120 ? ' low' : '')} aria-label={t('tx.timeLeft')}><Icon n="clock" size={15} /> {fmt(left)}</span>
        <Proctor pr={pr} screen={screen} cam={!camOff} />
        <button className="btn ghost sm tx-end" onClick={endEarly}><Icon n="end" size={15} /><span>{t('tx.end')}</span></button>
      </header>

      <div className="tx-body">
        <main className="tx-work" aria-label={t('tx.workspace')}>
          {kind === 'code' && <>
            <div className="tx-codebar">
              <div className="seg tx-seg" role="radiogroup" aria-label={t('tx.lang')}>
                {[['js', 'JavaScript'], ['py', 'Python']].map(([k, l]) => <button key={k} role="radio" aria-checked={codeLang === k} disabled={ro} className={codeLang === k ? 'on' : ''}
                  onClick={() => { setCodeLang(k); setSample(null); tech.event(rid, { type: 'draft', code_lang: k }).catch(() => {}) }}>{l}</button>)}
              </div>
              <code className="tx-sig">{sig}</code>
              <div className="tx-acts">
                <button className="btn ghost sm" disabled={ro || running} onClick={runSamples}><Icon n="play" size={15} /> {t(running ? 'tx.running' : 'tx.run')}</button>
                <button className="btn sm" disabled={ro || running} onClick={() => submit(false)}><Icon n="send" size={15} /> {t(stage === 'checking' ? 'tx.checking' : 'tx.submit')}</button>
              </div>
            </div>
            <Editor value={code} onChange={setCode} lang={codeLang} readOnly={ro} label={t('tx.editor')}
              onKey={e => { pr.inputProps.onKeyDown(e); act() }} onBeforeInput={pr.inputProps.onBeforeInput} onLen={pr.inputProps.onInputLen} />
            <div className="tx-console" aria-live="polite">
              {running && codeLang === 'py' && !pyWarm && <p className="tx-small">{t('tx.pyLoading')}</p>}
              {grade ? <><div className="tx-lbl">{t('tx.r.testsSub', { a: grade.passed, b: grade.total })}</div><Tests g={grade} /></>
                : sample ? <>
                  {sample.compileError && <p className="tx-warn"><Icon n="alert" size={14} /> {sample.compileError}</p>}
                  <Tests g={{ tests: sample.rows }} />
                  {sample.logs.length > 0 && <pre className="tx-pre">{sample.logs.join('\n')}</pre>}
                </> : <p className="tx-small">{t('tx.consoleHint')}</p>}
            </div>
          </>}
          {kind === 'logic' && <>
            <LogicPad unit={task.unit} answer={answer} setAnswer={setAnswer} steps={steps} setSteps={setSteps} readOnly={ro} onAct={act} pr={pr} />
            <div className="tx-acts end"><button className="btn sm" disabled={ro} onClick={() => submit(false)}><Icon n="send" size={15} /> {t(stage === 'checking' ? 'tx.checking' : 'tx.submit')}</button></div>
          </>}
          {kind === 'circuit' && <>
            <CircuitBench task={task} values={values} setValues={setValues} notes={steps} setNotes={setSteps} readOnly={ro} reading={reading} onMeasure={doMeasure} onAct={act} pr={pr} />
            <div className="tx-acts end"><button className="btn sm" disabled={ro} onClick={() => submit(false)}><Icon n="send" size={15} /> {t(stage === 'checking' ? 'tx.checking' : 'tx.submit')}</button></div>
          </>}
        </main>

        <aside className="tx-rail">
          <div className="tx-tiles">
            <div className={'tx-tile ai' + (voice.speaking ? ' speaking' : '')}>
              {avatar !== 'failed'
                ? <RealAvatar persona={P.id} photo={P.photo} name={P.name} onReady={() => { setAvatar('ready'); avatarP.current.resolve('ready') }}
                    onFail={() => { setAvatar('failed'); avatarP.current.resolve('failed') }} />
                : <img src={P.photo} alt={t('avatar.alt', { name: P.name })} />}
              <span className="tx-plate">{P.first}</span>
            </div>
            <div className={'tx-tile me' + (faceFlag ? ' flag' : '')}>
              <video ref={camVideo} autoPlay muted playsInline />
              <span className="tx-plate">{t('tx.you')}</span>
            </div>
          </div>
          {caption && <div className="tx-caption" aria-live="polite"><b>{P.first}:</b> {caption}</div>}

          {stage === 'followup' || stage === 'finishing' ? (
            <section className="tx-card tx-fu">
              <div className="tx-lbl">{t('tx.fu.q', { a: Math.min(qi + 1, nq || 1), b: nq || 1 })}</div>
              <p className="tx-fuq">{question?.text}</p>
              <textarea value={mic.text} aria-label={t('tx.fu.answer')} placeholder={t(typing ? 'tx.fu.typePh' : mic.on ? 'tx.fu.speakPh' : 'tx.fu.waitPh')}
                onKeyDown={e => { pr.inputProps.onKeyDown(e); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sendAnswer() }} onBeforeInput={pr.inputProps.onBeforeInput}
                onChange={e => { voice.speaking && voice.stop(); if (mic.on) { mic.stop(); setTyping(true) } pr.inputProps.onInputLen(e.target.value.length); mic.setText(e.target.value) }} />
              <div className="tx-furow">
                {mic.supported && <button className={'btn ghost sm' + (!typing && mic.on ? ' on' : '')} onClick={() => {
                  if (typing) { setTyping(false); mic.start() } else if (mic.on) { mic.stop(); setTyping(true) } else mic.start()
                }}><Icon n={!typing && mic.on ? 'mic' : 'micoff'} size={15} /> {t(!typing && mic.on ? 'tx.fu.listening' : 'tx.fu.speak')}</button>}
                {mic.supported && !typing && <label className="tx-speak">{t('iv.speakIn')}
                  <select value={speakLang} onChange={e => { const v = e.target.value; setSpeakLang(v); try { localStorage.setItem('pp_speak', v) } catch { } if (mic.on) { mic.stop(); setTimeout(() => mic.start(), 250) } }}>
                    <option value="en">English</option><option value="hi">हिन्दी</option><option value="kn">ಕನ್ನಡ</option>
                  </select></label>}
                {mic.error && <span className="tx-small bad">{t.has('iv.micErr.' + mic.error) ? t('iv.micErr.' + mic.error) : MIC_ERR[mic.error]}</span>}
              </div>
              <div className="tx-furow">
                <button className="btn ghost sm" disabled={busy || stage !== 'followup'} onClick={() => sendAnswer(true)}>{t('tx.fu.skip')}</button>
                <button className="btn sm" disabled={busy || !mic.text.trim() || stage !== 'followup'} onClick={() => sendAnswer()}><Icon n="send" size={15} /> {t(busy ? 'tx.fu.sending' : 'tx.fu.send')}</button>
              </div>
            </section>
          ) : null}

          <details className="tx-card tx-task" open={taskOpen} onToggle={e => setTaskOpen(e.currentTarget.open)}>
            <summary><Icon n="file" size={15} /> {t('tx.task')}</summary>
            <p className="tx-stmt">{task.statement}</p>
            {kind === 'code' && <>
              <div className="tx-lbl">{t('tx.examples')}</div>
              {task.samples.map((x, i) => <div key={i} className="tx-ex"><code>{task.fn[codeLang]}({x.args.map(a => JSON.stringify(a)).join(', ')})</code><span>{'→'} <code>{JSON.stringify(x.expected)}</code></span></div>)}
              <p className="tx-small">{t('tx.hiddenNote')}</p>
            </>}
            {kind === 'circuit' && <p className="tx-small">{t('tx.c.note')}</p>}
          </details>
        </aside>
      </div>

      {pr.alert && <div className="tx-alert" role="alert"><Icon n="alert" size={15} /> {t.p(pr.alert)}</div>}
      {(pr.locked || camOff || scrLost) && stage !== 'finishing' && <div className="tx-lock" role="dialog" aria-modal="true"><div>
        <Icon n={camOff ? 'camoff' : scrLost ? 'screen' : 'lock'} size={34} />
        <h2>{t('tx.lock.title')}</h2>
        <p className="muted">{t(camOff ? 'tx.lock.cam' : scrLost ? 'tx.lock.screen' : pr.locked === 'hidden' ? 'tx.lock.tab' : 'tx.lock.fs')}</p>
        {camOff ? <button className="btn" onClick={cam.start}><Icon n="cam" size={16} /> {t('tx.l.camBtn')}</button>
          : scrLost ? <button className="btn" onClick={screen.request}><Icon n="screen" size={16} /> {t('tx.l.scrAgain')}</button>
            : <button className="btn" onClick={pr.resume}>{t('tx.lock.back')}</button>}
        <p className="tx-small">{t('tx.lock.note')}</p>
      </div></div>}
    </div>
  )
}

function Proctor({ pr, screen, cam }) {
  const t = useT()
  const c = pr.counts, sc = screen.counts()
  const face = { ok: 'ok', away: 'warn', none: 'bad', multi: 'bad', starting: '', unavailable: 'warn' }[cam ? pr.face : 'none'] ?? ''
  const flags = c.tab_hidden + c.blur + c.fs_exits + c.paste_blocked + c.copy_blocked + c.bulk_insert + c.robotic_typing + c.devtools + c.split_screen + c.multi_face + sc.screen_not_monitor + sc.screen_stopped
  const scr = ['monitor', 'unknown'].includes(screen.state) ? 'ok' : screen.state === 'unsupported' ? '' : 'warn'
  return (
    <details className="tx-proctor">
      <summary title={t('iv.proctoring')}><Icon n="lock" size={13} /><span>{t('iv.proctored')}</span><i className={face === 'bad' || flags > 3 ? 'bad' : flags || face === 'warn' ? 'warn' : 'ok'} /></summary>
      <div className="tx-proctor-body">
        <span className={'tx-chip ' + face}><Icon n="face" size={12} /> {t('iv.pf.' + (cam ? pr.face : 'none'))}</span>
        <span className={'tx-chip ' + scr}><Icon n="screen" size={12} /> {t('tx.p.screen.' + screen.state)}</span>
        <span className={'tx-chip ' + (flags ? 'warn' : 'ok')}>{t('iv.flags', { n: flags })}</span>
        <p className="tx-small">{t('tx.p.note')}</p>
      </div>
    </details>
  )
}

/* ------------------------------------------------------------------ result */
function Result({ r }) {
  const t = useT()
  if (!r) return <div className="narrow"><h1>{t('tx.err')}</h1><Link className="btn" href="/l/prove">{t('tx.again')}</Link></div>
  return (
    <div className="tx-lobby tx-done">
      <div className="closebar"><Link href="/l" aria-label={t('close')}><Icon n="x" /></Link><span className="kicker">{t('tx.name')}</span></div>
      <header className="tx-head">
        <div className="tx-lbl">{t('tx.kind.' + r.kind)}{r.job ? ` · ${r.job.title}, ${r.job.org}` : ''}</div>
        <h1>{r.title}</h1>
        <p className="muted">{t(r.job ? 'tx.done.sent' : 'tx.done.practice', { org: r.job?.org || '' })}</p>
      </header>
      <TechResult r={r} learner />
      {r.round_id && <section className="tx-card"><MyIntegrity kind="technical" sid={r.round_id} /></section>}
      <p className="tx-small">{t('tx.done.evidence', { n: r.rubric?.level ?? 0 })}</p>
      <div className="row" style={{ marginTop: 12 }}>
        <Link className="btn" href="/l">{t('tHome')}</Link>
        <Link className="btn ghost" href="/l/path">{t('iv.openPath')}</Link>
        <a className="btn ghost" href="/l/technical">{t('tx.again')}</a>
      </div>
    </div>
  )
}

export default function Technical() { return <Suspense><TechInner /></Suspense> }
