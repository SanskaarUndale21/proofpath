'use client'
// Integrity timeline: every recorded event of an assessed session with its time into the session (mm:ss), what
// happened, how long, severity, then a plain summary and the explainable grade. One view for everyone:
//   <MyIntegrity kind sid />        the learner's own record on the debrief, with "ask for a review"
//   <AppIntegrity aid kind? simple? />  the recruiter's view in the Trust, Interview and Technical tabs, with per event review
//                                   (simple: one plain line, only medium and high events, the rest under "Show full record")
//   <PrintIntegrity aid | kind sid> the printable reports (no buttons, every event)
//   <IntegrityRules mode /> and <IntegrityGate mode>  the consent and rules screen before an assessed session
// Flags are for a person to review. The grade never changes a skill score.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { integ } from '@/lib/api_integrity'
import { Icon, useUI } from '@/components/ui'
import './integrity.css'

export const mmss = ms => {
  if (ms == null) return null
  const s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60)
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
const durTxt = (t, s) => (s == null ? '' : s >= 90 ? mmss(s * 1000) : t('ig.secs', { n: Math.round(s) }))
const BIG = ['medium', 'high']   // events a person should look at; Fine / Concern buttons sit only on these
const evLabel = (t, type) => (t.has('ig.ev.' + type) ? t('ig.ev.' + type) : type)

function detailText(t, d = {}) {
  const out = []
  if (d.similarity != null) out.push(t('ig.d.similarity', { p: Math.round(d.similarity * 100) }))
  if (d.confidence != null) out.push(t('ig.d.confidence', { p: Math.round(d.confidence * 100) }))
  if (d.wpm != null) out.push(t('ig.d.wpm', { w: d.words, n: d.wpm }))
  else if (d.cps != null) out.push(t('ig.d.cps', { n: d.cps }))
  if (d.chars != null && d.cps == null) out.push(t('ig.d.chars', { n: d.chars }))
  if (d.faces) out.push(t('ig.d.faces', { n: d.faces }))
  if (d.brand) out.push(t('ig.d.brand', { b: d.brand }))
  if (d.where && t.has('ig.d.where.' + d.where)) out.push(t('ig.d.where.' + d.where))
  if (d.tag) out.push(t('ig.d.tag', { t: d.host || d.tag }))
  if (d.mode && t.has('ig.kind.' + d.mode)) out.push(t('ig.kind.' + d.mode))
  if (d.late) out.push(t('ig.d.late'))
  return out.join(' · ')
}

export function summaryLines(t, g) {
  return (g?.summary || []).filter(s => s.flagged > 0 || ['offline', 'paste', 'tab_away', 'window_blur', 'look_away'].includes(s.type)).map(s =>
    t.has('ig.sum.' + s.type) ? t('ig.sum.' + s.type, { n: s.count, s: s.seconds }) : t('ig.sum.other', { label: evLabel(t, s.type), n: s.count }))
}

function Review({ e, onReview }) {
  const t = useT(), { toast } = useUI()
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false), [open, setOpen] = useState(false)
  async function go(status) {
    setBusy(true)
    try { await onReview(e, status, note.trim()); toast(t('ig.rv.saved')); setOpen(false); setNote('') } catch (x) { toast(x.message) }
    setBusy(false)
  }
  return (
    <div className="ig-rv no-print">
      {open && <input value={note} onChange={x => setNote(x.target.value)} maxLength={500} placeholder={t('ig.rv.notePh')} aria-label={t('ig.rv.noteAria')} />}
      <button className="btn ghost sm" disabled={busy} onClick={() => (open ? go('fine') : setOpen(true))}><Icon n="tick" size={13} />{t('ig.rv.markFine')}</button>
      <button className="btn ghost sm" disabled={busy || (open && note.trim().length < 5)} onClick={() => (open ? go('concern') : setOpen(true))}>
        <Icon n="alert" size={13} />{t('ig.rv.markConcern')}</button>
    </div>
  )
}

