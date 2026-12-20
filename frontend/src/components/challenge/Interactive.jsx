'use client'
// Interactive challenge runner. All tasks of the session arrive at start. Answers go to the server,
// which grades them. If the network drops, answers wait in localStorage and are sent when back online.
import './challenge.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { CircleCheck, CircleX, CloudOff, Hammer, Workflow, ListOrdered, Gauge, Wrench, MessageSquareText } from 'lucide-react'
import { api } from '@/lib/api'
import { useUI } from '@/components/ui'
import Delta from '@/components/Delta'
import { MyIntegrity } from '@/components/integrity/Timeline'
import Build from './Build'
import { Explain, Fix, Flow, Order, Predict, PredictReveal } from './Tasks'
import { words } from './strings'
import { useT } from '@/lib/i18n'
import QuestionStage from '@/components/quiz/QuestionStage'
import { usePrefs } from '@/components/quiz/prefs'
import { useGuard } from '@/components/quiz/useGuard'

const KIND_ICON = { build: Hammer, flow: Workflow, order: ListOrdered, predict: Gauge, fix: Wrench, explain: MessageSquareText }
const qKey = sid => 'pp_iq_' + sid
const readQ = sid => { try { return JSON.parse(localStorage.getItem(qKey(sid)) || '[]') } catch { return [] } }
const writeQ = (sid, q) => localStorage.setItem(qKey(sid), JSON.stringify(q))
const isNetErr = e => !navigator.onLine || e instanceof TypeError || /fetch|network|Failed/i.test(e?.message || '')

export const KINDS = ['build', 'flow', 'order', 'predict', 'fix', 'explain']

// Same rule as the server (interactive._pick), used only while offline when the score is not known yet.
function localPick(sess, doneIds, log) {
  if (doneIds.length >= sess.progress.max) return null
  const by = Object.fromEntries(sess.tasks.map(t => [t.task_id, t]))
  const att = s => log.filter(a => a.skill === s)
  const open = sess.order.map((s, i) => ({ s, i, n: att(s).length, left: sess.tasks.filter(t => t.skills.includes(s) && !doneIds.includes(t.task_id)) }))
    .filter(x => x.left.length && x.n < sess.rules.per_skill)
  if (!open.length) return null
  open.sort((a, b) => a.n - b.n || a.i - b.i)
  const { s, left } = open[0]
  const last = att(s).at(-1)
  const target = last ? by[last.task_id].difficulty : 2
  left.sort((a, b) => Math.abs(a.difficulty - target) - Math.abs(b.difficulty - target) || (a.kind === last?.kind) - (b.kind === last?.kind))
  return left[0].task_id
}

