'use client'
// Recruiter org billing: current plan and usage, plans in INR (GST extra), one job post, checkout, invoices.
// Learners and placement cells never pay. Nothing renews or charges by itself.
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon, Sheet, SkelCard, useUI } from '@/components/ui'
import { PageHead, useLoad, ErrorState } from '@/components/recruit/kit'
import { billing, inr } from '@/lib/api_ops'
import { useCheckout } from '@/components/ops/Checkout'
import '@/components/ops/ops.css'

function Meter({ used, limit, label }) {
  const t = useT()
  const pct = limit ? Math.min(100, (used / limit) * 100) : 8
  return (
    <div className="op-meter">
      <div className="spread"><span>{label}</span><b>{limit == null ? t('op.b.usedOfAny', { n: used }) : t('op.b.usedOf', { n: used, m: limit })}</b></div>
      <div className="bar" role="img" aria-label={label}><i className={limit && used >= limit ? 'full' : ''} style={{ width: pct + '%' }} /></div>
    </div>
  )
}

function Feats({ p }) {
  const t = useT()
  const f = [p.jobs == null ? t('op.f.jobsAny') : t('op.f.jobs', { n: p.jobs }),
    p.ranked == null ? t('op.f.rankedAny') : t('op.f.ranked', { n: p.ranked }),
    t('op.f.proof'), t('op.f.fair')]
  if (p.ats_webhooks) f.push(t('op.f.ats'))
  return <ul className="op-feat">{f.map(x => <li key={x}><Icon n="tick" size={15} /> {x}</li>)}</ul>
}

function Invoice({ inv, onClose }) {
  const t = useT()
  return (
    <Sheet open={!!inv} onClose={onClose} title={t('op.inv.title')}>
      {inv && <div className="op-inv">
        <header>
          <div><h2 style={{ margin: 0 }}>{t('op.inv.title')} {inv.number}</h2><p className="op-sub">{t.date(inv.created_at)}</p></div>
          {inv.mode === 'test' && <span className="op-tag warn">{t('op.testTag')}</span>}
        </header>
        <div className="op-kv">
          <div><span>{t('op.inv.from')}</span><b style={{ fontSize: 14 }}>{inv.seller.name}</b><div className="op-sub">GSTIN {inv.seller.gstin}</div></div>
          <div><span>{t('op.inv.to')}</span><b style={{ fontSize: 14 }}>{inv.org_name}</b></div>
        </div>
        <div className="op-sum" style={{ marginTop: 14 }}>
          {inv.lines.map((l, i) => <div key={i}><span>{t.p(l.label)}</span><span>{inr(t, l.amount)}</span></div>)}
          <div className="tot"><span>{t('op.co.total')}</span><span>{inr(t, inv.total)}</span></div>
        </div>
        <p className="op-sub">{t('op.inv.note')}</p>
        <button className="btn ghost sm op-noprint" onClick={() => window.print()}><Icon n="print" size={16} /> {t('op.inv.print')}</button>
      </div>}
    </Sheet>
  )
}

