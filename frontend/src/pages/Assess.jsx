// Adaptive items, then open tasks (text or voice). Owner: P4.
// Resumable (session saved), offline-safe (answer kept and re-sent), integrity counters (paste, tab switches).
import { useEffect, useRef, useState, useContext, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, store } from '../api'
import { LangCtx, SPEECH_LANG, useT } from '../i18n'
import { Icon, Empty, ErrorBox, PageSkeleton, useOnline, LevelPill } from '../ui'

const CODE_LIKE = /[=(){}\[\]]|^\s*(def|for|if|print|SELECT|let|const)\b/

function Code({ text }) {
  return <pre className="code" tabIndex={0}>{String(text).split('\n').map((l, i) => <span className="ln" key={i}>{l || ' '}</span>)}</pre>
}

export default function Assess() {
  const t = useT(), nav = useNavigate(), { lang } = useContext(LangCtx), online = useOnline()
  const [sess, setSess] = useState(() => store.get('session'))
  const [phase, setPhase] = useState(() => (sess && !sess.item ? 'tasks' : 'items'))
  const [ans, setAns] = useState('')
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null)
  const [pending, setPending] = useState(null) // answer waiting for network
  const [tasks, setTasks] = useState(null), [ti, setTi] = useState(() => store.get('task_i') || 0)
  const [scored, setScored] = useState(null), [doneCount, setDoneCount] = useState(0)
  const [voice, setVoice] = useState(false)
  const [flags, setFlags] = useState({ paste: 0, tabs: 0 })
  const shown = useRef(Date.now()), pasted = useRef(false), tabs = useRef(0)

  const item = sess?.item, progress = sess?.progress
  const resetMeta = () => { shown.current = Date.now(); pasted.current = false; tabs.current = 0; setFlags({ paste: 0, tabs: 0 }); setAns(''); setVoice(false) }
  const meta = () => ({ ms: Date.now() - shown.current, paste: pasted.current })
  const onPaste = () => { pasted.current = true; setFlags(f => ({ ...f, paste: f.paste + 1 })) }

  useEffect(() => {
    const h = () => { if (document.hidden) { tabs.current++; setFlags(f => ({ ...f, tabs: tabs.current })) } }
    document.addEventListener('visibilitychange', h)
    return () => document.removeEventListener('visibilitychange', h)
  }, [])

  const loadTasks = useCallback(() => {
    if (!sess) return
    setErr(null)
    api.tasks(sess.session_id).then(setTasks).catch(setErr)
  }, [sess?.session_id]) // eslint-disable-line
  useEffect(() => { if (phase === 'tasks' && !tasks) loadTasks() }, [phase, tasks, loadTasks])

  // ---- send an item answer (queued if offline) ----
  const send = useCallback(async payload => {
    setBusy(true); setErr(null)
    try {
      const r = await api.answer(sess.session_id, payload)
      setPending(null)
      const next = { ...sess, item: r.item, progress: r.progress }
      setSess(next); store.set('session', next)
      resetMeta()
      if (!r.item) setPhase('tasks')
    } catch (e) {
      if (e.offline) setPending(payload); else setErr(e)
    } finally { setBusy(false) }
  }, [sess]) // eslint-disable-line
  useEffect(() => { if (pending && online && !busy) send(pending) }, [online, pending]) // eslint-disable-line

  const submitItem = value => item && !busy && send({ item_id: item.item_id, answer: String(value), ...meta(), tab_switches: tabs.current })

  // keyboard: 1-9 / a-d pick an option
  useEffect(() => {
    if (phase !== 'items' || item?.kind !== 'mcq') return
    const h = e => {
      if (e.target.closest('input,textarea') || e.metaKey || e.ctrlKey) return
      const i = /^[1-9]$/.test(e.key) ? +e.key - 1 : 'abcd'.indexOf(e.key.toLowerCase())
      if (i >= 0 && item.options[i] != null) submitItem(item.options[i])
    }
    addEventListener('keydown', h); return () => removeEventListener('keydown', h)
  }, [phase, item, busy]) // eslint-disable-line

  async function submitTask() {
    const task = tasks[ti]
    setBusy(true); setErr(null)
    try {
      const s = await api.task(sess.session_id, { task_id: task.task_id, text: ans.trim(), lang, mode: voice ? 'voice' : 'text', ...meta() })
      store.set('task_' + task.task_id, s)
      setScored(s); setDoneCount(c => c + 1)
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }
  const nextTask = () => {
    setScored(null)
    if (ti + 1 < tasks.length) { store.set('task_i', ti + 1); setTi(ti + 1); resetMeta() } else finish()
  }
  async function finish() {
    setBusy(true); setErr(null)
    try { store.set('profile', await api.finish(sess.session_id)); store.del('session'); store.del('task_i'); nav('/results') }
    catch (e) { setErr(e); setBusy(false) }
  }

  if (!sess) return <Empty icon="target" title={t('noSession')} text={t('noSessionD')}><Link className="btn" to="/onboard">{t('start')}</Link></Empty>

  const banner = (!online || pending) && (
    <div className="net-banner" role="status"><Icon n="wifi" size={20} /><span>{pending ? t('savedOffline') : t('offline')}</span></div>
  )

  // ---------------- Part A ----------------
  if (phase === 'items' && item) {
    const n = progress.answered + 1, max = progress.max
    return (
      <div className="narrow page-in">
        <div className="assess-top">
          <div className="row between small"><b>{t('partA')}</b><span className="muted">{t('question')} {n} {t('of')} ~{max}</span></div>
          <div className="progress" style={{ marginTop: 8 }} role="progressbar" aria-valuemin="0" aria-valuemax={max} aria-valuenow={progress.answered}><i style={{ width: `${(100 * progress.answered) / max}%` }} /></div>
          <div className="tiny muted" style={{ marginTop: 6 }}><Icon n="target" size={12} style={{ display: 'inline', verticalAlign: '-2px' }} /> {t('adapting')}</div>
        </div>
        <div className="card q-card" key={item.item_id}>
          <p className="q-head">{item.head}</p>
          {item.code && <Code text={item.code} />}
          {item.kind === 'mcq' ? (
            <div className="opts" role="group" aria-label={t('answer')}>
              {item.options.map((o, i) => (
                <button key={o + i} className="opt" disabled={busy} onClick={() => submitItem(o)}>
                  <kbd aria-hidden="true">{'ABCD'[i] || i + 1}</kbd><span>{o}</span></button>))}
            </div>
          ) : (
            <form onSubmit={e => { e.preventDefault(); ans.trim() && submitItem(ans.trim()) }}>
              <label className="sr" htmlFor="num">{t('answer')}</label>
              <input id="num" className="num-in" type="text" inputMode="decimal" autoComplete="off" autoFocus value={ans}
                onChange={e => setAns(e.target.value)} onPaste={onPaste} placeholder={t('answerNum')} />
              <button className="btn block" style={{ marginTop: 14 }} disabled={!ans.trim() || busy}>{busy ? <><span className="spin" />{t('checking')}</> : <>{t('next')}<Icon n="arrow" /></>}</button>
            </form>
          )}
          {err && <div className="err-box" style={{ marginTop: 12 }} role="alert"><Icon n="alert" /><span>{t('errorD')}</span></div>}
          <div className="flags">
            {flags.paste > 0 && <span className="badge tan"><Icon n="flag" />{flags.paste} {t('pasteN')}</span>}
            {flags.tabs > 0 && <span className="badge tan"><Icon n="eye" />{flags.tabs} {t('tabsN')}</span>}
          </div>
        </div>
        <p className="tiny muted" style={{ marginTop: 12, textAlign: 'center' }}>{t('integrityNote')}</p>
        {banner}
      </div>
    )
  }

  // ---------------- Part B ----------------
  if (err && !tasks) return <ErrorBox error={err} onRetry={loadTasks} />
  if (!tasks) return <PageSkeleton />
  const task = tasks[ti]
  if (!task) { return <Empty icon="check" title={t('finishUp')}><button className="btn" onClick={finish} disabled={busy}>{t('finishUp')}</button></Empty> }

  if (scored) {
    const crit = Object.entries(scored.criteria || {})
    return (
      <div className="narrow page-in">
        <div className="card score-card stack">
          <span className="eyebrow">{t('taskScoreHead')}</span>
          <div className="row"><LevelPill level={scored.score} /><div><b>{t('scoreOf')} {scored.score} / 4</b><div className="small muted">{t('lvl' + Math.max(0, Math.min(4, scored.score)))}</div></div></div>
          {scored.reason && <p>{scored.reason}</p>}
          {crit.length > 0 && <div>{crit.map(([k, v]) => <div key={k} className={'crit ' + (v ? 'y' : 'n')}><Icon n={v ? 'check' : 'x'} /><span>{k.replaceAll('_', ' ')}</span></div>)}</div>}
          {scored.quotes?.length > 0 && <div><div className="label">{t('quotesHead')}</div>{scored.quotes.map(q => <div className="quote" key={q}>“{q}”</div>)}</div>}
          {scored.needs_review && <span className="badge tan">review</span>}
        </div>
        <div className="stack" style={{ marginTop: 14 }}>
          <button className="btn block" onClick={nextTask} disabled={busy}>{ti + 1 < tasks.length ? <>{t('continue')}<Icon n="arrow" /></> : t('finishUp')}</button>
          {ti + 1 < tasks.length && <button className="btn block ghost" onClick={finish} disabled={busy}>{t('finishUp')}</button>}
          {err && <ErrorBox error={err} />}
        </div>
      </div>
    )
  }

  const wc = ans.trim() ? ans.trim().split(/\s+/).length : 0
  return (
    <div className="narrow page-in">
      <div className="assess-top">
        <div className="row between small"><b>{t('partB')}</b><span className="muted">{ti + 1} {t('of')} {tasks.length}</span></div>
        <div className="steps" style={{ marginTop: 8 }}>{tasks.map((_, i) => <i key={i} className={i < ti ? 'done' : i === ti ? 'now' : ''} />)}</div>
      </div>
      <div className="card q-card stack" key={task.task_id}>
        <span className="badge tan task-kind">{task.kind.replaceAll('_', ' ')}</span>
        <p className="q-head" style={{ marginBottom: 4 }}>{task.prompt}</p>
        {task.code && (CODE_LIKE.test(task.code) ? <Code text={task.code} /> : <div className="quote">{task.code}</div>)}
        {ti === 0 && <p className="small muted">{t('taskIntro')}</p>}
        <label className="sr" htmlFor="ta">{t('answer')}</label>
        <textarea id="ta" value={ans} onChange={e => setAns(e.target.value)} onPaste={onPaste} placeholder={t('answer')} lang={lang} spellCheck={lang === 'en'} />
        <div className="row between wrap">
          <Mic lang={lang} onText={x => { setVoice(true); setAns(a => (a ? a + ' ' : '') + x) }} />
          <span className="small muted">{wc} {t('words')}{voice && <> · <Icon n="mic" size={12} style={{ display: 'inline', verticalAlign: '-1px' }} /> {t('voiceOn')}</>}</span>
        </div>
        {err && <ErrorBox error={err} onRetry={submitTask} />}
        <button className="btn block" disabled={!ans.trim() || busy} onClick={submitTask}>{busy ? <><span className="spin" />{t('checking')}</> : <>{t('submit')}<Icon n="arrow" /></>}</button>
        <div className="flags" style={{ marginTop: 0 }}>
          {flags.paste > 0 && <span className="badge tan"><Icon n="flag" />{flags.paste} {t('pasteN')}</span>}
          {flags.tabs > 0 && <span className="badge tan"><Icon n="eye" />{flags.tabs} {t('tabsN')}</span>}
        </div>
      </div>
      {doneCount > 0 && <button className="btn block ghost" style={{ marginTop: 12 }} onClick={finish} disabled={busy}>{t('finishUp')}</button>}
      {banner}
    </div>
  )
}