export default function Interactive({ sess, lang, learnerId, focus, onDone, emit, handle }) {
  const w = words(lang), t = useT()
  const prefs = usePrefs()
  const { openSkill } = useUI()
  const byId = useRef(Object.fromEntries(sess.tasks.map(t => [t.task_id, t]))).current
  const [cur, setCur] = useState(sess.first), [know, setKnow] = useState(sess.know), [prog, setProg] = useState(sess.progress)
  const [result, setResult] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [queue, setQueue] = useState(() => readQ(sess.session_id)), [offlineNote, setOfflineNote] = useState(false)
  const [done, setDone] = useState([]), [log, setLog] = useState([]), [nextId, setNextId] = useState(null), [end, setEnd] = useState(null)
  const shown = useRef(Date.now()), pasted = useRef(false), tabs = useRef(0), runs = useRef(0)
  const guard = useGuard(!end)
  useEffect(() => { guard.reset() }, [cur]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const h = () => { if (document.hidden) tabs.current++ }
    document.addEventListener('visibilitychange', h)
    return () => document.removeEventListener('visibilitychange', h)
  }, [])

  const apply = useCallback(r => { setKnow(r.know); setProg(r.progress) }, [])

  // send answers saved while offline, in order
  const flush = useCallback(async () => {
    let q = readQ(sess.session_id)
    while (q.length) {
      try { apply(await api.iSubmit(sess.session_id, q[0])) } catch (e) {
        if (isNetErr(e)) return false
        // server refused (duplicate after a retry); drop it so the queue does not stall
      }
      q = q.slice(1); writeQ(sess.session_id, q); setQueue(q)
    }
    return true
  }, [sess.session_id, apply])

  useEffect(() => {
    const on = () => flush()
    window.addEventListener('online', on)
    const id = setInterval(() => { if (readQ(sess.session_id).length && navigator.onLine) flush() }, 8000)
    if (readQ(sess.session_id).length) flush()
    return () => { window.removeEventListener('online', on); clearInterval(id) }
  }, [flush, sess.session_id])

  async function submit(answer, buildRuns) {
    const task = byId[cur]
    const g = guard.snapshot()
    const body = { task_id: cur, answer, ms: g.ms, paste: pasted.current, tab_switches: tabs.current, runs: buildRuns ?? runs.current,
      idle_ms: g.idle_ms, away_ms: g.away_ms, resume_ms: g.resume_ms, delivery: prefs.delivery }
    setBusy(true); setErr('')
    const doneNow = [...done, cur], logNow = [...log, { task_id: cur, kind: task.kind, skill: task.skills.find(s => sess.order.includes(s)) || task.skill_id }]
    setDone(doneNow); setLog(logNow)
    try {
      if (readQ(sess.session_id).length) { const ok = await flush(); if (!ok) throw new TypeError('offline') }
      const r = await api.iSubmit(sess.session_id, body)
      apply(r); setResult(r); setNextId(r.next); setOfflineNote(false)
    } catch (e) {
      if (isNetErr(e)) {
        const q = [...readQ(sess.session_id), { ...body, offline: true }]
        writeQ(sess.session_id, q); setQueue(q); setOfflineNote(true)
        setResult({ offline: true }); setNextId(localPick(sess, doneNow, logNow))
      } else { setErr(e.message); setDone(done); setLog(log) }
    } finally { setBusy(false) }
  }

  function next() {
    setResult(null); pasted.current = false; runs.current = 0; shown.current = Date.now()
    if (nextId) { setCur(nextId); window.scrollTo({ top: 0, behavior: 'smooth' }) } else finish()
  }

  async function finish() {
    setBusy(true); setErr('')
    try {
      const ok = await flush()
      if (!ok) { setErr(w.savedOffline); return }
      const out = await api.finish(sess.session_id)
      await api.progress(learnerId, { kind: focus ? 'reprove' : 'challenge', ref: sess.session_id, skill_id: focus?.[0] || null, minutes: focus ? 4 : 12 }).catch(() => {})
      setEnd(out); onDone?.(out)
    } catch (e) { setErr(isNetErr(e) ? w.savedOffline : e.message) } finally { setBusy(false) }
  }

  if (end) return <Results end={end} know={know} sess={sess} w={w} openSkill={openSkill} />

  const task = byId[cur]
  const Ic = KIND_ICON[task.kind]
  const common = { task, w, busy, lang, onSubmit: submit, onPaste: () => (pasted.current = true), onRun: () => { runs.current++; api.iRun(sess.session_id, cur).catch(() => {}) } }
  const pct = Math.round(100 * (done.length) / Math.max(prog.max, 1))
  return (
    <div className="ic">
      <div className="meter"><i style={{ width: pct + '%' }} /></div>
      <KnowStrip know={know} w={w} />
      {queue.length > 0 && <p className="ic-offline"><CloudOff size={16} /> {queue.length} {w.pending}. {navigator.onLine ? w.sending : w.savedOffline}</p>}
      <div className={'qg-guard' + (guard.away && !result ? ' qg-away' : '')}>
      {guard.away && !result && <div className="qg-awaymsg" role="status">{t('qg.away')}</div>}
      <section className={'card ic-card' + (result ? '' : ' hot')} aria-live="polite">
        <div className="spread">
          <span className="kicker"><Ic size={14} /> {w.kinds[task.kind]}</span>
          <span className="ic-meta"><span className="ic-diff" aria-label={`${w.difficulty} ${task.difficulty} ${w.of} 4`}>{[1, 2, 3, 4].map(i => <i key={i} className={i <= task.difficulty ? 'on' : ''} />)}</span> {done.length + (result ? 0 : 1)}/{prog.max}</span>
        </div>
        <h2 className="ic-title">{task.title}</h2>
        {result ? <p className="ic-prompt">{task.prompt}</p> : null}
        {!result && <QuestionStage key={cur} item={{ item_id: cur, kind: 'task', head: task.prompt }} lang={lang} delivery={prefs.delivery}
          hearing={prefs.hearing} handle={handle} emit={emit} onDelivered={guard.delivered}>
        {prefs.delivery === 'text' && <p className="ic-prompt">{task.prompt}</p>}
        <div key={cur}>
          {task.kind === 'build' && <Build {...common} />}
          {task.kind === 'flow' && <Flow {...common} />}
          {task.kind === 'order' && <Order {...common} />}
          {task.kind === 'predict' && <Predict {...common} />}
          {task.kind === 'fix' && <Fix {...common} />}
          {task.kind === 'explain' && <Explain {...common} />}
        </div></QuestionStage>}
        {result && <Result r={result} kind={task.kind} w={w} offlineNote={offlineNote} />}
      </section>
      </div>
      {result && <button className="btn block ic-next" disabled={busy} onClick={next}>{nextId ? w.next : w.finish}</button>}
      {err && <p className="bad-t">{err}</p>}
    </div>
  )
}

