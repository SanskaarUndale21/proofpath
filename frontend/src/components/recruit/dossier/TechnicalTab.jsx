'use client'
// Technical round tab on the applicant page: invite (kind and task from the job's skills or picked), then for each
// round the explainable rubric, tests, the candidate's code or working, the follow-up answers, the run timeline and
// the integrity timeline with snapshots. Camera frames stay hidden until identity is revealed (blind review).
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon, useUI } from '@/components/ui'
import { useLoad } from '@/components/recruit/kit'
import { tech } from '@/lib/api_tech'
import TechResult from '@/components/technical/TechResult'
import { Redacted } from './parts'
import { AppIntegrity } from '@/components/integrity/Timeline'
import '@/components/technical/technical.css'

const mmss = s => `${Math.floor((s || 0) / 60)}:${String((s || 0) % 60).padStart(2, '0')}`
const FLAG_KEYS = ['tab_hidden', 'blur', 'fs_exits', 'paste_blocked', 'copy_blocked', 'bulk_insert', 'robotic_typing', 'devtools', 'split_screen', 'multi_face',
  'screen_not_monitor', 'screen_stopped', 'camera_lost']

function Invite({ d, appId, onSent }) {
  const t = useT(), { toast } = useUI()
  const [kind, setKind] = useState(''), [task, setTask] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const tasks = (d.catalog || []).filter(x => !kind || x.kind === kind)
  async function send() {
    setBusy(true)
    try { await tech.invite(appId, { kind: kind || undefined, task_id: task || undefined, note }); toast(t('tx.rt.sent')); onSent() }
    catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  return (
    <section className="tx-card tx-invite">
      <h3><Icon n="code" size={17} /> {t('tx.rt.inviteH')}</h3>
      <p className="tx-small">{t('tx.rt.inviteSub')}</p>
      <div className="tx-benchrow">
        <label className="tx-sel"><span>{t('tx.rt.kind')}</span>
          <select value={kind} onChange={e => { setKind(e.target.value); setTask('') }}>
            {['', 'code', 'logic', 'circuit'].map(k => <option key={k} value={k}>{t('tx.kind.' + (k || 'auto'))}</option>)}
          </select></label>
        <label className="tx-sel"><span>{t('tx.rt.task')}</span>
          <select value={task} onChange={e => setTask(e.target.value)}>
            <option value="">{t('tx.rt.anyTask')}</option>
            {tasks.map(x => <option key={x.id} value={x.id}>{x.title} ({t('tx.kind.' + x.kind)}, {x.minutes} min)</option>)}
          </select></label>
      </div>
      <textarea value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder={t('tx.rt.notePh')} aria-label={t('tx.rt.notePh')} />
      <div><button className="btn sm" disabled={busy} onClick={send}><Icon n="send" size={15} /> {t('tx.rt.send')}</button></div>
      <p className="tx-small">{t('tx.rt.fair')}</p>
    </section>
  )
}

function Snaps({ appId, r }) {
  const t = useT()
  const [items, setItems] = useState(null), [busy, setBusy] = useState(false)
  async function load() { setBusy(true); try { setItems((await tech.snaps(appId, r.round_id)).items) } finally { setBusy(false) } }
  const list = items || r.snaps
  let prev = {}
  return (
    <section className="tx-card">
      <div className="tx-head2"><h3><Icon n="eye" size={16} /> {t('tx.rt.snapsH', { n: r.snaps.length })}</h3>
        {!items && r.snaps.length > 0 && <button className="btn ghost sm" disabled={busy} onClick={load}>{t(busy ? 'tx.rt.loading' : 'tx.rt.showSnaps')}</button>}</div>
      <p className="tx-small">{t(r.blind ? 'tx.rt.snapsBlind' : 'tx.rt.snapsSub')}</p>
      {list.length === 0 ? <p className="tx-small">{t('tx.rt.noSnaps')}</p> : <div className="tx-snaps">
        {list.map(x => {
          const delta = FLAG_KEYS.filter(k => (x.counts?.[k] || 0) > (prev[k] || 0)).map(k => k)
          prev = x.counts || prev
          return (
            <figure key={x.id} className={'tx-snap' + (delta.length ? ' flag' : '')} style={{ margin: 0 }}>
              <div className="tx-snapimg">
                {x.screen ? <img src={x.screen} alt={t('tx.rt.screenAt', { t: mmss(x.t) })} loading="lazy" /> : <span>{t(items ? 'tx.rt.noScreen' : 'tx.rt.notLoaded')}</span>}
                {x.cam ? <img className="cam" src={x.cam} alt={t('tx.rt.camAt', { t: mmss(x.t) })} loading="lazy" /> : items && r.blind ? <span className="cam" /> : null}
              </div>
              <figcaption className="tx-snapmeta"><time>{mmss(x.t)}</time>{x.surface && <span>{t('tx.p.screen.' + x.surface)}</span>}
                {delta.map(k => <span key={k} className="tx-chip warn">{t('tx.flag.' + k)}</span>)}</figcaption>
            </figure>
          )
        })}
      </div>}
    </section>
  )
}

function Round({ r, appId, onChange }) {
  const t = useT(), { toast } = useUI()
  const [showRuns, setShowRuns] = useState(false), [busy, setBusy] = useState(false)
  async function cancel() {
    if (!window.confirm(t('tx.rt.cancelConfirm'))) return
    setBusy(true)
    try { await tech.cancel(appId, r.round_id); toast(t('tx.rt.cancelled')); onChange() } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  const head = (
    <div className="tx-head2">
      <div><div className="tx-lbl">{t('tx.kind.' + r.kind)}{r.level ? ` · ${r.level}` : ''}</div><h3 style={{ margin: 0 }}>{r.title || t('tx.rt.pending')}</h3></div>
      <span className={'tx-chip ' + (r.status === 'done' ? 'ok' : r.status === 'cancelled' ? '' : 'warn')}>{t('tx.st.' + r.status)}</span>
    </div>
  )
  if (r.status !== 'done') return (
    <section className="tx-card">{head}
      <p className="tx-small">{r.status === 'invited' ? t('tx.rt.waiting', { d: t.date(r.invited_at) }) : r.status === 'cancelled' ? t('tx.rt.wasCancelled', { d: t.date(r.finished_at) })
        : t('tx.rt.inProgress', { d: t.date(r.started_at) })}</p>
      {r.note && <p className="tx-small">{t('tx.rt.yourNote')}: {r.note}</p>}
      {r.status === 'invited' && <button className="btn ghost sm" disabled={busy} onClick={cancel}><Icon n="x" size={15} /> {t('tx.rt.cancel')}</button>}
    </section>
  )
  return (
    <div className="tx-rtab">
      <section className="tx-card">{head}
        <p className="tx-small">{t('tx.rt.meta', { d: t.date(r.finished_at), m: r.elapsed ?? '-', runs: r.runs, n: r.nudges })}</p>
        {r.kind === 'code' && r.grade?.verified && <div className="row">
          <span className={'tx-chip ' + (r.grade.verified === 'server' ? (r.grade.client_mismatch ? 'warn' : 'ok') : '')}>
            <Icon n={r.grade.verified === 'server' ? 'shield' : 'alert'} size={12} /> {t('tx.rt.ver.' + r.grade.verified)}</span>
          {r.grade.client_mismatch && <span className="tx-small">{t('tx.rt.mismatch', { a: r.grade.client_passed ?? '-', b: r.grade.passed ?? '-' })}</span>}
        </div>}
        {r.skills?.length > 0 && <div className="row">{r.skills.map(s => <span key={s.skill_id} className="tx-chip">{s.name}</span>)}</div>}
        {r.statement && <p className="tx-stmt">{r.statement}</p>}
      </section>
      <TechResult r={r} Text={Redacted} />
      {r.kind === 'code' && <section className="tx-card tx-codeview">
        <h3><Icon n="code" size={16} /> {t('tx.rt.code', { l: r.code_lang === 'py' ? 'Python' : 'JavaScript' })}</h3>
        <pre className="tx-pre" style={{ maxHeight: 420 }}>{r.code || t('tx.rt.noCode')}</pre>
      </section>}
      {r.kind !== 'code' && r.steps && <section className="tx-card"><h3>{t('tx.rt.working')}</h3><pre className="tx-pre"><Redacted text={r.steps} /></pre></section>}
      <section className="tx-card">
        <div className="tx-head2"><h3><Icon n="clock" size={16} /> {t('tx.rt.timeline')}</h3>
          {r.runs_detail?.some(x => x.code) && <button className="btn ghost sm" onClick={() => setShowRuns(!showRuns)}>{t(showRuns ? 'tx.rt.hideRuns' : 'tx.rt.showRuns')}</button>}</div>
        <div className="tx-timeline">
          {r.timeline.length === 0 && <p className="tx-small">{t('tx.rt.noEvents')}</p>}
          {r.timeline.map((e, i) => <div key={i} className="tx-tl"><time>{mmss(e.t)}</time><span>{
            e.kind === 'run' ? t('tx.ev.run', { a: e.passed ?? 0, b: e.total ?? 0 }) : e.kind === 'measure' ? t('tx.ev.measure')
              : e.kind === 'nudge' ? t('tx.ev.nudge', { s: e.say }) : e.kind === 'hidden' ? t('tx.ev.hidden') : t(e.auto ? 'tx.ev.autoSubmit' : 'tx.ev.submit')}</span></div>)}
        </div>
        {showRuns && r.runs_detail.filter(x => x.code).map((x, i) => <details key={i} className="tx-small"><summary>{mmss(x.t)} · {t('tx.ev.run', { a: x.passed ?? 0, b: x.total ?? 0 })}</summary><pre className="tx-pre">{x.code}</pre></details>)}
      </section>
      <Snaps appId={appId} r={r} />
    </div>
  )
}

export default function TechnicalTab({ d }) {
  const t = useT()
  const appId = d.app.id
  const { data, err, reload } = useLoad(() => tech.forApp(appId), [appId])
  if (err) return <div className="pd-empty"><b>{t('r.kit.loadFail')}</b>{err.message}</div>
  if (!data) return <div className="pd-empty">{t('tx.rt.loading')}</div>
  return (
    <div>
      {data.can_invite && <Invite d={data} appId={appId} onSent={reload} />}
      {data.rounds.length === 0 && !data.can_invite && <div className="pd-empty"><b>{t('tx.rt.none')}</b>{t('tx.rt.noneSub')}</div>}
      {data.rounds.map(r => <Round key={r.round_id} r={r} appId={appId} onChange={reload} />)}
      {data.rounds.length > 0 && <section className="tx-card"><h3><Icon n="shield" size={16} /> {t('ig.title')}</h3><AppIntegrity aid={appId} kind="technical" /></section>}
    </div>
  )
}
