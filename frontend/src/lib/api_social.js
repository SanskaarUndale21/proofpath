// Social feed calls (/api/social/...). Shapes: backend/app/social_api.py.
import { req } from './api'

const qs = o => { const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '' && v !== false)).toString(); return s ? '?' + s : '' }

export const social = {
  feed: (o = {}) => req('GET', '/social/feed' + qs(o)),                // {items, next, mode}
  side: () => req('GET', '/social/side'),                              // {me, jobs, leaderboard, suggestions, attention}
  me: () => req('GET', '/social/me'),
  saveMe: b => req('PUT', '/social/me', b),
  preview: url => req('POST', '/social/preview', { url }),
  post: b => req('POST', '/social/posts', b),
  get: id => req('GET', `/social/posts/${id}`),
  del: id => req('DELETE', `/social/posts/${id}`),
  react: (id, kind) => req('POST', `/social/posts/${id}/react`, { kind }),
  comments: id => req('GET', `/social/posts/${id}/comments`),
  comment: (id, body, parent_id) => req('POST', `/social/posts/${id}/comments`, { body, parent_id }),
  delComment: id => req('DELETE', `/social/comments/${id}`),
  save: id => req('POST', `/social/posts/${id}/save`, {}),
  hide: id => req('POST', `/social/posts/${id}/hide`, {}),
  follow: (b, on = true) => req('POST', '/social/follow', { ...b, on }),
  report: b => req('POST', '/social/report', b),
}
