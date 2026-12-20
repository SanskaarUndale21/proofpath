'use client'
// Team tab of the applicant page (package D). Mounted by package B with { appId, revealed }.
// 1. Scorecards: who is asked, who is in. Independent: others stay hidden until you submit yours (server enforced).
// 2. My scorecard from the interview kit. 3. Others and the roundup when allowed. 4. Internal comments with @mentions.
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon, Sheet, useUI } from '@/components/ui'
import { ErrorState, useLoad } from '@/components/recruit/kit'
import { useHireMe } from '@/lib/api_hire'
import { team } from '@/lib/api_team'
import ScorecardForm, { Ratings, RecTag } from './ScorecardForm'
import Roundup from './Roundup'
import CommentThread from './CommentThread'
import './team.css'

function AssignSheet({ open, onClose, appId, people, onDone }) {
  const t = useT(), { toast } = useUI()
  const { data } = useLoad(() => open ? team.summary() : Promise.resolve(null), [open])
  const [pick, setPick] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const have = new Set((people || []).map(p => p.user_id))
  const list = (data?.items || []).filter(m => !have.has(m.user_id))
  async function go() {
    setBusy(true); setErr('')
    try { const r = await team.assign(appId, pick); toast(t('rt.as.done', { n: pick.length })); setPick([]); onDone(r); onClose() }
    catch (e) { setErr(t.p(e.message)) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('rt.as.title')}>
      <h2 style={{ marginTop: 0 }}>{t('rt.as.title')}</h2>
      <p className="muted">{t('rt.as.body')}</p>
      {!list.length ? <p className="muted">{data ? t('rt.as.all') : t('r.kit.loading')}</p> : (
        <div className="rk-reasons">{list.map(m => (
          <label key={m.user_id} className={'rk-reason' + (pick.includes(m.user_id) ? ' on' : '')}>
            <input type="checkbox" checked={pick.includes(m.user_id)} onChange={e => setPick(p => e.target.checked ? [...p, m.user_id] : p.filter(x => x !== m.user_id))} />
            <span>{m.name} <small className="muted">@{m.handle} · {t('rt.role.' + m.team_role)}{m.owe ? ' · ' + t('rt.team.owe', { n: m.owe }) : ''}</small></span>
          </label>))}</div>
      )}
      {err && <p className="note bad-t">{err}</p>}
      <div className="sheet-actions">
        <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
        <button className="btn" disabled={!pick.length || busy} onClick={go}>{t('rt.as.send', { n: pick.length })}</button>
      </div>
    </Sheet>
  )
}

