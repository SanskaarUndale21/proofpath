'use client'
// Checkout: Razorpay Checkout JS when keys are set, else a clearly labelled test mode sheet (no real payment).
// Nothing is ever charged without this click; there is no saved card and no auto renewal.
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon, Sheet } from '@/components/ui'
import { billing, inr } from '@/lib/api_ops'
import './ops.css'

let rzpScript = null
function loadRazorpay() {
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve()
  if (!rzpScript) rzpScript = new Promise((ok, no) => {
    const s = document.createElement('script')
    s.src = 'https://checkout.razorpay.com/v1/checkout.js'
    s.onload = ok; s.onerror = () => { rzpScript = null; no(new Error('Could not load Razorpay')) }
    document.body.appendChild(s)
  })
  return rzpScript
}

export function useCheckout({ onPaid, onError }) {
  const t = useT()
  const [order, setOrder] = useState(null)
  const [busy, setBusy] = useState(false)

  async function start(kind, plan) {
    setBusy(true)
    try {
      const o = await billing.checkout({ kind, plan })
      if (o.mode === 'razorpay') {
        await loadRazorpay()
        const rz = new window.Razorpay({
          key: o.key_id, amount: o.amount, currency: o.currency, order_id: o.rzp_order_id, name: o.name, description: o.description,
          notes: { order: o.order_id }, theme: { color: '#3B4FD8' },
          handler: async r => {
            try {
              const res = await billing.confirm({ order_id: o.order_id, razorpay_order_id: r.razorpay_order_id,
                razorpay_payment_id: r.razorpay_payment_id, razorpay_signature: r.razorpay_signature })
              onPaid?.(res)
            } catch (e) { onError?.(e) }
          },
          modal: { ondismiss: () => onError?.(new Error(t('op.co.cancelled'))) },
        })
        rz.open()
      } else setOrder(o)
    } catch (e) { onError?.(e) } finally { setBusy(false) }
  }

  async function simulate() {
    setBusy(true)
    try { const res = await billing.confirm({ order_id: order.order_id, simulate: true }); setOrder(null); onPaid?.(res) }
    catch (e) { onError?.(e) } finally { setBusy(false) }
  }

  const sheet = (
    <Sheet open={!!order} onClose={() => setOrder(null)} title={t('op.co.title')}>
      {order && <>
        <h2 style={{ marginTop: 0 }}>{t('op.co.title')}</h2>
        <div className="op-test" role="note"><Icon n="alert" size={18} /><div><b>{t('op.co.testT')}</b><br />{t('op.co.testB')}</div></div>
        <p style={{ margin: '4px 0' }}><b>{t.p(order.label)}</b></p>
        <p className="op-sub">{order.org_name}</p>
        <div className="op-sum">
          <div><span>{t('op.co.base')}</span><span>{inr(t, order.base)}</span></div>
          <div><span>{t('op.co.gst')}</span><span>{inr(t, order.gst)}</span></div>
          <div className="tot"><span>{t('op.co.total')}</span><span>{inr(t, order.amount)}</span></div>
        </div>
        <p className="op-sub">{t('op.co.noRenew')}</p>
        <button className="btn block" disabled={busy} onClick={simulate}>{busy ? t('op.sending') : t('op.co.simulate')}</button>
        <button className="btn ghost block" style={{ marginTop: 8 }} onClick={() => setOrder(null)}>{t('op.cancel')}</button>
      </>}
    </Sheet>
  )
  return { start, busy, sheet }
}
