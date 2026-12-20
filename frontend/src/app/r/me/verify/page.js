'use client'
// Recruiter org verification: ask for the verified badge with a GST number or a company email. An admin reviews it.
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon, SkelCard, useUI } from '@/components/ui'
import { PageHead, useLoad, ErrorState } from '@/components/recruit/kit'
import { orgVerify } from '@/lib/api_ops'
import Checks from '@/components/ops/Checks'
import '@/components/ops/ops.css'

export default function VerifyOrg() {
  const t = useT()
  const { toast } = useUI()
  const { data: v, err, reload, setData } = useLoad(() => orgVerify.mine(), [])
  const [f, setF] = useState({ gst: '', email: '', website: '' })
  const [busy, setBusy] = useState(false), [e2, setE2] = useState('')
  if (err) return <div className="op-wide"><ErrorState err={err} onRetry={reload} /></div>
  if (!v) return <div className="op-wide"><SkelCard /></div>
  const L = v.latest
  const set = k => e => setF({ ...f, [k]: e.target.value })
  async function send(e) {
    e.preventDefault(); setBusy(true); setE2('')
    try { setData(await orgVerify.request(f)); toast(t('op.vo.sent')) } catch (x) { setE2(t.p(x.message)) } finally { setBusy(false) }
  }
  const tag = v.verified ? <span className="op-tag ok"><Icon n="shield" size={13} /> {t('op.vo.st.approved')}</span>
    : L ? <span className={'op-tag ' + (L.status === 'pending' ? 'warn' : L.status === 'rejected' ? 'bad' : '')}>{t('op.vo.st.' + L.status)}</span> : null
  return (
    <div className="op-wide" style={{ maxWidth: 760 }}>
      <PageHead kicker={t('op.vo.kicker')} title={t('op.vo.title')} sub={t('op.vo.sub')}
        actions={<Link className="btn ghost sm" href="/r/me"><Icon n="back" size={16} /> {t('op.back')}</Link>} />
      <div className="op-card">
        <div className="spread"><h3>{v.org_name}</h3>{tag}</div>
        {v.verified && <p className="op-sub">{t('op.vo.okB')}</p>}
        {L?.status === 'pending' && <p className="op-sub">{t('op.vo.pendingB', { d: t.date(L.at) })}</p>}
        {L?.status === 'rejected' && <p className="op-sub">{t('op.vo.rejB', { n: L.note || '-' })}</p>}
        {L && <Checks checks={L.checks} />}
      </div>
      {!v.verified && L?.status !== 'pending' && (v.can_request ? (
        <form className="op-form op-sec" onSubmit={send}>
          <label>{t('op.vo.gst')}<span className="op-sub">{t('op.vo.gstH')}</span>
            <input value={f.gst} onChange={set('gst')} maxLength={15} placeholder="29ABCDE1234F1Z5" autoCapitalize="characters" /></label>
          <label>{t('op.vo.email')}<span className="op-sub">{t('op.vo.emailH')}</span>
            <input type="email" value={f.email} onChange={set('email')} placeholder={t('op.vo.emailPh')} /></label>
          <label>{t('op.vo.web')}<input value={f.website} onChange={set('website')} placeholder={t('op.vo.webPh')} /></label>
          {e2 && <p className="bad-t">{e2}</p>}
          <button className="btn" disabled={busy || (!f.gst.trim() && !f.email.trim())}>{busy ? t('op.sending') : t('op.vo.send')}</button>
          <p className="op-sub">{t('op.vo.privacy')}</p>
        </form>) : <p className="op-sub op-sec">{t('op.vo.adminOnly')}</p>)}
    </div>
  )
}
