'use client'
// Privacy and retention (package F): DPDP note in plain words, consent counts, retention of closed jobs with
// "Delete now", and the data request queue (access, correction, erasure) with answers. Admin acts; recruiters read.
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon, Sheet, Empty } from '@/components/ui'
import { PageHead, StatTile, useLoad, ErrorState } from '@/components/recruit/kit'
import { insights } from '@/lib/api_insights'
import { Bar, Card, Loading, pctOf } from '@/components/recruit/insights/parts'

function Note() {
  const t = useT()
  const items = ['collect', 'purpose', 'blind', 'rights', 'retention', 'face', 'breach']
  return (
    <ul className="pi-dpdp">
      {items.map(k => <li key={k}><b>{t('ri.pv.n.' + k + '.h')}</b><span>{t('ri.pv.n.' + k)}</span></li>)}
    </ul>
  )
}

export default function Privacy() {
  const t = useT()
  const { data: d, err, reload } = useLoad(() => insights.privacy(), [])
  const [purge, setPurge] = useState(null), [ans, setAns] = useState(null), [note, setNote] = useState('')
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [bad, setBad] = useState('')

  async function doPurge() {
    setBusy(true); setBad('')
    try { const r = await insights.purge(purge.job_id); setMsg(t('ri.pv.purged', { n: r.apps, s: r.snapshots, m: r.messages })); setPurge(null); reload() }
    catch (e) { setBad(t.p(e.message)) } finally { setBusy(false) }
  }
  async function answer(action) {
    setBusy(true); setBad('')
    try { await insights.answer(ans.id, action, note); setMsg(t(action === 'done' ? 'ri.pv.answered' : 'ri.pv.declined')); setAns(null); setNote(''); reload() }
    catch (e) { setBad(t.p(e.message)) } finally { setBusy(false) }
  }

  return (
    <div className="rx-wide pi-page">
      <Link href="/r/me" className="pi-back"><Icon n="back" size={16} /> {t('r.tab.account')}</Link>
      <PageHead title={t('ri.pv.title')} sub={t('ri.pv.sub')}
        actions={<Link className="btn ghost sm" href="/r/insights?tab=audit">{t('ri.pv.audit')}</Link>} />
      {err ? <ErrorState err={err} onRetry={reload} /> : !d ? <Loading /> : <>
        {msg && <div className="pi-toast" role="status"><Icon n="check" size={16} /> {msg}</div>}
        <div className="rk-stats">
          <StatTile label={t('ri.pv.people')} value={t.num(d.consent.people)} sub={t('ri.pv.peopleSub')} />
          <StatTile label={t('ri.pv.discover')} value={pctOf(t, d.consent.people ? d.consent.discover / d.consent.people : null)} sub={t('ri.pv.discoverSub', { n: d.consent.discover })} />
          <StatTile label={t('ri.pv.openReq')} value={t.num(d.requests.filter(r => r.status === 'open').length)} sub={t('ri.pv.sla', { n: d.sla_days })}
            tone={d.requests.some(r => r.status === 'open') ? 'bad' : undefined} />
          <StatTile label={t('ri.pv.retention')} value={t('ri.days', { n: d.retention_days })} sub={t('ri.pv.retentionSub')} />
        </div>

        <Card title={t('ri.pv.noteTitle')} sub={t('ri.pv.noteSub')}><Note /></Card>

        <Card title={t('ri.pv.retTitle')} sub={t('ri.pv.retSub', { n: d.retention_days })}>
          {!d.retention.length ? <p className="pi-sub">{t('ri.pv.retNone')}</p> : (
            <ul className="pi-people">{d.retention.map(r => (
              <li key={r.job_id} className="pi-person pi-ret">
                <div className="spread"><b>{r.title}</b>
                  {r.deleted ? <span className="pi-st ok"><Icon n="check" size={14} /> {t('ri.pv.deleted')}</span>
                    : <span className={'pi-st ' + (r.days_left <= 14 ? 'bad' : 'na')}>{r.overdue ? t('ri.pv.overdue') : t('ri.pv.daysLeft', { n: r.days_left })}</span>}
                </div>
                <div className="pi-sub">{t('ri.pv.closedOn', { d: t.date(r.closed_at), n: r.applicants })}</div>
                {!r.deleted && <Bar value={d.retention_days - r.days_left} max={d.retention_days} tone={r.days_left <= 14 ? 'bad' : 'ink'}
                  label={t('ri.pv.daysLeft', { n: r.days_left })} />}
                {!r.deleted && d.can_act && <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn ghost sm" onClick={() => { setBad(''); setPurge(r) }}><Icon n="x" size={14} /> {t('ri.pv.deleteNow')}</button>
                  <span className="pi-sub">{t('ri.pv.autoNote')}</span></div>}
              </li>))}</ul>)}
        </Card>

        <Card title={t('ri.pv.reqTitle')} sub={t('ri.pv.reqSub', { n: d.sla_days })}>
          {!d.requests.length ? <Empty title={t('ri.pv.reqNone')} /> : (
            <ul className="pi-people">{d.requests.map(r => (
              <li key={r.id} className="pi-person">
                <div className="spread">
                  <span><b>{t('ri.pv.k.' + r.kind)}</b> <span className="pi-sub">{t('r.blind.alias', { a: r.subject })}</span></span>
                  <span className={'pi-st ' + (r.status === 'open' ? (r.due_in_days <= 7 ? 'bad' : 'na') : 'ok')}>
                    {r.status === 'open' ? t('ri.pv.dueIn', { n: r.due_in_days }) : t('ri.pv.s.' + r.status)}</span>
                </div>
                <div className="pi-sub">{t('ri.pv.kd.' + r.kind)}</div>
                <div className="pi-sub">{t('ri.pv.asked', { d: t.date(r.at) })}{r.done_at ? ' · ' + t('ri.pv.doneOn', { d: t.date(r.done_at) }) : ''}</div>
                {r.status === 'open' && d.can_act && <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn sm" onClick={() => { setBad(''); setNote(''); setAns(r) }}>{t('ri.pv.answer')}</button></div>}
              </li>))}</ul>)}
          {!d.can_act && <p className="pi-sub">{t('ri.pv.adminOnly')}</p>}
        </Card>
      </>}

      <Sheet open={!!purge} onClose={() => setPurge(null)} title={t('ri.pv.confirmTitle')}>
        <h2 style={{ marginTop: 0 }}>{t('ri.pv.confirmTitle')}</h2>
        {purge && <p>{t('ri.pv.confirmBody', { j: purge.title, n: purge.applicants })}</p>}
        <p className="pi-sub">{t('ri.pv.confirmKeep')}</p>
        {bad && <div className="note bad-t">{bad}</div>}
        <div className="sheet-actions">
          <button className="btn ghost" onClick={() => setPurge(null)}>{t('r.kit.cancel')}</button>
          <button className="btn" disabled={busy} onClick={doPurge}>{t('ri.pv.deleteNow')}</button>
        </div>
      </Sheet>

      <Sheet open={!!ans} onClose={() => setAns(null)} title={t('ri.pv.answer')}>
        {ans && <>
          <h2 style={{ marginTop: 0 }}>{t('ri.pv.k.' + ans.kind)}: {ans.subject}</h2>
          <p>{t('ri.pv.do.' + ans.kind)}</p>
          <textarea style={{ minHeight: 60 }} value={note} onChange={e => setNote(e.target.value)} placeholder={t('ri.pv.notePh')} maxLength={300} aria-label={t('ri.pv.notePh')} />
          {bad && <div className="note bad-t">{bad}</div>}
          <div className="sheet-actions">
            <button className="btn ghost" disabled={busy || note.trim().length < 3} onClick={() => answer('decline')}>{t('ri.pv.decline')}</button>
            <button className="btn" disabled={busy} onClick={() => answer('done')}>{t('ri.pv.do.btn.' + ans.kind)}</button>
          </div>
        </>}
      </Sheet>
    </div>
  )
}