function KnowStrip({ know, w }) {
  return (
    <div className="ic-know" aria-label={w.know}>
      <span className="ic-know-h">{w.know}</span>
      <div className="ic-know-row">
        {know.map(k => (
          <div key={k.skill_id} className={'ic-k' + (k.level != null ? ' has' : '')}>
            <div className="spread"><b>{k.skill}</b><span className={'lvl l' + (k.level ?? 0)}>{k.level != null ? `${w.level} ${k.level}` : '?'}</span></div>
            <small>{k.level != null ? k.why : w.notYet}</small>
            <em>{k.settled ? w.settled : w.checking}</em>
          </div>))}
      </div>
    </div>
  )
}

function Result({ r, kind, w, offlineNote }) {
  if (r.offline) return <div className="ic-result"><p className="ic-offline"><CloudOff size={16} /> {w.savedOffline}</p>{offlineNote && <p className="note">{w.offlineNext}</p>}</div>
  const rev = r.reveal || {}
  return (
    <div className="ic-result">
      <div className={'banner ' + (r.verdict === 'pass' ? 'ok' : r.verdict === 'miss' ? 'bad' : 'mid')}>{r.headline} <span>{Math.round(r.score * 100)}%</span></div>
      <p className="kicker" style={{ marginTop: 12 }}>{w.whyScore}</p>
      <p>{r.why}</p>
      {rev.checks?.length > 0 && <ul className="ic-checks" aria-label={w.checks}>
        {rev.checks.map((c, i) => <li key={i} className={c.ok ? 'ok' : 'bad'}>{c.ok ? <CircleCheck size={16} /> : <CircleX size={16} />} {c.text}</li>)}</ul>}
      {kind === 'predict' && rev.answer != null && <PredictReveal rev={rev} w={w} />}
      {rev.quotes?.length > 0 && rev.quotes.map((q, i) => <p key={i} className="quote">{q}</p>)}
      {rev.steps?.length > 0 && <><p className="kicker" style={{ marginTop: 10 }}>{w.method}</p><ul className="ic-steps">{rev.steps.map((s, i) => <li key={i}>{s}</li>)}</ul></>}
      {rev.hint && <p className="note">{rev.hint}</p>}
      {rev.measured && Object.keys(rev.measured).length > 0 && !rev.measured.rows && <p className="note">{Object.entries(rev.measured).map(([k, v]) => `${k} ${typeof v === 'number' ? +v.toFixed(3) : v}`).join(', ')}</p>}
    </div>
  )
}

function Results({ end, know, sess, w, openSkill }) {
  const lv = Object.fromEntries(end.skills.map(s => [s.skill_id, s]))
  return (
    <div className="ic">
      <h1>{w.resultsTitle}</h1>
      {know.filter(k => k.level != null).map(k => (
        <div key={k.skill_id} className="card ic-final">
          <div className="spread"><b>{k.skill}</b><span className={'lvl l' + (lv[k.skill_id]?.level ?? k.level)}>{w.level} {lv[k.skill_id]?.level ?? k.level}</span></div>
          <p>{w.level} {lv[k.skill_id]?.level ?? k.level} {w.because} {k.why}</p>
          <button className="btn ghost sm" onClick={() => openSkill(k.skill_id)}>{w.seeEvidence}</button>
        </div>))}
      <Delta d={end.delta} />
      <div className="card"><MyIntegrity kind="challenge" sid={sess.session_id} /></div>
      {sess.project && <div className="card ic-project">
        <span className="kicker">{w.project}</span>
        <p>{w.projectD} {sess.project.brief}</p>
        <Link className="btn" href="/l/resume">{w.projectGo}</Link>
      </div>}
    </div>
  )
}