export function IntegrityTimeline({ s, viewer = 'learner', onReview, blind, allOpen = false, simple = false }) {
  const t = useT()
  const [all, setAll] = useState(allOpen || viewer === 'print')
  if (!s) return null
  const g = s.grade || {}
  const byDefault = e => (simple ? BIG.includes(e.severity) : e.severity !== 'info')
  const shown = s.events.filter(e => all || byDefault(e))
  const lines = summaryLines(t, g)
  return (
    <section className={'ig ig-' + viewer}>
      <div className="ig-head">
        <div>
          <b>{t.has('ig.kind.' + s.kind) ? t('ig.kind.' + s.kind) : s.kind}</b>
          <span className="ig-meta">{t('ig.mode.' + (s.mode || 'light'))}{s.started_at ? ` · ${t('ig.started', { d: t.dateTime(s.started_at) })}` : ''}{s.length_s ? ` · ${t('ig.len', { m: mmss(s.length_s * 1000) })}` : ''}</span>
        </div>
        <span className={'ig-risk ' + g.risk}><Icon n={g.risk === 'clear' ? 'tick' : 'alert'} size={13} />{t('ig.grade', { r: t('ig.risk.' + g.risk), p: g.points ?? 0 })}</span>
      </div>
      <p className="ig-sum">{lines.length ? lines.join('. ') + '.' : t('ig.nothing')}</p>
      {shown.length > 0 && <ol className="ig-list">
        {shown.map(e => (
          <li key={e.id} className={'ig-ev ' + e.severity}>
            <span className="ig-t">{mmss(e.t_ms) ?? t('ig.after')}</span>
            <div className="ig-body">
              <div className="ig-line">
                <b>{evLabel(t, e.type)}</b>
                {e.duration_s != null && e.duration_s > 0 && <span className="ig-dur">{durTxt(t, e.duration_s)}</span>}
                <span className={'ig-sev ' + e.severity}>{t('ig.sev.' + e.severity)}</span>
                {e.source === 'server' && <span className="ig-src">{t('ig.server')}</span>}
              </div>
              {detailText(t, e.details) && <div className="ig-d">{detailText(t, e.details)}</div>}
              {t.has('ig.why.' + e.type) && <div className="ig-d">{t('ig.why.' + e.type)}</div>}
              {e.review && <div className={'ig-rvd ' + e.review.status}>{t('ig.rv.by', { s: t('ig.rv.' + e.review.status), by: e.review.by || '', at: t.dateTime(e.review.at) })}{e.review.note ? `: ${e.review.note}` : ''}</div>}
              {viewer === 'recruiter' && onReview && BIG.includes(e.severity) && <Review e={e} onReview={onReview} />}
            </div>
          </li>))}
      </ol>}
      {viewer !== 'print' && s.events.some(e => !byDefault(e)) &&
        <button className="linkbtn ig-toggle no-print" onClick={() => setAll(!all)}>{all ? t('ig.hide') : t('ig.show', { n: s.events.length })}</button>}
      {(s.appeals || []).map((a, i) => <p key={i} className="ig-appeal"><Icon n="send" size={13} />{t(viewer === 'learner' ? 'ig.ap.open' : 'ig.ap.learner', { d: t.date(a.at), note: a.note })}</p>)}
      {blind && <p className="ig-small">{t('ig.blind')}</p>}
    </section>
  )
}

export function Explain({ recruiter, open = false }) {
  const t = useT()
  return (
    <details className="ig-explain" open={open}>
      <summary>{t('ig.formulaH')}</summary>
      <p>{t('ig.formula')}</p><p>{t('ig.grace')}</p><p><b>{t('ig.separate')}</b></p><p>{t('ig.innocent')}</p><p>{t('ig.limits')}</p>
      {recruiter && <p>{t('ig.rv.audited')}</p>}
    </details>
  )
}

function Appeal({ kind, sid, onDone }) {
  const t = useT(), { toast } = useUI()
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  async function send() {
    setBusy(true)
    try { await integ.appeal(kind, sid, note.trim()); toast(t('ig.ap.sent')); setNote(''); onDone() } catch (e) { toast(e.message) }
    setBusy(false)
  }
  return (
    <div className="ig-ap no-print">
      <b>{t('ig.ap.title')}</b>
      <p className="ig-small">{t('ig.ap.body')}</p>
      <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={1000} placeholder={t('ig.ap.ph')} aria-label={t('ig.ap.ph')} />
      <div className="ig-row">
        <button className="btn sm" disabled={busy || note.trim().length < 5} onClick={send}><Icon n="send" size={14} />{t('ig.ap.send')}</button>
        <Link href="/grievance" className="ig-small">{t('ig.ap.grievance')}</Link>
      </div>
    </div>
  )
}

// Learner: their own record for one session (debrief pages and the learner PDF report)
export function MyIntegrity({ kind, sid, print = false, title = true }) {
  const t = useT()
  const [s, setS] = useState(null), [err, setErr] = useState(false), [n, setN] = useState(0)
  useEffect(() => {
    if (!sid) return
    let stop = false, tries = 0
    // the last batch may still be on its way right after the session ends: retry a few times
    const load = () => integ.session(kind, sid).then(x => !stop && setS(x)).catch(() => { if (!stop && ++tries < 4) setTimeout(load, 2500); else if (!stop) setErr(true) })
    load()
    return () => { stop = true }
  }, [kind, sid, n])
  if (!sid) return null
  return (
    <div className="ig-wrap">
      {title && <><h3>{t('ig.myTitle')}</h3><p className="ig-small">{t('ig.mySub')}</p></>}
      {!s ? <p className="ig-small">{err ? t('ig.noEvents') : t('ig.loading')}</p> : <>
        <IntegrityTimeline s={s} viewer={print ? 'print' : 'learner'} />
        <Explain open={print} />
        {!print && <Appeal kind={kind} sid={sid} onDone={() => setN(n + 1)} />}
      </>}
    </div>
  )
}

