'use client'
// Integrity event log (backend/app/integrity.py). Events are posted by components/integrity/queue.js, not directly.
import { req } from '@/lib/api'

export const integ = {
  post: b => req('POST', '/integrity/events', b),                          // b: {kind, session_id, batch_id, mode, started_at, events}
  session: (kind, sid) => req('GET', `/integrity/sessions/${kind}/${encodeURIComponent(sid)}`),
  mine: () => req('GET', '/integrity/mine'),
  appeal: (kind, sid, note) => req('POST', `/integrity/sessions/${kind}/${encodeURIComponent(sid)}/appeal`, { note }),
  // recruiter
  forApp: aid => req('GET', `/integrity/app/${aid}`),
  review: (aid, b) => req('POST', `/integrity/app/${aid}/review`, b),       // b: {kind, session_id, event, status: fine|concern, note}
}