export default function BillingPage() {
  const t = useT()
  const { toast } = useUI()
  const { data: b, err, reload, setData } = useLoad(() => billing.summary(), [])
  const { data: inv, reload: reloadInv } = useLoad(() => billing.invoices(), [])
  const [open, setOpen] = useState(null)
  const co = useCheckout({
    onPaid: r => { setData(r.billing); reloadInv(); toast(t('op.b.paid')) },
    onError: e => toast(t.p(e.message)),
  })
  if (err) return <div className="op-wide"><ErrorState err={err} onRetry={reload} /></div>
  if (!b) return <div className="op-wide"><SkelCard /><SkelCard /></div>
  const s = b.sub
  const cur = b.plan.id
  return (
    <div className="op-wide">
      <PageHead kicker={t('op.b.kicker')} title={t('op.b.title')} sub={t('op.b.sub')}
        actions={<Link className="btn ghost sm" href="/r/me"><Icon n="back" size={16} /> {t('op.back')}</Link>} />
      {b.mode === 'test' && !b.free_org && <div className="op-test" role="note"><Icon n="alert" size={18} /><div><b>{t('op.co.testT')}</b> {t('op.b.testB')}</div></div>}

      {b.free_org ? <div className="op-card"><h3>{t('op.b.freeOrgT')}</h3><p className="op-sub">{t('op.b.freeOrgB')}</p></div> : <>
        <section className="op-sec">
          <div className="op-card">
            <div className="spread" style={{ alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <span className="op-sub">{t('op.b.current')}</span>
                <h2 style={{ margin: '2px 0' }}>{t('op.plan.' + cur)} {s?.demo ? <span className="op-tag ac">{t('op.demoTag')}</span> : null}</h2>
                <p className="op-sub">{cur === 'free' ? t('op.b.freeNote') : s?.demo ? t('op.b.demoNote') : t('op.b.until', { d: t.date(s?.period_end) })}</p>
              </div>
              {!b.can_pay && <span className="op-tag">{t('op.b.adminOnly')}</span>}
            </div>
            <div className="op-kv" style={{ marginTop: 12 }}>
              <div><Meter used={b.usage.open_jobs} limit={b.limits.jobs} label={t('op.b.openJobs')} /></div>
              <div><span>{t('op.b.ranked')}</span><b>{b.limits.ranked == null ? t('op.f.rankedAny') : t('op.b.rankedN', { n: b.limits.ranked })}</b></div>
              <div><span>{t('op.b.credits')}</span><b>{t.num(b.limits.job_credits)}</b></div>
              <div><span>{t('op.b.ats')}</span><b>{b.limits.ats_webhooks ? t('op.yes') : t('op.no')}</b></div>
            </div>
          </div>
        </section>

        <section className="op-sec">
          <header><div><h2>{t('op.b.plans')}</h2><p className="op-sub">{t('op.b.gst', { r: b.gst_rate })}</p></div></header>
          <div className="op-plans">
            {b.plans.map(p => (
              <div key={p.id} className={'op-plan' + (p.id === cur ? ' on' : '')}>
                <h3>{t('op.plan.' + p.id)} {p.id === cur && <span className="op-tag ac">{t('op.b.yours')}</span>}</h3>
                <div className="op-price">{p.price ? inr(t, p.price_paise) : t('op.free')}{p.price ? <small>{t('op.b.perMonth')}</small> : null}</div>
                <Feats p={p} />
                {p.price > 0 && b.can_pay && <button className={'btn' + (p.id === cur ? ' ghost' : '')} disabled={co.busy}
                  onClick={() => co.start('plan', p.id)}>{p.id === cur ? t('op.b.extend') : t('op.b.choose', { p: t('op.plan.' + p.id) })}</button>}
              </div>))}
            <div className="op-plan">
              <h3>{t('op.b.packT')}</h3>
              <div className="op-price">{inr(t, b.job_pack.price_paise)}<small>{t('op.b.once')}</small></div>
              <ul className="op-feat"><li><Icon n="tick" size={15} /> {t('op.b.packB', { d: b.job_pack.days })}</li><li><Icon n="tick" size={15} /> {t('op.f.proof')}</li></ul>
              {b.can_pay && <button className="btn ghost" disabled={co.busy} onClick={() => co.start('job')}>{t('op.b.buyPack')}</button>}
            </div>
          </div>
          <p className="op-sub" style={{ marginTop: 10 }}><Icon n="lock" size={13} /> {t('op.b.never')}</p>
        </section>

        <section className="op-sec">
          <header><h2>{t('op.inv.list')}</h2></header>
          {!inv?.items?.length ? <div className="op-empty">{t('op.inv.none')}</div> :
            <div className="op-scroll"><table className="op-table">
              <thead><tr><th>{t('op.inv.number')}</th><th>{t('op.inv.date')}</th><th>{t('op.inv.item')}</th><th className="num">{t('op.co.total')}</th><th /></tr></thead>
              <tbody>{inv.items.map(i => (
                <tr key={i.id} className="click" onClick={() => setOpen(i)}>
                  <td className="op-mono">{i.number}</td><td>{t.date(i.created_at)}</td>
                  <td>{t.p(i.lines[0]?.label || '')} {i.mode === 'test' && <span className="op-tag warn">{t('op.testTag')}</span>}</td>
                  <td className="num">{inr(t, i.total)}</td><td className="num"><span className="op-linkbtn">{t('op.view')}</span></td>
                </tr>))}</tbody>
            </table></div>}
        </section>
      </>}
      <p className="op-sub" style={{ marginTop: 18 }}>{t('op.b.learnersFree')}</p>
      {co.sheet}
      <Invoice inv={open} onClose={() => setOpen(null)} />
    </div>
  )
}
