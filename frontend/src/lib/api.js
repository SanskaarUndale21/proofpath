// Calls to the backend. Shapes: docs/API.md.
const BASE = '/api'

export const store = {
  get: k => JSON.parse(localStorage.getItem('pp_' + k) || 'null'),
  set: (k, v) => localStorage.setItem('pp_' + k, JSON.stringify(v)),
  del: k => localStorage.removeItem('pp_' + k),
}

// Supabase sessions refresh their token; auth.jsx registers a source that always returns the current one.
let tokenSource = null
export const setTokenSource = fn => { tokenSource = fn }
// current bearer token (for the realtime speech socket, which cannot send headers)
export const authToken = async () => (tokenSource && await tokenSource().catch(() => null)) || store.get('token')

export async function req(method, path, body, raw, signal) {
  const tok = (tokenSource && await tokenSource().catch(() => null)) || store.get('token')
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'
  if (tok) headers.Authorization = 'Bearer ' + tok
  // Retry reads on a network error or a server hiccup (cold start, busy instance), so a page never goes blank on one slow call
  let res, tries = method === 'GET' ? 4 : 1
  for (let i = 0; ; i++) {
    try {
      res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal })
      if (res.status < 500 || i >= tries - 1) break
    } catch (e) {
      if (signal?.aborted || i >= tries - 1) throw e
    }
    await new Promise(r => setTimeout(r, 400 * (i + 1)))
  }
  if (raw) return res
  if (!res.ok) {
    let msg = res.statusText, body = null
    try { body = await res.json(); msg = body.detail || msg } catch { /* not json */ }
    const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg))
    err.status = res.status; err.body = body; err.code = body?.code   // e.g. 429 rate_limited
    throw err
  }
  return res.json()
}

