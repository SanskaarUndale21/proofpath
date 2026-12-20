'use client'
// Org verification queue: GST number or company email checks are signals; an admin decides. Approved orgs show a
// verified badge to learners on their job posts.
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { SkelCard, useUI } from '@/components/ui'
import { useLoad, ErrorState } from '@/components/recruit/kit'
import { admin } from '@/lib/api_ops'
import Checks from '@/components/ops/Checks'

function Req({ v, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  async function decide(approve) {
    setBusy(true)
    try { await admin.decide(v.id, { approve, note }); toast(t(approve ? 'op.o.approvedT' : 'op.o.rejectedT')); onDone() }
    catch (e) { toast(t.p(e.message)) } finally { setBusy(false) }
  }
  const tone = v.status === 'approved' ? 'ok' : v.status === 'rejected' ? 'bad' : 'warn'
  return (
    <div className="op-card">
      <div className="spread"><h3>{v.org_name}</h3><span className={'op-tag ' + tone}>{t('op.vo.st.' + v.status)}</span></div>
      <p className="op-sub">{t('op.o.asked', { d: t.date(v.at) })}</p>
      <div className="op-kv" style={{ marginTop: 8 }}>
        <div><span>{t('op.vo.gst')}</span><b className="op-mono" style={{ fontSize: 14 }}>{v.gst || '-'}</b></div>
        <div><span>{t('op.vo.email')}</span><b style={{ fontSize: 14 }}>{v.email || '-'}</b></div>
        <div><span>{t('op.vo.web')}</span><b style={{ fontSize: 14 }}>{v.website || '-'}</b></div>
      </div>
      <Checks checks={v.checks} />
      {v.note && <p className="op-sub">{t('op.o.note', { n: v.note })}</p>}
      {v.status === 'pending' && <div className="op-actions">
        <input value={note} onChange={e => setNote(e.target.value)} placeholder={t('op.o.notePh')} aria-label={t('op.o.notePh')} />
        <button className="btn ghost sm" disabled={busy || !note.trim()} onClick={() => decide(false)}>{t('op.o.reject')}</button>
        <button className="btn sm" disabled={busy} onClick={() => decide(true)}>{t('op.o.approve')}</button>
      </div>}
    </div>
  )
}

export default function AdminOrgs() {
  const t = useT()
  const [status, setStatus] = useState('pending')
  const { data, err, reload } = useLoad(() => admin.orgs(status), [status])
  return (
    <div>
      <div className="op-head"><div><h1>{t('op.o.title')}</h1><p className="op-sub">{t('op.o.sub', { n: data?.verified ?? 0 })}</p></div>
        <div className="op-pills">{['pending', 'approved', 'rejected', 'all'].map(s =>
          <button key={s} className={'op-pill' + (status === s ? ' on' : '')} onClick={() => setStatus(s)}>{t('op.o.st.' + s)}</button>)}</div></div>
      {err ? <ErrorState err={err} onRetry={reload} /> : !data ? <SkelCard /> : !data.items.length ? <div className="op-empty">{t('op.o.none')}</div> :
        <div className="op-cards">{data.items.map(v => <Req key={v.id} v={v} onDone={reload} />)}</div>}
    </div>
  )
}
