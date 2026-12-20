'use client'
// My applications: invites to apply first, then each application with its status, a small step bar, unread messages and
// the one next action. Used by /l/applications and the "My applications" tab of the Jobs feed. Props: { data, onChange }
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { my } from '@/lib/api_comms'
import { Empty, Icon, useUI } from '@/components/ui'
import NextAction from './NextAction'
import { stageLabel } from './StatusTracker'
import './apps.css'

const ORDER = ['applied', 'review', 'interview', 'shortlisted', 'panel', 'offer', 'hired']

function Dots({ stage }) {
  const end = stage === 'not_now' || stage === 'withdrawn'
  const i = ORDER.indexOf(stage)
  return <span className={'pcl-dots' + (end ? ' ended' : '')} aria-hidden="true">{ORDER.map((k, j) => <i key={k} className={end ? '' : j < i ? 'done' : j === i ? 'now' : ''} />)}</span>
}

export default function AppList({ data, onChange }) {
  const t = useT()
  const { toast } = useUI()
  const [busy, setBusy] = useState('')
  async function invite(id, accept) {
    setBusy(id)
    try { const r = await my.answerInvite(id, accept); toast(accept ? t('ma.inv.accepted') : t('ma.inv.declined')); onChange?.(r.application) }
    catch (e) { toast(t.p(e.message)) } finally { setBusy('') }
  }
  if (!data) return null
  const { items = [], invites = [] } = data
  const active = items.filter(a => !['not_now', 'withdrawn', 'hired'].includes(a.stage))
  const past = items.filter(a => ['not_now', 'withdrawn', 'hired'].includes(a.stage))
  const Row = ({ a }) => (
    <article className={'card pcl-row' + (a.next_action && a.next_action.type !== 'prove' ? ' needs' : '')}>
      <Link href={`/l/applications?id=${a.id}`} className="pcl-row-main">
        <div style={{ minWidth: 0, flex: 1 }}>
          <b className="pcl-row-t">{a.job.title}</b>
          <div className="muted pcl-row-o">{a.job.org}{a.job.location ? `, ${a.job.location}` : ''}</div>
          <div className="pcl-row-s"><span className={'pcl-stage s-' + a.stage}>{stageLabel(t, a)}</span>
            {a.unread > 0 && <span className="pcl-unread">{t('ma.unread', { n: a.unread })}</span>}
            {a.job.status !== 'open' && a.stage !== 'hired' && <span className="tag">{t('ma.closed')}</span>}</div>
          <Dots stage={a.stage} />
        </div>
        <Icon n="arrow" size={18} />
      </Link>
      {a.next_action && <div className="pcl-row-act"><NextAction action={a.next_action} appId={a.id} compact /></div>}
    </article>
  )
  return (
    <div className="pcl-list-wrap">
      {invites.length > 0 && <>
        <div className="sec"><h3>{t('ma.inv.title')}</h3><span className="muted">{invites.length}</span></div>
        {invites.map(v => <article key={v.id} className="card pcl-row needs">
          <div className="pcl-row-main" style={{ cursor: 'default' }}><div style={{ flex: 1, minWidth: 0 }}>
            <b className="pcl-row-t">{v.job.title}</b><div className="muted">{t('ma.inv.from', { org: v.org })}</div>
            {v.note && <p className="quote" style={{ margin: '6px 0 0' }}>{v.note}</p>}</div></div>
          <div className="pcl-row-act row">
            <button className="btn sm" disabled={busy === v.id} onClick={() => invite(v.id, true)}><Icon n="check" size={15} /> {t('ma.inv.accept')}</button>
            <button className="btn ghost sm" disabled={busy === v.id} onClick={() => invite(v.id, false)}>{t('ma.inv.decline')}</button>
          </div>
          <p className="note" style={{ padding: '0 14px 12px', margin: 0 }}>{t('ma.inv.note')}</p>
        </article>)}
      </>}
      {items.length === 0 && invites.length === 0 && <Empty title={t('ma.empty')} body={t('ma.emptyBody')} action={<Link className="btn" href="/l/feed">{t('ma.seeJobs')}</Link>} />}
      {active.length > 0 && <><div className="sec"><h3>{t('ma.active')}</h3><span className="muted">{active.length}</span></div>{active.map(a => <Row key={a.id} a={a} />)}</>}
      {past.length > 0 && <><div className="sec"><h3>{t('ma.past')}</h3><span className="muted">{past.length}</span></div>{past.map(a => <Row key={a.id} a={a} />)}</>}
    </div>
  )
}