export const api = {
  health: () => req('GET', '/health'),
  meta: () => req('GET', '/meta'),
  stats: () => req('GET', '/stats'),
  register: b => req('POST', '/auth/register', b),
  login: b => req('POST', '/auth/login', b),
  me: () => req('GET', '/auth/me'),
  patchLearner: (id, b) => req('PATCH', `/learners/${id}`, b),
  profile: id => req('GET', `/learners/${id}/profile`),
  feedback: id => req('GET', `/learners/${id}/feedback`),
  graph: (id, role) => req('GET', `/learners/${id}/graph${role ? `?role=${role}` : ''}`),
  start: b => req('POST', '/assess/start', b),
  answer: (sid, b) => req('POST', `/assess/${sid}/answer`, b),
  tasks: sid => req('GET', `/assess/${sid}/tasks`),
  task: (sid, b) => req('POST', `/assess/${sid}/task`, b),
  finish: sid => req('POST', `/assess/${sid}/finish`),
  ivStart: b => req('POST', '/interview/start', b),
  ivAnswer: (id, b) => req('POST', `/interview/${id}/answer`, b),
  ivFinish: id => req('POST', `/interview/${id}/finish`),
  tts: (b, signal) => req('POST', '/tts', b, true, signal),
  avatarSession: b => req('POST', '/avatar/session', b),
  avatarStatus: () => req('GET', '/avatar/status'),
  credCode: cid => req('GET', `/credentials/${encodeURIComponent(cid)}/code`),
  byCode: code => req('GET', `/verify/code/${code}`),
  addProof: (lid, b) => req('POST', `/learners/${lid}/proofs`, b),
  jobs: mine => req('GET', '/jobs' + (mine ? '?mine=true' : '')),
  createJob: b => req('POST', '/jobs', b),
  feed: kind => req('GET', '/feed' + (kind ? `?kind=${kind}` : '')),
  createPost: b => req('POST', '/feed', b),
  like: pid => req('POST', `/feed/${pid}/like`),
  apply: (jid, note = '') => req('POST', `/jobs/${jid}/apply`, { note }),
  myApplications: () => req('GET', '/me/applications'),
  applicants: (jid, sort) => req('GET', `/jobs/${jid}/applicants?sort=${sort}`),
  appStage: (aid, stage, extra) => req('POST', `/applications/${aid}/stage`, { stage, ...extra }),   // extra: {reason_code, note, override}
  stt: b => req('POST', '/stt', b),
  sttSarvam: b => req('POST', '/stt/sarvam', b),   // near realtime: one short PCM window of the phrase being spoken
  resume: (lid, b) => req('POST', `/learners/${lid}/resume`, b),
  claims: lid => req('GET', `/learners/${lid}/claims`),
  addProject: (lid, b) => req('POST', `/learners/${lid}/projects`, b),
  defenseStart: pid => req('POST', `/projects/${pid}/defense/start`),
  defenseAnswer: (pid, answers) => req('POST', `/projects/${pid}/defense/answer`, { answers }),
  labs: () => req('GET', '/labs'),
  trace: (id, params = {}) => req('GET', `/labs/trace/${id}?` + new URLSearchParams(params)),
  gap: (id, role) => req('GET', `/learners/${id}/gap${role ? `?role=${role}` : ''}`),
  roadmap: (id, role) => req('GET', `/learners/${id}/roadmap${role ? `?role=${role}` : ''}`),
  issue: id => req('POST', `/learners/${id}/credential`),
  credentials: id => req('GET', `/learners/${id}/credentials`),
  credential: cid => req('GET', `/credentials/${encodeURIComponent(cid)}`),
  evidence: cid => req('GET', `/credentials/${encodeURIComponent(cid)}/evidence`),
  chain: cid => req('GET', `/credentials/${encodeURIComponent(cid)}/chain`),
  revoke: cid => req('POST', `/credentials/${encodeURIComponent(cid)}/revoke`),
  verify: credential => req('POST', '/verify', { credential }),
  issuer: () => req('GET', '/issuer'),
  queries: () => req('GET', '/recruiter/queries'),
  search: b => req('POST', '/recruiter/search', b),
  candidate: id => req('GET', `/recruiter/candidate/${id}`),
  decide: b => req('POST', '/recruiter/feedback', b),
  shortlist: () => req('GET', '/recruiter/shortlist'),
  shortlistAdd: id => req('POST', `/recruiter/shortlist/${id}`),
  fairness: () => req('GET', '/fairness/report'),
  home: id => req('GET', `/learners/${id}/home`),
  skill: (id, sid) => req('GET', `/learners/${id}/skills/${sid}`),
  progress: (id, b) => req('POST', `/learners/${id}/progress`, b),
  pipeline: () => req('GET', '/recruiter/pipeline'),
  moveStage: b => req('POST', '/recruiter/pipeline', b),
  searches: () => req('GET', '/recruiter/searches'),
  saveSearch: need_text => req('POST', '/recruiter/searches', { need_text }),
  application: aid => req('GET', `/applications/${aid}`),
  discover: b => req('POST', '/recruiter/discover', b),
  cohort: () => req('GET', '/recruiter/cohort'),
  growth: lid => req('GET', `/recruiter/growth/${lid}`),
  coach: (id, o = {}) => req('GET', `/learners/${id}/coach?${new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== ''))}`),
  iStart: b => req('POST', '/assess/i/start', b),
  iRun: (sid, task_id) => req('POST', `/assess/i/${sid}/run`, { task_id }),
  iSubmit: (sid, b) => req('POST', `/assess/i/${sid}/submit`, b),
  interviewReport: (iid, lang) => req('GET', `/reports/interview/${iid}${lang ? `?lang=${lang}` : ''}`),
  leaderboard: (o = {}) => req('GET', `/leaderboard?${new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== ''))}`),
  rankVisibility: (id, hidden) => req('POST', `/learners/${id}/rank-visibility`, { hidden }),
  idMe: () => req('GET', '/identity/me'),
  idEnroll: b => req('POST', '/identity/enroll', b),
  idCheck: b => req('POST', '/identity/check', b),
  idDelete: () => req('DELETE', '/identity/me'),
  idStatus: lid => req('GET', `/identity/status/${lid}`),
  // tracks, pathway, notes, videos, sandbox, XP (P3)
  hub: id => req('GET', `/learners/${id}/hub`),
  tracks: id => req('GET', id ? `/learners/${id}/tracks` : '/tracks'),
  track: (id, tid, role) => req('GET', `/learners/${id}/tracks/${tid}${role ? `?role=${role}` : ''}`),
  joinTrack: (id, tid, b = {}) => req('POST', `/learners/${id}/tracks/${tid}/join`, b),
  focus: id => req('GET', `/learners/${id}/focus`),
  setFocus: (id, skill_id) => req('PUT', `/learners/${id}/focus`, { skill_id: skill_id || null }),
  xp: id => req('GET', `/learners/${id}/xp`),
  notes: sid => req('GET', `/skills/${sid}/notes`),
  videos: (sid, lang) => req('GET', `/skills/${sid}/videos?lang=${lang || 'en'}`),
  sandbox: tid => req('GET', `/tracks/${tid}/sandbox`),
}

// cached meta (skills, roles)
let _meta
export const getMeta = () => (_meta ||= api.meta())
export const skillName = (meta, id) => meta?.skills.find(s => s.id === id)?.name || id
export const roleTitle = (meta, id) => meta?.roles.find(r => r.role_id === id)?.title || id
