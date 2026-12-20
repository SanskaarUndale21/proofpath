'use client'
// Ops calls: billing (backend/app/ops/billing.py), admin console (ops/admin.py), analytics and impact (ops/analytics.py).
import { useEffect, useState } from 'react'
import { req, store } from '@/lib/api'

const qs = o => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o || {})) if (v !== undefined && v !== null && v !== '') p.set(k, v)
  const s = p.toString()
  return s ? '?' + s : ''
}

export const billing = {
  plans: () => req('GET', '/billing/plans'),
  summary: () => req('GET', '/billing'),
  checkout: b => req('POST', '/billing/checkout', b),            // {kind: 'plan'|'job', plan}
  confirm: b => req('POST', '/billing/confirm', b),              // {order_id, razorpay_*} or {order_id, simulate: true}
  invoices: () => req('GET', '/billing/invoices'),
  invoice: id => req('GET', `/billing/invoices/${id}`),
}

export const orgVerify = {
  mine: () => req('GET', '/orgs/verification'),
  request: b => req('POST', '/orgs/verification', b),           // {gst, email, website}
  verified: () => req('GET', '/orgs/verified'),
}

export const reportQuestion = b => req('POST', '/content/report', b)   // {item_id, reason, note}

export const admin = {
  overview: () => req('GET', '/admin/overview'),
  content: o => req('GET', '/admin/content' + qs(o)),            // {kind, q, status, page}
  addContent: (kind, data) => req('POST', `/admin/content/${kind}`, { data }),
  editContent: (kind, id, b) => req('PATCH', `/admin/content/${kind}/${encodeURIComponent(id)}`, b),   // {data, disabled, note}
  revert: (kind, id) => req('POST', `/admin/content/${kind}/${encodeURIComponent(id)}/revert`),
  reports: status => req('GET', '/admin/reports' + qs({ status })),
  resolve: (id, b) => req('POST', `/admin/reports/${id}`, b),   // {action: dismiss|disable|fixed, note}
  orgs: status => req('GET', '/admin/orgs' + qs({ status })),
  decide: (id, b) => req('POST', `/admin/orgs/${id}/decide`, b), // {approve, note}
  users: o => req('GET', '/admin/users' + qs(o)),
  user: id => req('GET', `/admin/users/${id}`),
  signout: id => req('POST', `/admin/users/${id}/signout`),
  audit: q => req('GET', '/admin/audit' + qs({ q })),
  analytics: o => req('GET', '/admin/analytics' + qs(o)),       // {days, org_id}
}

export const impact = () => req('GET', '/impact')

// Verified recruiter orgs (public), cached for the page session; learners see a badge on their job posts.
let verifiedCache = null
export function useVerifiedOrgs() {
  const [names, setNames] = useState(() => verifiedCache || new Set())
  useEffect(() => {
    if (verifiedCache) return
    orgVerify.verified().then(r => { verifiedCache = new Set(r.orgs.map(o => o.name)); setNames(verifiedCache) }).catch(() => {})
  }, [])
  return names
}

// First-party page view beacon: no cookies, no third party. Respects Do Not Track and Global Privacy Control.
export function trackPage(path) {
  try {
    if (typeof navigator === 'undefined' || navigator.doNotTrack === '1' || navigator.globalPrivacyControl) return
    let sid = sessionStorage.getItem('pp_sid')
    if (!sid) { sid = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('pp_sid', sid) }
    const headers = { 'Content-Type': 'application/json' }
    const tok = store.get('token')
    if (tok) headers.Authorization = 'Bearer ' + tok
    fetch('/api/events', { method: 'POST', headers, keepalive: true, body: JSON.stringify({ name: 'page_view', path, sid }) }).catch(() => {})
  } catch { /* analytics never breaks a page */ }
}

export const inr = (t, paise) => '\u20B9' + t.num(Math.round((paise || 0) / 100))
