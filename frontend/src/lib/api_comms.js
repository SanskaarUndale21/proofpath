'use client'
// Package C calls: messages, templates, scheduling, reject with feedback, offers (recruiter) and the learner mirror
// of the pipeline (/api/hire/my/*). Backend: backend/app/hire/{comms,schedule,outcome,my}.py
import { req } from '@/lib/api'

export const comms = {
  templates: () => req('GET', '/hire/templates'),                               // {items:[{key,name,kind,pick,langs:{en:{title,body,custom,system}}}], vars}
  saveTemplate: (key, b) => req('PUT', `/hire/templates/${key}`, b),            // b: {lang, title, body, name?, reset?}
  preview: b => req('POST', '/hire/messages/preview', b),                       // b: {template_key, lang, app_id?, body?} -> {title, body}
  send: b => req('POST', '/hire/messages', b),                                  // b: {app_ids|learner_aliases, template_key, body, lang?, channel} -> {results, sent}
  thread: id => req('GET', `/hire/apps/${id}/messages`),                        // {items, handed_off, revealed, whatsapp_ok, alias}
  schedule: id => req('GET', `/hire/apps/${id}/schedule`),                      // {schedule|null, team}
  offerTimes: (id, b) => req('POST', `/hire/apps/${id}/schedule`, b),           // b: {interviewers, minutes, mode, place, note, slots:[iso]}
  outcome: (sid, b) => req('POST', `/hire/schedules/${sid}/outcome`, b),        // b: {status: done|no_show|cancelled}
  remind: sid => req('POST', `/hire/schedules/${sid}/remind`),
  agenda: () => req('GET', '/hire/schedule'),
  rejectDraft: (id, b) => req('POST', `/hire/apps/${id}/reject/draft`, b),      // b: {reason_code, lang?}
  reject: (id, b) => req('POST', `/hire/apps/${id}/reject`, b),                 // b: {reason_code, note, gaps?, reapply}
  rejectMany: b => req('POST', '/hire/reject', b),                              // b: {app_ids, reason_code, note, reapply}
  offer: (id, b) => req('POST', `/hire/apps/${id}/offer`, b),                   // b: {pay, start_date, location, reply_by, note, override?, reason?}
  getOffer: id => req('GET', `/hire/apps/${id}/offer`),
  withdrawOffer: (oid, reason) => req('POST', `/hire/offers/${oid}/withdraw`, { reason }),
}

export const my = {
  apps: () => req('GET', '/hire/my/applications'),                             // {items, invites, needs_you}
  app: id => req('GET', `/hire/my/applications/${id}`),
  withdraw: (id, note) => req('POST', `/hire/my/applications/${id}/withdraw`, { note }),
  reapply: (id, note) => req('POST', `/hire/my/applications/${id}/reapply`, { note }),
  book: (sid, slot_id) => req('POST', `/hire/my/schedules/${sid}/book`, { slot_id }),
  reschedule: (sid, note) => req('POST', `/hire/my/schedules/${sid}/reschedule`, { note }),
  answer: (oid, accept, reason) => req('POST', `/hire/my/offers/${oid}/answer`, { accept, reason }),
  inbox: () => req('GET', '/hire/my/inbox'),
  read: mid => req('POST', `/hire/my/messages/${mid}/read`),
  readAll: app_id => req('POST', '/hire/my/messages/read', { app_id }),
  reply: (id, body) => req('POST', `/hire/my/applications/${id}/reply`, { body }),
  consents: () => req('GET', '/hire/my/consents'),
  consent: (purpose, granted) => req('POST', '/hire/my/consents', { purpose, granted }),
  answerInvite: (iid, accept) => req('POST', `/hire/my/invites/${iid}/answer`, { accept }),
}

export const slotPublic = {
  get: tok => req('GET', `/hire/slot/${encodeURIComponent(tok)}`),
  book: (tok, slot_id) => req('POST', `/hire/slot/${encodeURIComponent(tok)}/book`, { slot_id }),
}

export const PICK_TEMPLATES = ['note', 'reminder', 'ai_interview_invite', 'request_proof', 'shortlisted', 'integrity_explain', 'invite_to_apply', 'job_closed', 'no_show_rebook']
export const REJECT_CODES = ['skill_level', 'must_have', 'stronger', 'knockout', 'role_closed', 'integrity', 'withdrew', 'other']

// Local date-time input value ("2026-12-23T15:00") -> ISO with the browser offset.
export const localToIso = v => { const d = new Date(v); return isNaN(d) ? null : d.toISOString() }
export const isoToLocal = iso => { const d = new Date(iso); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}` }

// Calendar file text for a booked interview (learner "Add to calendar").
export function icsFor({ title, start, minutes = 30, where = '', note = '' }) {
  const f = d => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const end = new Date(new Date(start).getTime() + minutes * 60000)
  const esc = s => String(s || '').replace(/[,;\\]/g, m => '\\' + m).replace(/\n/g, '\\n')
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ProofPath//Interview//EN', 'BEGIN:VEVENT', `UID:${f(start)}-${Math.random().toString(36).slice(2)}@proofpath`,
    `DTSTAMP:${f(new Date())}`, `DTSTART:${f(start)}`, `DTEND:${f(end)}`, `SUMMARY:${esc(title)}`, `LOCATION:${esc(where)}`, `DESCRIPTION:${esc(note)}`,
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
}
