'use client'
// Package F calls (backend/app/hire/insights.py): funnel, fairness, keyword vs proof, audit log, privacy and data requests.
import { req } from '@/lib/api'

const qs = o => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o || {})) if (v !== undefined && v !== null && v !== '') p.set(k, v)
  const s = p.toString()
  return s ? '?' + s : ''
}

export const insights = {
  funnel: f => req('GET', '/hire/insights/funnel' + qs(f)),                 // f: {job_id, from, to}
  fairness: f => req('GET', '/hire/insights/fairness' + qs(f)),             // f: {job_id}
  kvp: (job_id, top) => req('GET', '/hire/insights/keyword-vs-proof' + qs({ job_id, top })),
  audit: f => req('GET', '/hire/audit' + qs(f)),                            // f: {job_id, action, kind, actor, app, q, from, to, page, size}
  privacy: () => req('GET', '/hire/privacy'),
  purge: job_id => req('POST', '/hire/privacy/delete', { job_id }),
  answer: (id, action, note) => req('POST', `/hire/privacy/requests/${id}`, { action, note }),
}

// CSV with the auth header: fetch as a blob and save it.
export async function downloadAuditCsv(f) {
  const res = await req('GET', '/hire/audit.csv' + qs(f), null, true)
  if (!res.ok) throw new Error(res.statusText)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'audit_log.csv'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
