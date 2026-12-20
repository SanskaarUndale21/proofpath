// Trust and integrations: notification preferences and outbox, public profile sharing, webhooks, ATS CSV, campus overview.
import { req } from './api'

export async function download(path, name) {
  const r = await req('GET', path, null, true)
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText)
  const url = URL.createObjectURL(await r.blob())
  const a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export const notifyApi = {
  prefs: () => req('GET', '/notify/prefs'),
  save: b => req('PUT', '/notify/prefs', b),
  mine: () => req('GET', '/notify/outbox/mine'),
  org: (q = {}) => req('GET', '/notify/outbox?' + new URLSearchParams(Object.entries(q).filter(([, v]) => v))),
  process: () => req('POST', '/notify/outbox/process'),
}

export const shareApi = {
  me: () => req('GET', '/share/me'),
  save: b => req('PUT', '/share/me', b),
  pub: ref => req('GET', '/public/p/' + encodeURIComponent(ref)),
}

export const hookApi = {
  get: () => req('GET', '/hire/integrations/webhook'),
  save: b => req('PUT', '/hire/integrations/webhook', b),
  rotate: () => req('POST', '/hire/integrations/webhook/rotate'),
  test: () => req('POST', '/hire/integrations/webhook/test'),
  retry: id => req('POST', `/hire/integrations/webhook/deliveries/${id}/retry`),
  one: id => req('GET', `/hire/integrations/webhook/deliveries/${id}`),
}

export const atsCsv = (jid, fmt, title) => download(`/hire/jobs/${jid}/export.ats.csv?ats=${fmt}`, `${(title || 'applicants').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${fmt}.csv`)

export const campusApi = {
  overview: () => req('GET', '/hire/campus/overview'),
  batchesCsv: () => download('/hire/campus/batches.csv', 'batch-progress.csv'),
  drivesCsv: () => download('/hire/campus/drives.csv', 'campus-drives.csv'),
  studentsCsv: () => download('/hire/campus/report.csv', 'placement-report.csv'),
}