export default function TeamTab({ appId, revealed }) {
  const t = useT(), { toast } = useUI()
  const me = useHireMe(true)
  const sc = useLoad(() => team.cards(appId), [appId])
  const kit = useLoad(() => team.kit(appId), [appId])
  const [assign, setAssign] = useState(false), [write, setWrite] = useState(false), [closing, setClosing] = useState(false)
  if (!appId) return null
  if (sc.err && !sc.data) return <ErrorState err={sc.err} onRetry={sc.reload} />
  const d = sc.data
  const mine = d?.mine
  const submitted = mine?.status === 'submitted'
  async function closeCards() {
    setClosing(true)
    try { sc.setData(await team.close(appId)); toast(t('rt.sc.closedToast')) } catch (e) { toast(t.p(e.message)) } finally { setClosing(false) }
  }
  return (
    <div className="pt-team">
      <section className="pt-tsec">
        <header className="pt-th">
          <div><h2>{t('rt.sc.title')}</h2>
            {d && <p className="muted">{d.assigned_count ? t('rt.sc.status', { a: d.submitted_count, b: d.assigned_count }) : t('rt.sc.noneAsked')}
              {d.pending.length > 0 && <> · {t('rt.sc.waitingOn', { who: t.list(d.pending) })}</>}</p>}
          </div>
          <div className="rk-actions">
            {d?.can_assign && <button className="btn ghost sm" onClick={() => setAssign(true)}><Icon n="people" size={16} /> {t('rt.as.open')}</button>}
            {d?.can_close && <button className="btn ghost sm" disabled={closing} onClick={closeCards} title={t('rt.sc.closeHint')}><Icon n="lock" size={16} /> {t('rt.sc.close')}</button>}
          </div>
        </header>
        {d?.people?.length > 0 && <div className="pt-people">{d.people.map(p => (
          <span key={p.user_id} className={'pt-person s-' + p.status}><i />{p.name}{p.me ? ' ' + t('rt.sc.you') : ''}<small>{t('rt.sc.st.' + p.status)}</small></span>))}</div>}
        <p className="pt-indep"><Icon n="eye" size={15} /> {t('rt.sc.indep')}</p>
        {!revealed && <p className="note">{t('rt.sc.blind')}</p>}
      </section>

      <section className="pt-tsec">
        <h3>{t('rt.sc.mine')}</h3>
        {!d || kit.loading ? <p className="muted">{t('r.kit.loading')}</p> : submitted ? (
          <div className="pt-card mine">
            <div className="pt-cardh"><b>{t('rt.sc.yours')}</b><RecTag rec={mine.recommendation} /><small className="muted">{t('rt.sc.lockedAt', { d: t.dateTime(mine.submitted_at) })}</small></div>
            <Ratings card={mine} kit={kit.data} />
          </div>
        ) : mine || write ? (
          <ScorecardForm appId={appId} kit={kit.data} mine={mine} recs={d.recs} noteMin={d.note_min} onSaved={r => { sc.setData(r); setWrite(false) }} />
        ) : (
          <div className="pt-start">
            <p className="muted">{t('rt.sc.notAsked')}</p>
            {me?.team_role !== 'interviewer' && <button className="btn ghost sm" onClick={() => setWrite(true)}>{t('rt.sc.write')}</button>}
          </div>
        )}
        {kit.data?.focus?.length > 0 && !submitted && (mine || write) && (
          <details className="pt-anchors"><summary>{t('rt.kit.anchorsT')}</summary>
            <ol>{[1, 2, 3, 4].map(v => <li key={v}><b>{v}</b> {t('rt.kit.a' + v)}</li>)}</ol></details>
        )}
      </section>

      <section className="pt-tsec">
        <h3>{t('rt.sc.others')}</h3>
        {!d ? null : d.others == null ? (
          <div className="pt-locked"><Icon n="lock" size={20} />
            <div><b>{t('rt.sc.hidden.' + (d.hidden_reason || 'submit_first'))}</b>
              <p className="muted">{d.submitted_count > 0 ? t('rt.sc.hiddenCount', { n: d.submitted_count }) : t('rt.sc.hiddenNone')}</p></div></div>
        ) : !d.others.length ? <p className="muted">{t('rt.sc.noOthers')}</p> : (
          <div className="pt-cards">{d.others.map(c => (
            <div key={c.id} className="pt-card">
              <div className="pt-cardh"><b>{c.name}</b><small className="muted">{t('rt.role.' + c.team_role)}</small><RecTag rec={c.recommendation} /></div>
              <Ratings card={c} kit={kit.data} />
            </div>))}</div>
        )}
        {d?.roundup && <><h3 style={{ marginTop: 18 }}>{t('rt.round.title')}</h3><Roundup r={d.roundup} closed={d.closed} /></>}
        {d && !d.roundup && d.others != null && d.pending.length > 0 && <p className="note">{t('rt.round.wait')}</p>}
      </section>

      <section className="pt-tsec">
        <h3>{t('rt.cm.title')}</h3>
        <CommentThread appId={appId} />
      </section>

      <AssignSheet open={assign} onClose={() => setAssign(false)} appId={appId} people={d?.people} onDone={r => sc.setData(r)} />
    </div>
  )
}
