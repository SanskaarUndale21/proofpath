'use client'
// Foundation hiring calls (backend/app/hire/apps.py). Packages add their own lib/api_<pkg>.js with `import { req } from '@/lib/api'`.
import { useEffect, useState } from 'react'
import { req, store } from '@/lib/api'

export const hire = {
  me: () => req('GET', '/hire/me'),                                   // {org_id, org_name, org_kind, team_role, tabs, counts, can}
  team: () => req('GET', '/hire/team'),                               // {items: [{user_id, name, handle, team_role}]}
  stage: (id, b) => req('POST', `/hire/apps/${id}/stage`, b),         // b: {to, reason_code?, note?, override?} -> lite; 409 {detail, allowed}
  reveal: (id, b) => req('POST', `/hire/apps/${id}/reveal`, b),       // b: {reason_code, note?} -> lite with name
  lite: id => req('GET', `/hire/apps/${id}/lite`),                    // lite applicant shape
  events: id => req('GET', `/hire/apps/${id}/events`),                // {items: [{at, kind, what, by, ...}]} newest first
}

export const STAGES = ['applied', 'review', 'interview', 'shortlisted', 'panel', 'offer', 'hired', 'not_now', 'withdrawn']
export const ACTIVE = STAGES.slice(0, 6)
export const REJECT_REASONS = ['skill_level', 'must_have', 'stronger', 'knockout', 'role_closed', 'integrity', 'withdrew', 'offer_declined', 'other']
export const REVEAL_REASONS = ['panel', 'offer', 'background', 'other']

// /api/hire/me cached per token for the session; Shell and pages share one request.
let cache = { tok: null, p: null, v: null }
export function loadMe(force) {
  const tok = store.get('token')
  if (!force && cache.tok === tok && cache.p) return cache.p
  cache = { tok, p: hire.me().then(v => { cache.v = v; return v }).catch(e => { cache.p = null; throw e }), v: null }
  return cache.p
}

// key: anything that changes when the signed-in recruiter changes (Shell passes the user id). null/undefined skips the
// call (learners). Pages may call useHireMe(true).
export function useHireMe(key = true) {
  const [me, setMe] = useState(null)
  useEffect(() => {
    if (!key) { setMe(null); return }
    let on = true
    if (cache.v && cache.tok === store.get('token')) setMe(cache.v)
    loadMe().then(v => on && setMe(v)).catch(() => on && setMe(null))
    return () => { on = false }
  }, [key])
  return me
}
