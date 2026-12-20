'use client'
// Verify my resume: one adaptive check over the claim set. ?all=1 every open claim (job must-haves first with ?job= or
// ?app=), ?skill=S05 "Prove it now" for one claim. Each claim starts at the level claimed and stops once it is clear.
// Ends on /l/resume/verified?sid= with what the check decided.
import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { rv } from '@/lib/api_resume'
import { useAuth } from '@/lib/auth'
import { useLang, useT } from '@/lib/i18n'
import ItemView from '@/components/ItemView'
import { useListener } from '@/components/voice'
import QuestionStage, { DeliverySettings } from '@/components/quiz/QuestionStage'
import { usePrefs } from '@/components/quiz/prefs'
import { useGuard } from '@/components/quiz/useGuard'
import { ProbeCard } from '@/components/quiz/Probe'
import { Icon, Skel } from '@/components/ui'
import { IntegrityGate } from '@/components/integrity/Timeline'
import { useIntegrity } from '@/components/integrity/useIntegrity'
import '@/components/challenge/challenge.css'
import '@/components/resume/resume.css'

export default function Page() {
  return <Suspense fallback={<Skel h={120} />}><IntegrityGate mode="light" back="/l/resume/verified"><Check /></IntegrityGate></Suspense>
}


function Check() {
  const t = useT(), { lang } = useLang(), q = useSearchParams(), router = useRouter(), { user } = useAuth()
  const skill = q.get('skill'), job = q.get('job'), app = q.get('app')
  const [sess, setSess] = useState(null), [item, setItem] = useState(null), [prog, setProg] = useState(null), [tasks, setTasks] = useState(null), [ti, setTi] = useState(0)
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [last, setLast] = useState(null), [ending, setEnding] = useState(false)
  const shown = useRef(0), pasted = useRef(false), tabs = useRef(0), started = useRef(false)
  const mic = useListener(lang)
  const lv = n => t('rv.lv.' + n)
  const ig = useIntegrity({ kind: 'challenge', sessionId: sess?.session_id || null, mode: 'light', active: !ending })
  const prefs = usePrefs(), guard = useGuard(!!sess && !ending)
  const [probe, setProbe] = useState(null)   // explain-why follow up before the next question
  const spoken = prefs.delivery !== 'text'
  useEffect(() => { if (sess && prefs.ready && prefs.delivery === 'text') ig.emit('text_mode', { d: { reason: 'chosen' } }) }, [sess?.session_id, prefs.ready]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { guard.reset() }, [item?.item_id, item?.variant, ti, tasks]) // eslint-disable-line react-hooks/exhaustive-deps
  const timing = () => ({ ...guard.snapshot(), delivery: prefs.delivery, hearing: prefs.hearing, extra_time: prefs.extra })

  useEffect(() => {
    const h = () => { if (document.hidden) tabs.current++ }
    document.addEventListener('visibilitychange', h)
    return () => document.removeEventListener('visibilitychange', h)
  }, [])
  useEffect(() => { if (user && !started.current) { started.current = true; begin() } }, [user]) // eslint-disable-line react-hooks/exhaustive-deps

  async function begin() {
    setBusy(true); setErr('')
    try {
      const s = await rv.start({ lang, ...(skill ? { skills: skill.split(',') } : {}), ...(job ? { job_id: job } : {}), ...(app ? { app_id: app } : {}) })
      setSess(s); setItem(s.item); setProg(s.progress); shown.current = Date.now()
      if (!s.item) await afterItems(s.session_id)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function afterItems(sid) {
    const ts = await api.tasks(sid)
    if (ts.length) setTasks(ts)
    else await end(sid)
  }
  async function end(sid) {
    setEnding(true)
    await api.finish(sid)
    await api.progress(user.learner_id, { kind: 'reprove', ref: sid, skill_id: skill || null, minutes: 3 }).catch(() => {})
    router.replace(`/l/resume/verified?sid=${sid}` + (job ? `&job=${job}` : '') + (app ? `&app=${app}` : ''))
  }
  async function onAnswer(v) {
    setBusy(true)
    try {
      const r = await api.answer(sess.session_id, { item_id: item.item_id, answer: v, ...timing(), paste: pasted.current, tab_switches: tabs.current })
      setLast(r.correct); setProg(r.progress); pasted.current = false
      setTimeout(() => setLast(null), 1100)
      if (r.probe) { setItem(null); setProbe({ ...r.probe, next: r }); return }
      setItem(r.item); shown.current = Date.now()
      if (!r.item) await afterItems(sess.session_id)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function afterProbe() {
    const r = probe.next
    setProbe(null); setBusy(true)
    try { setItem(r.item); shown.current = Date.now(); if (!r.item) await afterItems(sess.session_id) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function submitTask() {
    setBusy(true)
    try {
      await api.task(sess.session_id, { task_id: tasks[ti].task_id, text: mic.text, lang, mode: mic.firstAt ? 'voice' : 'text', ...timing(), paste: pasted.current })
      mic.stop(); mic.reset(); pasted.current = false; shown.current = Date.now()
      if (ti + 1 < tasks.length) setTi(ti + 1)
      else await end(sess.session_id)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const close = <div className="closebar"><Link href="/l/resume/verified" aria-label={t('close')}><Icon n="x" /></Link><span className="kicker">{t('rv.c.kicker')}</span></div>
  if (err && !sess) return <>{close}<div className="banner bad"><Icon n="alert" /> {err}</div>
    <Link className="btn ghost" style={{ marginTop: 12 }} href="/l/resume/verified">{t('back')}</Link></>
  if (!sess || ending) return <>{close}<p className="muted">{ending ? t('rv.c.finishing') : t('rv.c.starting')}</p><Skel h={30} w="60%" /><Skel h={120} style={{ marginTop: 14 }} /></>

  const plan = sess.plan || []
  const cur = item?.skill_id
  const idx = plan.findIndex(x => x.skill_id === cur)
  const pct = prog ? Math.round(100 * prog.answered / Math.max(prog.max, 1)) : 0
  return (
    <>
      {close}
      {ig.alert && <div className="note" role="status" style={{ margin: '0 0 8px' }}>{t.p(ig.alert)}</div>}
      <ol className="rv-steps">
        {plan.map((x, i) => {
          const st = item ? (i < idx ? 'done' : i === idx ? 'now' : '') : 'done'
          return <li key={x.skill_id} className={st}><span className="rv-dot" />
            {x.claimed_level ? t('rv.c.prove', { s: x.skill, lv: lv(x.claimed_level) }) : t('rv.c.proveJob', { s: x.skill, lv: lv(x.target) })}
            {x.why === 'must' && <span className="rv-must">{t('rv.v.must')}</span>}
            {st === 'now' && <span className="tag ac">{t('rv.c.now')}</span>}{st === 'done' && <span className="tag ok">{t('rv.c.done')}</span>}</li>
        })}
      </ol>
      <div className="meter"><i style={{ width: (item ? pct : 100) + '%' }} /></div>
      <div className="spread" style={{ margin: '8px 0', minHeight: 24 }}>
        <span className="muted">{prog ? t('rv.v.items', { n: prog.answered }) : ''}</span>
        {last !== null && <span className={last ? 'ok-t' : 'bad-t'}>{last ? t('rv.c.right') : t('rv.c.wrong')}</span>}
      </div>
      <details className="qg-details"><summary className="note">{t('qg.setH')}</summary><DeliverySettings prefs={prefs} emit={ig.emit} /></details>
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
            <div className="kicker">{t('rv.c.task')}</div>
            {!spoken && <h2>{tasks[ti].prompt}</h2>}
            {!spoken && tasks[ti].code && <pre>{tasks[ti].code}</pre>}
            <textarea value={mic.text} onChange={e => mic.setText(e.target.value)} onPaste={() => (pasted.current = true)} placeholder={t('answer')} />
            {mic.supported && <button className="btn ghost block" onClick={mic.on ? mic.stop : mic.start}><Icon n="mic" size={18} /> {mic.on ? t('stop') : t('speak')}</button>}
            <button className="btn block" style={{ marginTop: 10 }} disabled={!mic.text.trim() || busy} onClick={submitTask}>{busy ? t('loading') : t('submit')}</button>
          </QuestionStage> : <Skel h={120} />}
      </div>
      </div>
      {err && <p className="bad-t">{err}</p>}
    </>
  )
}
