'use client'
// Adaptive skill challenge: interactive tasks, then one written "show your thinking" task.
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import { useLang, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import ItemView from '@/components/ItemView'
import { useListener } from '@/components/voice'

export default function Challenge() {
  const t = useT(), { lang } = useLang(), router = useRouter()
  const { user } = useAuth()
  const [sess, setSess] = useState(null), [item, setItem] = useState(null), [prog, setProg] = useState(null)
  const [last, setLast] = useState(null), [tasks, setTasks] = useState(null), [ti, setTi] = useState(0)
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const shown = useRef(0), pasted = useRef(false), tabs = useRef(0)
  const mic = useListener(lang)

  useEffect(() => {
    const h = () => { if (document.hidden) tabs.current++ }
    document.addEventListener('visibilitychange', h)
    return () => document.removeEventListener('visibilitychange', h)
  }, [])

  async function begin() {
    setBusy(true); setErr('')
    try {
      const s = await api.start({ learner_id: user.learner_id, role_id: user.learner.target_role, lang })
      setSess(s); setItem(s.item); setProg(s.progress); shown.current = Date.now()
      if (!s.item) setTasks(await api.tasks(s.session_id))
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const meta = () => ({ ms: Date.now() - shown.current, paste: pasted.current })

  async function onAnswer(v) {
    setBusy(true)
    try {
      const r = await api.answer(sess.session_id, { item_id: item.item_id, answer: v, ...meta(), tab_switches: tabs.current })
      setLast(r.correct); setProg(r.progress); pasted.current = false
      setTimeout(() => setLast(null), 900)
      setItem(r.item); shown.current = Date.now()
      if (!r.item) setTasks(await api.tasks(sess.session_id))
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function submitTask() {
    setBusy(true)
    try {
      const task = tasks[ti]
      await api.task(sess.session_id, { task_id: task.task_id, text: mic.text, lang, mode: 'text', ...meta() })
      mic.setText(''); pasted.current = false; shown.current = Date.now()
      if (ti + 1 < tasks.length) setTi(ti + 1)
      else { await api.finish(sess.session_id); router.push('/l/results') }
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  if (!sess) return (
    <div className="narrow">
      <div className="kicker">{t('challenge')}</div>
      <h1>Show, don't tell.</h1>
      <p className="lede">About 12 short tasks, then one written answer. Tasks adapt to you: get one right and the next is harder. No trick questions, no timer on screen.</p>
      <div className="card">
        <div className="note">build code from blocks · find the buggy line · spot the wrong row · predict output</div>
        <div className="note">fresh numbers every time · answers are checked on the server</div>
        <div className="note">switching tabs or pasting is noted, never auto-failed</div>
      </div>
      {err && <p className="bad-t">{err}</p>}
      <button className="btn block" disabled={busy} onClick={begin}>{busy ? t('loading') : t('start')} →</button>
    </div>
  )

  const pct = prog ? Math.round(100 * prog.answered / prog.max) : 0
  return (
    <div className="narrow">
      <div className="spread" style={{ marginBottom: 8 }}>
        <span className="note">{prog?.answered ?? 0} answered · adaptive</span>
        {last !== null && <span className={last ? 'ok-t' : 'bad-t'}>{last ? '✓ correct, going harder' : '✗ not quite, adjusting'}</span>}
      </div>
      <div className="meter"><i style={{ width: (item ? pct : 100) + '%' }} /></div>
      {prog && <div className="row" style={{ margin: '10px 0' }}>{Object.entries(prog.skills).map(([s, v]) =>
        <span key={s} className="tag" title={`ability ${v.theta} ± ${v.se}`}>{s} · {v.n}</span>)}</div>}

      <div className="card">
        {item ? <ItemView item={item} busy={busy} onAnswer={onAnswer} onPaste={() => (pasted.current = true)} />
          : tasks ? <>
            <div className="kicker">Show your thinking · {ti + 1}/{tasks.length}</div>
            <h2>{tasks[ti].prompt}</h2>
            {tasks[ti].code && <pre>{tasks[ti].code}</pre>}
            <textarea value={mic.text} onChange={e => mic.setText(e.target.value)} onPaste={() => (pasted.current = true)} placeholder={t('answer')} />
            {mic.supported && <button className="btn ghost block" onClick={mic.on ? mic.stop : mic.start}>{mic.on ? '■ ' + t('stop') : '🎙 ' + t('speak')}</button>}
            <div className="note">Any language. Thinking is scored, not grammar, accent or length.</div>
            <button className="btn block" style={{ marginTop: 10 }} disabled={!mic.text.trim() || busy} onClick={submitTask}>{busy ? t('loading') : t('submit')}</button>
          </> : <p className="muted">{t('loading')}</p>}
      </div>
      {err && <p className="bad-t">{err}</p>}
    </div>
  )
}
