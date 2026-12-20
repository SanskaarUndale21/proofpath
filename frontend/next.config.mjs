import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** @type {import('next').NextConfig} */
const BACKEND = process.env.BACKEND_URL || 'http://127.0.0.1:8000'
const isDev = process.env.NODE_ENV === 'development'

// The repo keeps one .env at the root (shared with the API). Read the two public Supabase values from it when they are
// not already set for the frontend. Only these keys are exposed to the browser; nothing else in .env is read here.
function rootEnv() {
  try {
    const txt = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '.env'), 'utf8')
    const out = {}
    for (const line of txt.split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
      if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
    }
    return out
  } catch { return {} }
}
const R = rootEnv()
const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || R.NEXT_PUBLIC_SUPABASE_URL || R.SUPABASE_URL || '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || R.NEXT_PUBLIC_SUPABASE_ANON_KEY || R.SUPABASE_ANON_KEY || ''
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) console.warn('[proofpath] Supabase URL or anon key missing: email sign-in is off, demo login only.')

// Content Security Policy. Allows what the app really loads: Supabase Auth, MediaPipe (jsDelivr wasm + Google storage
// models), Simli real-time avatar (API + websocket + LiveKit media), YouTube no-cookie embeds, Razorpay checkout,
// Sentry error reports. Inline scripts stay allowed (theme script, Next bootstrap); eval only in dev.
const supaWs = SUPABASE_URL.replace(/^http/, 'ws')
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ''} https://cdn.jsdelivr.net https://checkout.razorpay.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.googleusercontent.com https://i.ytimg.com",
  "font-src 'self' data:",
  "media-src 'self' blob: data: https://*.simli.ai",
  `connect-src 'self' ${SUPABASE_URL} ${supaWs} https://cdn.jsdelivr.net https://storage.googleapis.com https://*.simli.ai wss://*.simli.ai https://*.livekit.cloud wss://*.livekit.cloud https://*.razorpay.com https://*.ingest.sentry.io https://*.ingest.de.sentry.io https://*.ingest.us.sentry.io${isDev ? ' ws://localhost:* http://localhost:*' : ''}`.replace(/\s+/g, ' '),
  "frame-src 'self' https://www.youtube-nocookie.com https://*.razorpay.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  `form-action 'self' ${SUPABASE_URL}`.trim(),
  "frame-ancestors 'none'",
].join('; ')

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), display-capture=(self), fullscreen=(self), geolocation=(), payment=(self "https://checkout.razorpay.com"), usb=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  ...(isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]),
]

export default {
  reactStrictMode: true,
  poweredByHeader: false,
  env: { NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY: SUPABASE_ANON_KEY },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${BACKEND}/api/:path*` }]
  },
}
