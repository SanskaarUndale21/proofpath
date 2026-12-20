'use client'
// Package D calls: Home, notifications, team, interview kit, scorecards, comments (backend/app/hire/home.py, team.py).
import { req } from '@/lib/api'

export const team = {
  home: () => req('GET', '/hire/home'),
  notifications: (o = {}) => req('GET', '/hire/notifications?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '')).toString()),
  read: ids => req('POST', '/hire/notifications/read', ids?.length ? { ids } : {}),        // no ids: mark all
  summary: () => req('GET', '/hire/team/summary'),
  add: (handle, team_role) => req('POST', '/hire/team', { handle, team_role }),
  role: (uid, team_role) => req('PATCH', `/hire/team/${uid}`, { team_role }),
  kit: aid => req('GET', `/hire/apps/${aid}/kit`),
  cards: aid => req('GET', `/hire/apps/${aid}/scorecards`),
  assign: (aid, user_ids) => req('POST', `/hire/apps/${aid}/scorecards/assign`, { user_ids }),
  saveMine: (aid, b) => req('PUT', `/hire/apps/${aid}/scorecards/mine`, b),              // b: {ratings, recommendation, notes, submit}
  close: aid => req('POST', `/hire/apps/${aid}/scorecards/close`),
  comments: aid => req('GET', `/hire/apps/${aid}/comments`),
  comment: (aid, body) => req('POST', `/hire/apps/${aid}/comments`, { body }),
}

// Bell and inbox share one unread number; anything that marks read calls bump() so the bell refreshes at once.
const subs = new Set()
export const onNotif = fn => { subs.add(fn); return () => subs.delete(fn) }
export const bump = () => subs.forEach(f => f())
