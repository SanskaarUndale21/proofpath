// Offline support for low-end phones on flaky data.
// Pages: network first, fall back to the last copy. Build assets: cache first (they are hashed).
// API reads (home, skill, profile, graph, credentials, meta): network first, last copy offline.
const CACHE = 'proofpath-v2'
const API_READ = /^\/api\/(meta|learners\/[^/]+(\/(home|profile|graph|roadmap|gap|credentials|skills\/[^/]+))?|credentials\/[^/]+)$/

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
))

const put = (req, res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)) } return res }
const networkFirst = req => fetch(req).then(res => put(req, res)).catch(() => caches.match(req, { ignoreVary: true }).then(hit => hit || Response.error()))

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin) return
  if (url.pathname.startsWith('/_next/static/')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => put(req, res))))
  } else if (url.pathname.startsWith('/api/')) {
    if (API_READ.test(url.pathname)) e.respondWith(networkFirst(req))
  } else if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => put(req, res)).catch(() => caches.match(req).then(hit => hit || caches.match('/l'))))
  }
})
