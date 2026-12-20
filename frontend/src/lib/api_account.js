// Accounts: sign-in state, onboarding, organisation invite codes, consent records, data export and deletion.
// Backend: backend/app/accounts.py
import { req } from './api'

export const account = {
  config: () => req('GET', '/auth/config'),
  session: () => req('GET', '/auth/session'),
  onboard: b => req('POST', '/auth/onboard', b),
  logout: () => req('POST', '/auth/logout'),
  invitePreview: code => req('GET', `/auth/invite/${encodeURIComponent(code.trim())}`),
  invites: () => req('GET', '/org/invites'),
  createInvite: b => req('POST', '/org/invites', b),
  revokeInvite: code => req('DELETE', `/org/invites/${encodeURIComponent(code)}`),
  consents: () => req('GET', '/me/consents'),
  consent: b => req('POST', '/me/consents', b),
  exportMe: () => req('GET', '/me/export'),
  deleteMe: () => req('POST', '/me/delete', { confirm: 'DELETE' }),
}

// Interview lobby: what the learner agreed to before joining (camera, microphone, proctoring signals)
export function recordInterviewConsent({ cam, voice }) {
  const v = '2026-12'
  return Promise.all([
    account.consent({ purpose: 'interview_camera', version: v, granted: !!cam, context: 'interview' }),
    account.consent({ purpose: 'interview_mic', version: v, granted: !!voice, context: 'interview' }),
    account.consent({ purpose: 'proctoring', version: v, granted: true, context: 'interview' }),
  ]).catch(() => null)
}
