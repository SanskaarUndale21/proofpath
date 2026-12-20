'use client'
// Skill challenge (full screen). Default: the interactive challenge (build, connect, order, predict, fix, explain).
// Multiple choice only when the learner picks "Quick quiz". Re-prove (?skill=S23) uses interactive tasks on that skill.
// Sandbox (?skill=S69&sim=1): job simulations only. Case question (?task=P22): one open task. &track= returns to the track.
// Both end on "What changed".
import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, getMeta, skillName } from '@/lib/api'
import { useLang, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import ItemView from '@/components/ItemView'
import Delta from '@/components/Delta'
import { unlockAudio, useListener } from '@/components/voice'
import QuestionStage, { DeliverySettings } from '@/components/quiz/QuestionStage'
import { usePrefs } from '@/components/quiz/prefs'
import { useGuard } from '@/components/quiz/useGuard'
import { Confidence, ProbeCard } from '@/components/quiz/Probe'
import { useConsentCamera } from '@/components/quiz/useConsentCamera'
import { Icon, Skel } from '@/components/ui'
import Interactive, { KINDS } from '@/components/challenge/Interactive'
import { words } from '@/components/challenge/strings'
import '@/components/challenge/challenge.css'
import { useIntegrity } from '@/components/integrity/useIntegrity'
import { IntegrityGate, IntegrityRules, MyIntegrity } from '@/components/integrity/Timeline'

export default function Page() { return <Suspense fallback={<Skel h={120} />}><Gated /></Suspense> }

// Assessed checks that start on their own (3 minute re-prove, sandbox task, case question) show the rules first.
// The normal challenge shows the same rules on its start screen. Light mode: no camera, works on any phone.
function Gated() {
  const q = useSearchParams()
  return q.get('skill') || q.get('task') || q.get('sim') ? <IntegrityGate mode="light"><Challenge /></IntegrityGate> : <Challenge />
}

// Light integrity recorder for a session that runs inside another component (the interactive challenge)
// children: render function that receives the recorder's emit (spoken prompts log captions and replays into it)
function Recorder({ kind, sid, children }) {
  const t = useT(), ig = useIntegrity({ kind, sessionId: sid, mode: 'light' })
  return <>{ig.alert ? <div className="note" role="status" style={{ margin: '0 0 8px' }}>{t.p(ig.alert)}</div> : null}{children?.(ig.emit)}</>
}

function Challenge() {
  const { lang } = useLang(), q = useSearchParams(), t = useT()
  const { user } = useAuth()
  const w = words(lang)
  const focus = q.get('skill') ? q.get('skill').split(',').filter(Boolean) : null
  const sim = q.get('sim') === '1', task = q.get('task'), track = q.get('track')
  const [mode, setMode] = useState(q.get('mode') === 'quiz' ? 'quiz' : 'interactive')
  const [sess, setSess] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [meta, setMeta] = useState(null), [quiz, setQuiz] = useState(false)
  useEffect(() => { getMeta().then(setMeta) }, [])
  useEffect(() => { if (focus && user && !sim && !task) begin() }, [user]) // eslint-disable-line react-hooks/exhaustive-deps

  async function begin() {
    if (mode === 'quiz') { unlockAudio(); setQuiz(true); return }
    setBusy(true); setErr('')
    try {
      // every task of the session comes down now, so a weak signal later does not stop the challenge
      setSess(await api.iStart({ learner_id: user.learner_id, role_id: user.learner.target_role, lang, ...(focus ? { skills: focus } : {}) }))
    } catch (e) {
      // skills with no interactive tasks yet (Cybersecurity, Healthcare): use the adaptive engine, which serves job simulations
      if (/no interactive tasks/i.test(e.message || '')) setQuiz(true)
      else setErr(e.message)
    } finally { setBusy(false) }
  }

  const close = <div className="closebar"><Link href="/l" aria-label={w.close}><Icon n="x" /></Link>
    <span className="kicker">{focus ? `${w.reprove}, ${focus.map(s => skillName(meta, s)).join(', ')}` : w.challenge}</span></div>

  // Sandbox simulations and case questions run on the adaptive item engine (sort, slider, open task)
  if (sim || task) return user ? <Quiz focus={focus} sim={sim} task={task} track={track} autostart /> : <Skel h={120} />
  if (quiz) return <Quiz focus={focus} autostart />
  if (sess) return <>{close}<Recorder kind="challenge" sid={sess.session_id}>{emit => <Interactive sess={sess} lang={lang} learnerId={user.learner_id} focus={focus} emit={emit} handle={user.handle} />}</Recorder></>

  return (
    <>{close}
      {focus ? <><Skel h={30} w="60%" /><Skel h={120} style={{ marginTop: 14 }} /></> : <>
        <h1>{w.title}</h1>
        <p className="lede">{w.lede}</p>
        <div className="ic-modes" role="radiogroup" aria-label={w.challengeType}>
          {[['interactive', w.modeInteractive, w.modeInteractiveD], ['quiz', w.modeQuiz, w.modeQuizD]].map(([k, a, b]) => (
            <button key={k} type="button" role="radio" aria-checked={mode === k} className={'ic-mode' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}><b>{a}</b><small>{b}</small></button>))}
        </div>
        {mode === 'interactive' && <div className="card ic-kinds">
          {KINDS.map(k => <div key={k} className="ic-kind"><b>{w.kinds[k]}</b><span>{w.kindsD[k]}</span></div>)}
        </div>}
        <p className="note">{w.fair}</p>
        <IntegrityRules mode="light" />
        {mode === 'interactive' && <p className="note">{w.offlineOk}</p>}
        <button className="btn block" style={{ minHeight: 54 }} disabled={busy || !user} onClick={begin}>{busy ? w.loading : w.start}</button>
      </>}
      {err && <p className="bad-t">{err}</p>}
    </>
  )
}

// The original multiple choice path, kept for people who choose it.
function Quiz({ focus, autostart, sim = false, task = null, track = null }) {
  const t = useT(), { lang } = useLang(), w = words(lang)
  const { user } = useAuth()
  const [sess, setSess] = useState(null), [item, setItem] = useState(null), [prog, setProg] = useState(null)
  const [last, setLast] = useState(null), [tasks, setTasks] = useState(null), [ti, setTi] = useState(0)
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [delta, setDelta] = useState(null), [meta, setMeta] = useState(null)
  const [gain, setGain] = useState(0)
  const shown = useRef(0), pasted = useRef(false), tabs = useRef(0)
  const mic = useListener(lang)
  const cam = useConsentCamera()
  const ig = useIntegrity({ kind: sim || task ? 'sandbox' : 'challenge', sessionId: sess?.session_id || null, mode: 'light', active: !delta,
    camera: cam.on, videoRef: cam.videoRef })
  const prefs = usePrefs(), guard = useGuard(!!sess && !delta)
  const [probe, setProbe] = useState(null)   // explain-why follow up, holds the next step until answered or skipped
  const spoken = prefs.delivery !== 'text'
  useEffect(() => { if (sess && prefs.ready && prefs.delivery === 'text') ig.emit('text_mode', { d: { reason: 'chosen' } }) }, [sess?.session_id, prefs.ready]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { guard.reset() }, [item?.item_id, item?.variant, ti, tasks]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    getMeta().then(setMeta)
    const h = () => { if (document.hidden) tabs.current++ }
    document.addEventListener('visibilitychange', h)
    return () => document.removeEventListener('visibilitychange', h)
  }, [])
  useEffect(() => { if (autostart) begin() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function begin() {
    setBusy(true); setErr('')
    try {
      const s = await api.start({ learner_id: user.learner_id, role_id: user.learner.target_role, lang,
        ...(task ? { task } : focus ? { skills: focus, sim } : {}) })
      setSess(s); setItem(s.item); setProg(s.progress); shown.current = Date.now()
      if (!s.item) { const ts = await api.tasks(s.session_id); if (ts.length) setTasks(ts); else await end(s.session_id) }
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  // timing from when the question was fully delivered, plus idle and away time (review flags only, never the score)
  const meta_ = () => ({ ...guard.snapshot(), paste: pasted.current, delivery: prefs.delivery, hearing: prefs.hearing, extra_time: prefs.extra })
  async function end(sid) {
    const out = await api.finish(sid)
    if (!sim && !task) // sandbox runs are recorded by the server when they finish
      await api.progress(user.learner_id, { kind: focus ? 'reprove' : 'challenge', ref: sid, skill_id: focus?.[0] || null, minutes: focus ? 3 : 10 }).catch(() => {})
    setDelta(out.delta)
  }
  async function onAnswer(v) {
    setBusy(true)
    try {
      const r = await api.answer(sess.session_id, { item_id: item.item_id, answer: v, ...meta_(), tab_switches: tabs.current })
      setLast(r.correct); setGain(r.xp || 0); setProg(r.progress); pasted.current = false
      setTimeout(() => setLast(null), 1100)
      if (r.probe) { setItem(null); setProbe({ ...r.probe, next: r }); return }
      await advance(r)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function advance(r) {
    setItem(r.item); shown.current = Date.now()
    if (!r.item) { const ts = await api.tasks(sess.session_id); if (ts.length) setTasks(ts); else await end(sess.session_id) }
  }
  async function afterProbe() {
    const r = probe.next
    setProbe(null); setBusy(true)
    try { await advance(r) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function submitTask() {
    setBusy(true)
    try {
      ig.answered(mic.text, Date.now() - shown.current, { voice: !!mic.firstAt, item: tasks[ti].task_id })
      await api.task(sess.session_id, { task_id: tasks[ti].task_id, text: mic.text, lang, mode: mic.firstAt ? 'voice' : 'text', ...meta_() })
      mic.stop(); mic.reset(); pasted.current = false; shown.current = Date.now()
      if (ti + 1 < tasks.length) setTi(ti + 1)
      else await end(sess.session_id)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const close = <div className="closebar"><Link href={track ? `/l/track?id=${track}` : '/l'} aria-label={t('close')}><Icon n="x" /></Link>
    <span className="kicker">{task ? `${t('m_sandbox')}, ${t('trk.case')}` : sim ? `${t('m_sandbox')}, ${focus.map(s => skillName(meta, s)).join(', ')}`
      : focus ? `${t('reprove')}, ${focus.map(s => skillName(meta, s)).join(', ')}` : t('challenge')}</span></div>

  if (delta) return <>{close}<Delta d={delta} />
    {sess && <Confidence sid={sess.session_id} skillName={s => skillName(meta, s)} />}
    {sess && <div className="card" style={{ marginTop: 12 }}><MyIntegrity kind={sim || task ? 'sandbox' : 'challenge'} sid={sess.session_id} /></div>}
    {track && <Link className="btn ghost block" style={{ marginTop: 12 }} href={`/l/track?id=${track}`}><Icon n="path" size={18} /> {t('trk.backPath')}</Link>}</>

  if (!sess) return <>{close}<Skel h={30} w="60%" /><Skel h={120} style={{ marginTop: 14 }} />{err && <p className="bad-t">{err}</p>}</>

  const pct = prog ? Math.round(100 * prog.answered / Math.max(prog.max, 1)) : 0
  return (
    <>
      {close}
      <div className="meter"><i style={{ width: (item ? pct : 100) + '%' }} /></div>
      <div className="spread" style={{ margin: '8px 0', minHeight: 24 }}>
        <span className="row" style={{ gap: 4 }}>{prog && Object.entries(prog.skills).map(([s, v]) => <span key={s} className="tag">{skillName(meta, s)}, {v.n}</span>)}</span>
        {last !== null && <span className={last ? 'ok-t' : 'bad-t'}>{last ? w.correctHarder : w.notQuite}
          {last && gain > 0 && <span className="xpchip xppop">{t('xp.plus', { n: gain })}</span>}</span>}
      </div>
      <details className="qg-details"><summary className="note">{t('qg.setH')}</summary><DeliverySettings prefs={prefs} emit={ig.emit} />
        <label className="qg-set"><input type="checkbox" checked={cam.on} onChange={e => (e.target.checked ? cam.start() : cam.stop())} />
          <span><b>{t('qg.cam')}</b><small>{t('qg.camD')}</small></span></label></details>
      {cam.on && <div className="qg-cam"><video ref={cam.videoRef} muted playsInline autoPlay aria-hidden="true" /><span className="note">{t('qg.camOn')}</span></div>}
      {cam.failed && <p className="note">{t('qg.camFail')}</p>}
      {probe && <ProbeCard sid={sess.session_id} probe={probe} lang={lang} onDone={afterProbe} />}
      <div className={'qg-guard' + (guard.away ? ' qg-away' : '')}>
      {guard.away && <div className="qg-awaymsg" role="status">{t('qg.away')}</div>}
      <div className="card">
        {probe ? null : item ? <QuestionStage key={item.item_id + (item.variant || '')} item={item} lang={lang} delivery={prefs.delivery} hearing={prefs.hearing}
            handle={user?.handle} emit={ig.emit} onDelivered={guard.delivered}>
            <ItemView key={item.item_id} item={item} busy={busy} onAnswer={onAnswer} onPaste={() => (pasted.current = true)} spoken={spoken} />
          </QuestionStage>
          : tasks ? <QuestionStage key={tasks[ti].task_id} item={{ item_id: tasks[ti].task_id, kind: 'task', head: tasks[ti].prompt, code: tasks[ti].code }}
            lang={lang} delivery={prefs.delivery} hearing={prefs.hearing} handle={user?.handle} emit={ig.emit} onDelivered={guard.delivered}>
            <div className="kicker">{w.showThinking.replace('{i}', ti + 1).replace('{n}', tasks.length)}</div>
            {!spoken && <h2>{tasks[ti].prompt}</h2>}
            {!spoken && tasks[ti].code && <pre>{tasks[ti].code}</pre>}
            <textarea value={mic.text} onChange={e => mic.setText(e.target.value)} onPaste={() => (pasted.current = true)} placeholder={t('answer')} />
            {mic.supported && <button className="btn ghost block" onClick={mic.on ? mic.stop : mic.start}><Icon n="mic" size={18} /> {mic.on ? t('stop') : t('speak')}</button>}
            <div className="note">{w.anyLang}</div>
            <button className="btn block" style={{ marginTop: 10 }} disabled={!mic.text.trim() || busy} onClick={submitTask}>{busy ? t('loading') : t('submit')}</button>
          </QuestionStage> : <Skel h={120} />}
      </div>
      </div>
      {ig.alert && <div className="note" role="status" style={{ marginTop: 8 }}>{t.p(ig.alert)}</div>}
      {err && <p className="bad-t">{err}</p>}
    </>
  )
}
