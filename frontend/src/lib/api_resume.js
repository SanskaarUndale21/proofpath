'use client'
// Resume reading, review and "verify my resume" calls (backend/app/resume_api.py).
import { req } from '@/lib/api'

export const rv = {
  parse: (lid, b) => req('POST', `/learners/${lid}/resume/parse`, b),           // b: {file_b64, filename, mime} | {text}
  confirm: (lid, b) => req('POST', `/learners/${lid}/resume/confirm`, b),       // b: {text, parsed, claims: [{skill_id, claimed_level}]}
  verified: (lid, q = {}) => req('GET', `/learners/${lid}/claims/verified` + qs(q)),
  start: b => req('POST', '/assess/claims/start', b),                           // b: {lang, skills?, job_id?, app_id?}
  result: sid => req('GET', `/assess/${sid}/claims`),
}

function qs(q) {
  const p = Object.entries(q).filter(([, v]) => v)
  return p.length ? '?' + p.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&') : ''
}
