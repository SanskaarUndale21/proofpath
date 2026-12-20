'use client'
// Package B calls (backend/app/hire/dossier.py): the applicant dossier, overrides, votes, flag reviews, proof requests,
// credential code check and compare.
import { req } from '@/lib/api'

export const dossier = {
  get: (id, cycle) => req('GET', `/hire/apps/${id}${cycle ? `?cycle=${cycle}` : ''}`),
  laterResume: (id, rid) => req('GET', `/hire/apps/${id}/resume/${rid}`),
  override: (id, b) => req('POST', `/hire/apps/${id}/override`, b),          // b: {target, to_value, reason}
  removeOverride: (id, oid) => req('DELETE', `/hire/apps/${id}/override/${oid}`),
  vote: (id, b) => req('POST', `/hire/apps/${id}/vote`, b),                  // b: {target, vote: agree|disagree|none}
  flag: (id, key, b) => req('POST', `/hire/apps/${id}/flags/${encodeURIComponent(key)}`, b),   // b: {status, note}
  proofRequest: (id, b) => req('POST', `/hire/apps/${id}/proof-request`, b),   // b: {skill_id?, kind}
  checkCode: (id, code) => req('POST', `/hire/apps/${id}/check-code`, { code }),
  compare: ids => req('GET', `/hire/compare?ids=${ids.join(',')}`),
  saveWeights: (jobId, weights) => req('PATCH', `/hire/jobs/${jobId}`, { weights, change_reason: 'Weights changed from Compare' }),
  resumeTxt: async id => {                                             // text, redacted while blind
    const r = await req('GET', `/hire/apps/${id}/resume.txt`, null, true)
    if (!r.ok) throw new Error(r.statusText)
    return r.text()
  },
}
