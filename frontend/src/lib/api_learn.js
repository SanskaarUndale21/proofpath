'use client'
// Teaching content calls: notes and videos in the learner's language, report a broken resource link (backend/app/learn.py).
import { req } from '@/lib/api'

export const learn = {
  notes: (sid, lang) => req('GET', `/skills/${sid}/notes?lang=${lang || 'en'}`),
  videos: (sid, lang) => req('GET', `/skills/${sid}/videos?lang=${lang || 'en'}`),
  report: (rid, b) => req('POST', `/resources/${encodeURIComponent(rid)}/report`, b),   // b: {reason: dead|wrong_topic|paywall|wrong_language|other, note?}
}
