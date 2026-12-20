'use client'
// Calls for the journey stepper, leaderboards, leagues, follows and rank settings (backend/app/compete_api.py).
import { req } from '@/lib/api'

const qs = o => new URLSearchParams(Object.entries(o || {}).filter(([, v]) => v != null && v !== ''))

export const rankApi = {
  journey: () => req('GET', '/journey'),                          // {stages:[{id,status,pct,detail}], current, next:{stage,kind,href}, ready_jobs, matched_jobs}
  board: (o = {}) => req('GET', `/rank/board?${qs(o)}`),          // {board, period, metric, rows, you, need, too_small, how, never}
  league: () => req('GET', '/rank/league'),                       // {division_name, rows, you, last, recap, badges, ends_at}
  settings: () => req('GET', '/rank/settings'),
  saveSettings: b => req('PUT', '/rank/settings', b),
  following: () => req('GET', '/rank/following'),
  follow: handle => req('POST', '/rank/follow', { handle }),
  unfollow: handle => req('DELETE', `/rank/follow/${encodeURIComponent(handle)}`),
}
