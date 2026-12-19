// Adaptive items, then open tasks (text or voice). Owner: P4.
// TODO(P4): offline answer queue, nicer progress, voice UI polish.
import { useEffect, useRef, useState, useContext } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, store } from '../api'
import { LangCtx, SPEECH_LANG, useT } from '../i18n'

export default function Assess() {
  const t = useT(), nav = useNavigate(), { lang } = useContext(LangCtx)
  const sess = store.get('session')
  const [item, setItem] = useState(sess?.item)
  const [progress, setProgress] = useState(sess?.progress)
  const [ans, setAns] = useState('')
  const [tasks, setTasks] = useState(null)
  const [ti, setTi] = useState(0)
  const [busy, setBusy] = useState(false)
  const shown = useRef(Date.now()), pasted = useRef(false), tabs = useRef(0)

  useEffect(() => {
    const h = () => { if (document.hidden) tabs.current++ }
    document.addEventListener('visibilitychange', h)
    return () => document.removeEventListener('visibilitychange', h)
  }, [])
  useEffect(() => { if (sess && !item && !tasks) api.tasks(sess.session_id).then(setTasks) }, [item])
  if (!sess) return <p>Start from home.</p>

  const meta = () => ({ ms: Date.now() - shown.current, paste: pasted.current })
  const reset = () => { setAns(''); shown.current = Date.now(); pasted.current = false }

  async function submitItem(value) {
    setBusy(true)
    const r = await api.answer(sess.session_id, { item_id: item.item_id, answer: value, ...meta(), tab_switches: tabs.current })
    setProgress(r.progress); setItem(r.item); reset(); setBusy(false)
  }
  async function submitTask() {
    setBusy(true)
    const task = tasks[ti]
    const s = await api.task(sess.session_id, { task_id: task.task_id, text: ans, lang, mode: 'text', ...meta() })
    store.set('task_' + task.task_id, s)
    reset(); setBusy(false)
    if (ti + 1 < tasks.length) setTi(ti + 1)
    else { store.set('profile', await api.finish(sess.session_id)); nav('/results') }
  }

  if (item) return (
    <>
      <div className="bar"><i style={{ width: `${100 * progress.answered / progress.max}%` }} /></div>
      <div className="card">
        <p><b>{item.head}</b></p>
        {item.code && <pre>{item.code}</pre>}
        {item.kind === 'mcq'
          ? item.options.map(o => <button key={o} className="opt" disabled={busy} onClick={() => submitItem(o)}>{o}</button>)
          : <>
              <input inputMode="numeric" value={ans} onChange={e => setAns(e.target.value)} onPaste={() => (pasted.current = true)} placeholder={t('answer')} />
              <button className="btn" disabled={!ans || busy} onClick={() => submitItem(ans)}>{t('next')}</button>
            </>}
      </div>
    </>
  )
  if (!tasks) return <p>{t('loading')}</p>
  const task = tasks[ti]
  return (
    <div className="card">
      <h2>{t('task')} ({ti + 1}/{tasks.length})</h2>
      <p>{task.prompt}</p>
      {task.code && <pre>{task.code}</pre>}
      <textarea value={ans} onChange={e => setAns(e.target.value)} onPaste={() => (pasted.current = true)} placeholder={t('answer')} />
      <Mic lang={lang} onText={x => setAns(a => (a ? a + ' ' : '') + x)} />
      <button className="btn" disabled={!ans.trim() || busy} onClick={submitTask}>{busy ? t('loading') : t('submit')}</button>
    </div>
  )
}

function Mic({ lang, onText }) {
  const t = useT()
  const [on, setOn] = useState(false), rec = useRef(null)
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!SR) return null
  function toggle() {
    if (on) { rec.current?.stop(); return }
    const r = new SR(); r.lang = SPEECH_LANG[lang]; r.interimResults = false; r.continuous = true
    r.onresult = e => onText(Array.from(e.results).slice(e.resultIndex).map(x => x[0].transcript).join(' '))
    r.onend = () => setOn(false)
    rec.current = r; r.start(); setOn(true)
  }
  return <button className="btn ghost" onClick={toggle}>{on ? t('stop') : t('speak')}</button>
}
