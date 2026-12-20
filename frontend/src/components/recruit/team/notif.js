// Shared bits for the bell and the inbox (package D).
export const KIND_ICON = {
  mention: 'people', scorecard_request: 'list', scorecard_submitted: 'list', scorecards_complete: 'check', applicant: 'brief',
  stage: 'arrow', slot_booked: 'cam', offer_answered: 'send', alert: 'alert', team: 'user', search_hit: 'search', drive: 'list',
}
// inbox filter groups: key -> kinds
export const GROUPS = {
  mention: ['mention'], scorecards: ['scorecard_request', 'scorecard_submitted', 'scorecards_complete'],
  applicants: ['applicant', 'stage'],
}

// "5 min ago", "3 h ago", "2 days ago", else the date
export function ago(t, iso) {
  if (!iso) return ''
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return t('rt.ago.now')
  if (s < 3600) return t('rt.ago.min', { n: Math.floor(s / 60) })
  if (s < 86400) return t('rt.ago.hour', { n: Math.floor(s / 3600) })
  // days by calendar date, so the label matches the inbox day groups
  const day = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime() }
  const days = Math.round((day(Date.now()) - day(iso)) / 86400000)
  if (days < 1) return t('rt.ago.hour', { n: Math.max(1, Math.floor(s / 3600)) })
  if (days < 7) return t('rt.ago.day', { n: days })
  return t.date(iso)
}
