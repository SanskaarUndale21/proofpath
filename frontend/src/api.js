// Calls to the backend. Shapes: docs/API.md. Owner: P4.
const BASE = '/api'

async function req(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw new Error((await res.text()) || res.statusText)
  return res.json()
}

export const api = {
  health: () => req('GET', '/health'),
  meta: () => req('GET', '/meta'),
  demoLearners: () => req('GET', '/learners/demo'),
  newLearner: b => req('POST', '/learners', b),
  profile: id => req('GET', `/learners/${id}/profile`),
  start: b => req('POST', '/assess/start', b),
  answer: (sid, b) => req('POST', `/assess/${sid}/answer`, b),
  tasks: sid => req('GET', `/assess/${sid}/tasks`),
  task: (sid, b) => req('POST', `/assess/${sid}/task`, b),
  finish: sid => req('POST', `/assess/${sid}/finish`),
  gap: (id, role) => req('GET', `/learners/${id}/gap${role ? `?role=${role}` : ''}`),
  roadmap: (id, role) => req('GET', `/learners/${id}/roadmap${role ? `?role=${role}` : ''}`),
  issue: id => req('POST', `/learners/${id}/credential`),
  credentials: id => req('GET', `/learners/${id}/credentials`),
  credential: cid => req('GET', `/credentials/${encodeURIComponent(cid)}`),
  verify: credential => req('POST', '/verify', { credential }),
  issuer: () => req('GET', '/issuer'),
  queries: () => req('GET', '/recruiter/queries'),
  search: b => req('POST', '/recruiter/search', b),
  fairness: () => req('GET', '/fairness/report'),
}

// Local session (no login for the demo)
export const store = {
  get: k => JSON.parse(localStorage.getItem('pp_' + k) || 'null'),
  set: (k, v) => localStorage.setItem('pp_' + k, JSON.stringify(v)),
}
