// Calls to the backend. Shapes: docs/API.md. Owner: P4.
const BASE = '/api'

export class ApiError extends Error {
  constructor(message, status, offline) { super(message); this.status = status; this.offline = offline }
}

async function req(method, path, body, { timeout = 25000 } = {}) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeout)
  try {
    const res = await fetch(BASE + path, {
      method, signal: ctl.signal,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) {
      let msg = res.statusText
      try { const j = await res.json(); msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail || j) } catch { /* keep statusText */ }
      throw new ApiError(msg, res.status, false)
    }
    return await res.json()
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError(e.name === 'AbortError' ? 'Request timed out' : 'Network error', 0, true)
  } finally { clearTimeout(timer) }
}

export const api = {
  health: () => req('GET', '/health'),
  meta: () => cached('meta', () => req('GET', '/meta')),
  demoLearners: () => req('GET', '/learners/demo'),
  newLearner: b => req('POST', '/learners', b),
  profile: id => req('GET', `/learners/${id}/profile`),
  start: b => req('POST', '/assess/start', b),
  answer: (sid, b) => req('POST', `/assess/${sid}/answer`, b),
  tasks: sid => req('GET', `/assess/${sid}/tasks`),
  task: (sid, b) => req('POST', `/assess/${sid}/task`, b, { timeout: 45000 }),
  finish: sid => req('POST', `/assess/${sid}/finish`),
  gap: (id, role) => req('GET', `/learners/${id}/gap${role ? `?role=${role}` : ''}`),
  roadmap: (id, role) => req('GET', `/learners/${id}/roadmap${role ? `?role=${role}` : ''}`),
  issue: id => req('POST', `/learners/${id}/credential`),
  credentials: id => req('GET', `/learners/${id}/credentials`),
  credential: cid => req('GET', `/credentials/${encodeURIComponent(cid)}`),
  verify: credential => req('POST', '/verify', { credential }),
  issuer: () => cached('issuer', () => req('GET', '/issuer')),
  queries: () => cached('queries', () => req('GET', '/recruiter/queries')),
  search: b => req('POST', '/recruiter/search', b),
  fairness: () => req('GET', '/fairness/report'),
}

// Local session (no login for the demo). Never throws.
export const store = {
  get: k => { try { return JSON.parse(localStorage.getItem('pp_' + k) || 'null') } catch { return null } },
  set: (k, v) => { try { localStorage.setItem('pp_' + k, JSON.stringify(v)) } catch { /* storage full or blocked */ } },
  del: k => { try { localStorage.removeItem('pp_' + k) } catch { /* ignore */ } },
}

// Small in-memory + localStorage cache for data that never changes in a session (saves data on patchy nets).
const mem = {}
async function cached(key, load) {
  if (mem[key]) return mem[key]
  try { mem[key] = await load(); store.set('cache_' + key, mem[key]); return mem[key] }
  catch (e) { const old = store.get('cache_' + key); if (old) return (mem[key] = old); throw e }
}
