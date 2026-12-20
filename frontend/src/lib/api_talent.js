'use client'
// Package E calls: talent discovery, pools, saved searches, invites (backend/app/hire/talent.py) and campus views,
// drives (backend/app/hire/campus.py). Every learner in a recruiter payload is an org alias (K-XXXXX).
import { req } from '@/lib/api'

export const talent = {
  search: b => req('POST', '/hire/talent/search', b),             // {items:[card], total, parsed, no_proof_yet_for, invites:{limit,left}}
  options: () => req('GET', '/hire/talent/options'),              // {locations, languages, fields, jobs:[{id,title,skills}], invites, templates}
  profile: ref => req('GET', `/hire/talent/profile/${encodeURIComponent(ref)}`),
  invite: b => req('POST', '/hire/talent/invite', b),             // {aliases, job_id, note} -> {results, sent, left}; 429 over the daily limit
  invites: () => req('GET', '/hire/talent/invites'),
  pools: () => req('GET', '/hire/pools'),
  pool: id => req('GET', `/hire/pools/${id}`),
  newPool: b => req('POST', '/hire/pools', b),                    // {name, description}
  patchPool: (id, b) => req('PATCH', `/hire/pools/${id}`, b),
  deletePool: id => req('DELETE', `/hire/pools/${id}`),
  addMembers: (id, b) => req('POST', `/hire/pools/${id}/members`, b),   // {aliases?, app_ids?, tags, note}
  patchMember: (id, alias, b) => req('PATCH', `/hire/pools/${id}/members/${alias}`, b),
  removeMember: (id, alias) => req('DELETE', `/hire/pools/${id}/members/${alias}`),
  suggestions: () => req('GET', '/hire/pools/suggestions'),
  searches: () => req('GET', '/hire/searches'),
  saveSearch: b => req('POST', '/hire/searches', b),             // {name, query, frequency}
  patchSearch: (id, b) => req('PATCH', `/hire/searches/${id}`, b),
  deleteSearch: id => req('DELETE', `/hire/searches/${id}`),
  runSearch: id => req('POST', `/hire/searches/${id}/run`),
  hits: id => req('GET', `/hire/searches/${id}/hits`),
  seen: id => req('POST', `/hire/searches/${id}/seen`),
  spotlight: (o = {}) => req('GET', '/hire/talent/spotlight?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v))),   // opt-in top proven this month
}

export const campus = {
  cohort: (o = {}) => req('GET', '/hire/campus/cohort?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v))),
  nudge: b => req('POST', '/hire/campus/nudge', b),               // {learner_ids, note?}
  drives: () => req('GET', '/hire/drives'),
  drive: id => req('GET', `/hire/drives/${id}`),
  newDrive: b => req('POST', '/hire/drives', b),
  nominate: (id, learner_ids) => req('POST', `/hire/drives/${id}/nominate`, { learner_ids }),
  inviteCohort: (id, b = {}) => req('POST', `/hire/drives/${id}/invite`, b),
  slots: id => req('POST', `/hire/drives/${id}/slots`),
}

// CSV download with the bearer token (a plain link would not carry it).
export async function downloadReport(o = {}, name = 'placement-report.csv') {
  const q = new URLSearchParams(Object.entries(o).filter(([, v]) => v))
  const r = await req('GET', `/hire/campus/report.csv?${q}`, null, true)
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText)
  const url = URL.createObjectURL(await r.blob())
  const a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

// Query object of the Discover filters <-> URL search params (so a search can be shared, saved and reopened).
export function queryToParams(q) {
  const p = new URLSearchParams()
  if (q.need_text) p.set('q', q.need_text)
  if (q.job_id) p.set('job', q.job_id)
  if (q.skills?.length) p.set('sk', q.skills.map(s => `${s.skill_id}:${s.min_level}`).join(','))
  if (q.languages?.length) p.set('lang', q.languages.join(','))
  for (const k of ['field', 'location', 'open_to', 'min_confidence', 'sort', 'top_skill']) if (q[k]) p.set(k, q[k])
  if (q.min_growth != null && q.min_growth !== '') p.set('grow', q.min_growth)
  if (q.proved_within_days) p.set('days', q.proved_within_days)
  for (const k of ['verified_only', 'identity_checked', 'has_project']) if (q[k]) p.set(k, '1')
  return p
}

export function paramsToQuery(p) {
  const q = { skills: [], languages: [] }
  if (p.get('q')) q.need_text = p.get('q')
  if (p.get('job')) q.job_id = p.get('job')
  if (p.get('sk')) q.skills = p.get('sk').split(',').map(x => x.split(':')).filter(x => x[0]).map(([skill_id, l]) => ({ skill_id, min_level: +l || 2 }))
  if (p.get('lang')) q.languages = p.get('lang').split(',').filter(Boolean)
  for (const k of ['field', 'location', 'open_to', 'min_confidence', 'sort', 'top_skill']) if (p.get(k)) q[k] = p.get(k)
  if (p.get('grow') != null) q.min_growth = +p.get('grow')
  if (p.get('days')) q.proved_within_days = +p.get('days')
  for (const k of ['verified_only', 'identity_checked', 'has_project']) if (p.get(k) === '1') q[k] = true
  return q
}

// Filters that are set (for the "Filters (n)" count and the saved search summary).
export function activeFilters(q) {
  let n = 0
  if (q.languages?.length) n++
  for (const k of ['field', 'location', 'open_to', 'min_confidence', 'proved_within_days', 'verified_only', 'identity_checked', 'has_project', 'top_skill']) if (q[k]) n++
  if (q.min_growth != null && q.min_growth !== '' && !isNaN(q.min_growth)) n++
  return n
}
