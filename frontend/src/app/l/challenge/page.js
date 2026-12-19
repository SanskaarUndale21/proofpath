'use client'
// Skill challenge (full screen). Default: the interactive challenge (build, connect, order, predict, fix, explain).
// Multiple choice only when the learner picks "Quick quiz". Re-prove (?skill=S23) uses interactive tasks on that skill.
// Both end on "What changed".
import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, getMeta, skillName } from '@/lib/api'
import { useLang, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import ItemView from '@/components/ItemView'
import Delta from '@/components/Delta'
import { useListener } from '@/components/voice'
import { Icon, Skel } from '@/components/ui'
import Interactive, { KINDS } from '@/components/challenge/Interactive'
import { words } from '@/components/challenge/strings'
import '@/components/challenge/challenge.css'

export default function Page() { return <Suspense fallback={<Skel h={120} />}><Challenge /></Suspense> }

function Challenge() {
  const { lang } = useLang(), q = useSearchParams(), t = useT()
  const { user } = useAuth()
  const w = words(lang)
  const focus = q.get('skill') ? q.get('skill').split(',').filter(Boolean) : null
  const [mode, setMode] = useState(q.get('mode') === 'quiz' ? 'quiz' : 'interactive')
  const [sess, setSess] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [meta, setMeta] = useState(null), [quiz, setQuiz] = useState(false)
  useEffect(() => { getMeta().then(setMeta) }, [])
  useEffect(() => { if (focus && user) begin() }, [user]) // eslint-disable-line react-hooks/exhaustive-deps

  async function begin() {
    if (mode === 'quiz') { setQuiz(true); return }
    setBusy(true); setErr('')
    try {
      // every task of the session comes down now, so a weak signal later does not stop the challenge
      setSess(await api.iStart({ learner_id: user.learner_id, role_id: user.learner.target_role, lang, ...(focus ? { skills: focus } : {}) }))
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const close = <div className="closebar"><Link href="/l" aria-label={w.close}><Icon n="x" /></Link>
    <span className="kicker">{focus ? `${w.reprove}, ${focus.map(s => skillName(meta, s)).join(', ')}` : w.challenge}</span></div>

  if (quiz) return <Quiz focus={focus} autostart />
  if (sess) return <>{close}<Interactive sess={sess} lang={lang} learnerId={user.learner_id} focus={focus} /></>

  return (
    <>{close}
      {focus ? <><Skel h={30} w="60%" /><Skel h={120} style={{ marginTop: 14 }} /></> : <>
        <h1>{w.title}</h1>
        <p className="lede">{w.lede}</p>
        <div className="ic-modes" role="radiogroup" aria-label="Challenge type">
          {[['interactive', w.modeInteractive, w.modeInteractiveD], ['quiz', w.modeQuiz, w.modeQuizD]].map(([k, a, b]) => (
            <button key={k} type="button" role="radio" aria-checked={mode === k} className={'ic-mode' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}><b>{a}</b><small>{b}</small></button>))}
        </div>
        {mode === 'interactive' && <div className="card ic-kinds">
          {KINDS.map(k => <div key={k} className="ic-kind"><b>{w.kinds[k]}</b><span>{w.kindsD[k]}</span></div>)}
        </div>}
        <p className="note">{w.fair}</p>
        {mode === 'interactive' && <p className="note">{w.offlineOk}</p>}
        <button className="btn block" style={{ minHeight: 54 }} disabled={busy || !user} onClick={begin}>{busy ? w.loading : w.start}</button>
      </>}
      {err && <p className="bad-t">{err}</p>}
    </>
  )
}

// The original multiple choice path, kept for people who choose it.
function Quiz({ focus, autostart }) {
  const t = useT(), { lang } = useLang()
  const { user } = useAuth()
  const [sess, setSess] = useState(null), [item, setItem] = useState(null), [prog, setProg] = useState(null)
  const [last, setLast] = useState(null), [tasks, setTasks] = useState(null), [ti, setTi] = useState(0)
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [delta, setDelta] = useState(null), [meta, setMeta] = useState(null)
  const shown = useRef(0), pasted = useRef(false), tabs = useRef(0)
  const mic = useListener(lang)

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
      const s = await api.start({ learner_id: user.learner_id, role_id: user.learner.target_role, lang, ...(focus ? { skills: focus } : {}) })
      setSess(s); setItem(s.item); setProg(s.progress); shown.current = Date.now()
      if (!s.item) { const ts = await api.tasks(s.session_id); if (ts.length) setTasks(ts); else await end(s.session_id) }
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const meta_ = () => ({ ms: Date.now() - shown.current, paste: pasted.current })
  async function end(sid) {
    const out = await api.finish(sid)
    await api.progress(user.learner_id, { kind: focus ? 'reprove' : 'challenge', ref: sid, skill_id: focus?.[0] || null, minutes: focus ? 3 : 10 }).catch(() => {})
    setDelta(out.delta)
  }
  async function onAnswer(v) {
    setBusy(true)
    try {
      const r = await api.answer(sess.session_id, { item_id: item.item_id, answer: v, ...meta_(), tab_switches: tabs.current })
      setLast(r.correct); setProg(r.progress); pasted.current = false
      setTimeout(() => setLast(null), 1100)
      setItem(r.item); shown.current = Date.now()
      if (!r.item) { const ts = await api.tasks(sess.session_id); if (ts.length) setTasks(ts); else await end(sess.session_id) }
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function submitTask() {
    setBusy(true)
    try {
      await api.task(sess.session_id, { task_id: tasks[ti].task_id, text: mic.text, lang, mode: mic.firstAt ? 'voice' : 'text', ...meta_() })
      mic.stop(); mic.reset(); pasted.current = false; shown.current = Date.now()
      if (ti + 1 < tasks.length) setTi(ti + 1)
      else await end(sess.session_id)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const close = <div className="closebar"><Link href="/l" aria-label={t('close')}><Icon n="x" /></Link>
    <span className="kicker">{focus ? `${t('reprove')}, ${focus.map(s => skillName(meta, s)).join(', ')}` : t('challenge')}</span></div>

  if (delta) return <>{close}<Delta d={delta} /></>

  if (!sess) return <>{close}<Skel h={30} w="60%" /><Skel h={120} style={{ marginTop: 14 }} />{err && <p className="bad-t">{err}</p>}</>

  const pct = prog ? Math.round(100 * prog.answered / Math.max(prog.max, 1)) : 0
  return (
    <>
      {close}
      <div className="meter"><i style={{ width: (item ? pct : 100) + '%' }} /></div>
      <div className="spread" style={{ margin: '8px 0', minHeight: 24 }}>
        <span className="row" style={{ gap: 4 }}>{prog && Object.entries(prog.skills).map(([s, v]) => <span key={s} className="tag">{skillName(meta, s)}, {v.n}</span>)}</span>
        {last !== null && <span className={last ? 'ok-t' : 'bad-t'}>{last ? 'Correct, next one is harder' : 'Not quite, adjusting'}</span>}
      </div>
      <div className="card">
        {item ? <ItemView item={item} busy={busy} onAnswer={onAnswer} onPaste={() => (pasted.current = true)} />
          : tasks ? <>
            <div className="kicker">Show your thinking, {ti + 1}/{tasks.length}</div>
            <h2>{tasks[ti].prompt}</h2>
            {tasks[ti].code && <pre>{tasks[ti].code}</pre>}
            <textarea value={mic.text} onChange={e => mic.setText(e.target.value)} onPaste={() => (pasted.current = true)} placeholder={t('answer')} />
            {mic.supported && <button className="btn ghost block" onClick={mic.on ? mic.stop : mic.start}><Icon n="mic" size={18} /> {mic.on ? t('stop') : t('speak')}</button>}
            <div className="note">any language. thinking is scored, not grammar, accent or length</div>
            <button className="btn block" style={{ marginTop: 10 }} disabled={!mic.text.trim() || busy} onClick={submitTask}>{busy ? t('loading') : t('submit')}</button>
          </> : <Skel h={120} />}
      </div>
      {err && <p className="bad-t">{err}</p>}
    </>
  )
}
