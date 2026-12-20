'use client'
// Offline safe integrity event queue. Every event goes to localStorage first, so a closed tab or a dead network never
// loses it. Pending events are sealed into batches with a fixed batch id; a batch is retried with the SAME id until the
// server answers, so a retry can never store an event twice (the server is idempotent by batch id and event id).
// Batches recorded while offline are sent on reconnect; the server marks them late instead of trusting them less.
import { integ } from '@/lib/api_integrity'

const KEY = 'pp_integ_q_v1'
const MAX_BATCH = 60
let flushing = false, timer = null, wired = false

const rid = () => (globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2))).replace(/-/g, '').slice(0, 20)

function read() { try { return JSON.parse(localStorage.getItem(KEY) || '{"open":{},"batches":[]}') } catch { return { open: {}, batches: [] } } }
function write(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)) }
  catch { // storage full: keep only the newest batches; never throw inside an assessment
    s.batches = s.batches.slice(-20); try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* give up quietly */ }
  }
}

// Add one event to a session. meta: {kind, session_id, mode, started_at}
export function push(meta, ev) {
  const s = read(), k = meta.kind + ':' + meta.session_id
  const o = s.open[k] || (s.open[k] = { ...meta, events: [] })
  o.events.push({ id: rid().slice(0, 12), ...ev })
  if (o.events.length >= MAX_BATCH) seal(s, k)
  write(s)
  schedule(1500)
}

function seal(s, k) {
  const o = s.open[k]
  if (!o || !o.events.length) return
  s.batches.push({ kind: o.kind, session_id: o.session_id, mode: o.mode, started_at: o.started_at, batch_id: rid(), events: o.events })
  o.events = []
}

export function sealAll() {
  const s = read()
  for (const k of Object.keys(s.open)) { seal(s, k); if (!s.open[k].events.length) delete s.open[k] }
  write(s)
}

export async function flush() {
  if (flushing || typeof navigator === 'undefined' || !navigator.onLine) return false
  flushing = true
  try {
    sealAll()
    for (;;) {
      const s = read(), b = s.batches[0]
      if (!b) return true
      try { await integ.post(b) }
      catch (e) {
        // network or server busy: keep the batch (same id) for later. Refused (bad id, not yours): drop it.
        if (!e.status || e.status >= 500 || e.status === 429 || e.status === 401) return false
      }
      const s2 = read(); s2.batches = s2.batches.filter(x => x.batch_id !== b.batch_id); write(s2)
    }
  } finally { flushing = false }
}

function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => { flush() }, ms) }

export function pending() { const s = read(); return s.batches.reduce((n, b) => n + b.events.length, 0) + Object.values(s.open).reduce((n, o) => n + o.events.length, 0) }

// Wire once per page: flush on reconnect, every 20 s, and when the page is hidden or closed.
export function wire() {
  if (wired || typeof window === 'undefined') return
  wired = true
  window.addEventListener('online', () => schedule(300))
  document.addEventListener('visibilitychange', () => { if (document.hidden) { sealAll(); flush() } })
  window.addEventListener('pagehide', () => { sealAll(); flush() })
  setInterval(() => { if (read().batches.length || pending()) flush() }, 20000)
  schedule(500)   // anything left over from an earlier visit
}
