'use client'
// Lightweight browser error reporting to Sentry (no SDK, no dependency). Off unless NEXT_PUBLIC_SENTRY_DSN is set.
// Sends uncaught errors and unhandled promise rejections as Sentry envelope events. No user id, no cookies,
// no request bodies; URLs are sent without the query string so tokens and ids in links never leave the device.
const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN || ''
const ENV = process.env.NEXT_PUBLIC_SENTRY_ENV || 'development'
let started = false

function parseDsn(dsn) {
  const m = /^(https?):\/\/([^@]+)@([^/]+)\/(.+)$/.exec(dsn || '')
  if (!m) return null
  return { key: m[2], url: `${m[1]}://${m[3]}/api/${m[4]}/envelope/?sentry_key=${m[2]}&sentry_version=7` }
}

const clean = u => String(u || '').split('?')[0].split('#')[0]

function frames(stack) {
  return String(stack || '').split('\n').slice(0, 30).map(l => {
    const m = /(?:at\s+)?(?:(.*?)\s+\()?((?:https?|webpack|file):[^)\s]+?):(\d+):(\d+)\)?$/.exec(l.trim())
    return m ? { function: m[1] || '?', filename: clean(m[2]), lineno: +m[3], colno: +m[4], in_app: true } : null
  }).filter(Boolean).reverse()
}

function send(cfg, err, kind) {
  try {
    const id = crypto.randomUUID().replace(/-/g, '')
    const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : JSON.stringify(err ?? 'unknown'))
    const event = {
      event_id: id, timestamp: Date.now() / 1000, platform: 'javascript', level: 'error', environment: ENV,
      tags: { kind, lang: document.documentElement.lang || 'en' },
      request: { url: clean(location.href) },
      exception: { values: [{ type: e.name || 'Error', value: String(e.message || '').slice(0, 500), stacktrace: { frames: frames(e.stack) } }] },
    }
    const body = JSON.stringify({ event_id: id, sent_at: new Date().toISOString() }) + '\n' +
      JSON.stringify({ type: 'event' }) + '\n' + JSON.stringify(event)
    fetch(cfg.url, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }).catch(() => {})
  } catch { /* reporting never breaks the page */ }
}

export function initSentry() {
  if (started || typeof window === 'undefined') return
  started = true
  const cfg = parseDsn(DSN)
  if (!cfg) return
  let sent = 0
  const go = (err, kind) => { if (sent++ < 20) send(cfg, err, kind) }   // cap per page load
  window.addEventListener('error', e => go(e.error || e.message, 'error'))
  window.addEventListener('unhandledrejection', e => go(e.reason, 'promise'))
}