// Recruiter: every session of one application (optionally one kind), with per event review
export function AppIntegrity({ aid, kind = null, print = false, simple = false }) {
  const t = useT()
  const [d, setD] = useState(null), [err, setErr] = useState(''), [n, setN] = useState(0), [more, setMore] = useState(false), [full, setFull] = useState(false)
  useEffect(() => { if (aid) integ.forApp(aid).then(setD).catch(e => setErr(e.message)) }, [aid, n])
  if (err) return <p className="ig-small">{err}</p>
  if (!d) return <p className="ig-small">{t('ig.loading')}</p>
  const list = d.sessions.filter(s => !kind || s.kind === kind)
  const onReview = async (e, status, note) => {
    const s = list.find(x => x.events.includes(e))
    await integ.review(aid, { kind: s.kind, session_id: s.session_id, event: e.id, status, note })
    setN(n + 1)
  }
  if (simple && !print && !full) {
    // one plain line, then only the sessions with something a person should look at
    const evs = list.flatMap(s => s.events)
    const big = evs.filter(e => BIG.includes(e.severity) && e.review?.status !== 'fine').length, low = evs.filter(e => e.severity === 'low').length
    const worth = list.filter(s => s.events.some(e => BIG.includes(e.severity)))
    return (
      <div className="ig-wrap">
        <p className={'ig-plain ' + (big ? 'look' : 'clear')}><Icon n={big ? 'alert' : 'tick'} size={15} />
          {big ? t('rs.ig.look', { n: big }) : low ? t('rs.ig.small', { n: low }) : list.length ? t('rs.ig.none') : t('ig.noEvents')}</p>
        {worth.map(s => <IntegrityTimeline key={s.kind + s.session_id} s={s} viewer="recruiter" onReview={onReview} blind={d.blind} simple />)}
        {list.length > 0 && <button className="linkbtn no-print" onClick={() => setFull(true)}>{t('rs.ig.full', { n: list.length })}</button>}
      </div>
    )
  }
  return (
    <div className="ig-wrap">
      {simple && full && <button className="linkbtn no-print" onClick={() => setFull(false)}>{t('rs.ig.short')}</button>}
      {list.length === 0 ? <p className="ig-small">{t('ig.noEvents')}</p>
        : list.slice(0, more || print ? list.length : 3).map(s => <IntegrityTimeline key={s.kind + s.session_id} s={s} viewer={print ? 'print' : 'recruiter'} onReview={print ? null : onReview} blind={d.blind} />)}
      {!print && list.length > 3 && <button className="linkbtn no-print" onClick={() => setMore(!more)}>{more ? t('ig.fewer') : t('ig.sessions', { n: list.length })}</button>}
      <Explain recruiter open={print} />
    </div>
  )
}

export function PrintIntegrity(props) {
  return props.aid ? <AppIntegrity {...props} print /> : <MyIntegrity {...props} print />
}

// Consent and rules before an assessed session
export function IntegrityRules({ mode = 'light', mic = false }) {
  const t = useT()
  const items = ['tab', 'paste', ...(mode === 'full' ? ['fs', 'cam'] : []), ...(mic ? ['mic'] : []), 'ext', 'net']
  return (
    <div className="ig-rules">
      <b>{t('ig.rules.title')}</b>
      <ul>{items.map(k => <li key={k}><Icon n="tick" size={13} />{t('ig.rules.' + k)}</li>)}</ul>
      {mode === 'light' && <p className="ig-small">{t('ig.rules.light')}</p>}
      <p className="ig-small">{t('ig.rules.never')}</p>
    </div>
  )
}

export function IntegrityGate({ mode = 'light', children, back = '/l' }) {
  const t = useT()
  const [ok, setOk] = useState(false)
  if (ok) return children
  return (
    <div className="ig-gate">
      <h2>{t('ig.rules.title')}</h2>
      <p className="ig-small">{t('ig.rules.sub')}</p>
      <IntegrityRules mode={mode} />
      <div className="ig-row">
        <button className="btn" onClick={() => setOk(true)}><Icon n="tick" size={16} />{t('ig.rules.ok')}</button>
        <Link className="btn ghost" href={back}>{t('ig.rules.back')}</Link>
      </div>
    </div>
  )
}
