'use client'
// Package A calls: jobs (backend/app/hire/jobspec.py) and the pipeline (backend/app/hire/pipeline.py).
import { req } from '@/lib/api'

const qs = o => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o || {})) if (v !== undefined && v !== null && v !== '') p.set(k, Array.isArray(v) ? v.join(',') : v)
  const s = p.toString()
  return s ? '?' + s : ''
}

export const jobsApi = {
  list: status => req('GET', '/hire/jobs' + qs({ status })),                 // {items, total, tally:{open,draft,closed}}
  get: id => req('GET', `/hire/jobs/${id}`),                                   // job + spec + team + counts + stats + can
  create: b => req('POST', '/hire/jobs', b),                                   // spec + publish -> job
  patch: (id, b) => req('PATCH', `/hire/jobs/${id}`, b),                       // partial spec, change_reason, publish -> job + rescreened
  publish: id => req('POST', `/hire/jobs/${id}/publish`),
  close: (id, b) => req('POST', `/hire/jobs/${id}/close`, b),                  // {reason, close_out, feedback_note}
  reopen: (id, b) => req('POST', `/hire/jobs/${id}/reopen`, b || {}),          // {deadline?}
  duplicate: id => req('POST', `/hire/jobs/${id}/duplicate`),
  impact: b => req('POST', '/hire/jobs/preview-impact', b),                    // {skills, role_id, proxies} -> aggregates
  suggest: b => req('POST', '/hire/jobs/suggest', b),                          // {title, description} -> {role_id, role_title, skills, found}
  board: (id, sort) => req('GET', `/hire/jobs/${id}/board` + qs({ sort })),    // {job, columns, flips, total, read_only}
  apps: (id, f) => req('GET', `/hire/jobs/${id}/apps` + qs(f)),                // {items, total}
  allBoard: f => req('GET', '/hire/board' + qs(f)),                            // cross-job board
  bulk: b => req('POST', '/hire/apps/bulk', b),                                // {ids, action, to?, reason_code?, note?, override?}
  async exportCsv(id, f) {
    const res = await req('GET', `/hire/jobs/${id}/export.csv` + qs(f), null, true)
    if (!res.ok) { let m = res.statusText; try { m = (await res.json()).detail || m } catch { /* text */ } throw new Error(m) }
    const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'applicants.csv'
    const url = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  },
}

// Board order and helpers shared by the board, list and card menu.
export const BOARD = ['applied', 'review', 'interview', 'shortlisted', 'panel', 'offer', 'hired']
export const RAIL = ['not_now', 'withdrawn']
export const ORDER = [...BOARD, ...RAIL]
export const PROXY_KEYS = ['min_marks', 'college_tier', 'grad_year', 'english', 'location']
export const CLOSE_REASONS = ['filled', 'cancelled', 'paused']

// A move needs a reason when it goes back a stage or reopens a not-now (the state machine asks for one).
export function needsReason(from, to) {
  if (from === 'not_now') return true
  const a = BOARD.indexOf(from), b = BOARD.indexOf(to)
  return a >= 0 && b >= 0 && b < a
}
