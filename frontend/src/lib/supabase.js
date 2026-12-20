'use client'
// Supabase Auth in the browser (email + password). URL and anon key are public by design and come
// from the root .env through next.config.mjs (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY).
// Missing keys: supabase() returns null and the site runs with the demo login only.
import { createClient } from '@supabase/supabase-js'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
let client = null
let warned = false

export const supabaseReady = () => Boolean(URL && KEY)

export function supabase() {
  if (typeof window === 'undefined') return null
  if (!supabaseReady()) {
    if (!warned) { warned = true; console.warn('Supabase keys are missing: email sign-in is off, demo login only.') }
    return null
  }
  if (!client) client = createClient(URL, KEY, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'pp_sb_auth' },
  })
  return client
}

// Where Supabase sends people back after the confirm email and the reset email.
export const callbackUrl = (next = '') => `${window.location.origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ''}`
export const resetUrl = () => `${window.location.origin}/reset-password`

// Supabase error text -> i18n key (the message itself is English only)
export function authErrorKey(e) {
  const m = String(e?.message || e || '').toLowerCase()
  if (m.includes('invalid login')) return 'au.err.invalid'
  if (m.includes('email not confirmed')) return 'au.err.unconfirmed'
  if (m.includes('already registered') || m.includes('already been registered')) return 'au.err.exists'
  if (m.includes('password should') || m.includes('weak')) return 'au.err.weak'
  if (m.includes('rate limit') || m.includes('too many')) return 'au.err.rate'
  if (m.includes('fetch') || m.includes('network')) return 'au.err.network'
  return 'au.err.generic'
}