function Mic({ lang, onText }) {
  const t = useT()
  const [on, setOn] = useState(false), [msg, setMsg] = useState(''), rec = useRef(null)
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  useEffect(() => () => rec.current?.abort?.(), [])
  if (!SR) return <span className="small muted">{t('micNone')}</span>
  function toggle() {
    if (on) { rec.current?.stop(); return }
    setMsg('')
    const r = new SR(); r.lang = SPEECH_LANG[lang]; r.interimResults = false; r.continuous = true
    r.onresult = e => { const s = Array.from(e.results).slice(e.resultIndex).filter(x => x.isFinal).map(x => x[0].transcript).join(' ').trim(); if (s) onText(s) }
    r.onerror = e => { setMsg(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? t('micDenied') : t('micNone')); setOn(false) }
    r.onend = () => setOn(false)
    rec.current = r
    try { r.start(); setOn(true) } catch { setOn(false) }
  }
  return (
    <span className="row wrap">
      <button type="button" className={'btn ghost mic' + (on ? ' rec' : '')} onClick={toggle} aria-pressed={on}>
        {on ? <><span className="wave"><i /><i /><i /><i /></span>{t('stop')}</> : <><Icon n="mic" />{t('speak')}</>}
      </button>
      {on && <span className="small muted" role="status">{t('listening')}</span>}
      {msg && <span className="small" style={{ color: 'var(--bad)' }} role="alert">{msg}</span>}
    </span>
  )
}
