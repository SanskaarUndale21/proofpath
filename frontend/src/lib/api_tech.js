'use client'
// Technical round calls (backend/app/hire/techround.py).
import { req } from '@/lib/api'

export const tech = {
  tasks: lang => req('GET', `/hire/tech/tasks?lang=${lang || 'en'}`),
  mine: () => req('GET', '/hire/tech/mine'),                                   // {invites, recent}
  start: b => req('POST', '/hire/tech/start', b),                              // b: {round_id?|app_id?|task_id?|kind?|skill?, lang, persona, code_lang?}
  get: id => req('GET', `/hire/tech/${id}`),
  event: (id, b) => req('POST', `/hire/tech/${id}/event`, b),                  // b: {type: run|measure|draft, code?, code_lang?, passed?, total?, values?}
  nudge: (id, b) => req('POST', `/hire/tech/${id}/nudge`, b),                  // -> {say}
  hidden: id => req('POST', `/hire/tech/${id}/hidden`),                         // -> {tests: [{i, args}]}, inputs only
  submit: (id, b) => req('POST', `/hire/tech/${id}/submit`, b),                // -> {grade, question, n_questions, say}
  answer: (id, b) => req('POST', `/hire/tech/${id}/answer`, b),                // -> {done, question?, result?, say}
  finish: (id, b) => req('POST', `/hire/tech/${id}/finish`, b || {}),
  integrity: (id, integrity) => req('POST', `/hire/tech/${id}/integrity`, { integrity }),
  snap: (id, b) => req('POST', `/hire/tech/${id}/snap`, b),                    // b: {screen?, cam?, counts, surface}
  // recruiter
  invite: (aid, b) => req('POST', `/hire/apps/${aid}/tech/invite`, b),         // b: {kind?, task_id?, note?}
  forApp: aid => req('GET', `/hire/apps/${aid}/tech`),
  cancel: (aid, rid) => req('POST', `/hire/apps/${aid}/tech/${rid}/cancel`),
  snaps: (aid, rid) => req('GET', `/hire/apps/${aid}/tech/${rid}/snaps`),
}
