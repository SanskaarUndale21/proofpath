'use client'
// Who is signed in. Two ways in, one user object:
//   - Supabase Auth (email + password): the Supabase access token is the API bearer (refreshed by supabase-js).
//     A new Supabase user has no app account yet: session().needs_onboarding sends them to /onboarding.
//   - Demo login (seeded demo accounts, handle + PIN): an opaque token kept in localStorage 'pp_token'.
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api, setTokenSource, store } from './api'
import { account } from './api_account'
import { supabase } from './supabase'

const AuthCtx = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const [pending, setPending] = useState(null)   // Supabase identity that still needs onboarding: { email, name, provider }
  const sbRef = useRef(null)

  async function loadFromBearer() {
    const s = await account.session()
    if (s.needs_onboarding) { setPending(s.identity); setUser(null); store.del('user'); return { needsOnboarding: true } }
    setPending(null)
    const full = await api.me().catch(() => s.user)
    store.set('user', full); setUser(full)
    return { user: full }
  }

  useEffect(() => {
    const sb = supabase()
    sbRef.current = sb
    let off = () => {}
    if (sb) {
      setTokenSource(async () => {
        if (store.get('auth') !== 'supabase') return null
        const { data } = await sb.auth.getSession()
        return data?.session?.access_token || null
      })
      const { data } = sb.auth.onAuthStateChange((event, session) => {
        if (session?.access_token && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION')) {
          store.set('auth', 'supabase'); store.set('token', session.access_token)
        }
        if (event === 'SIGNED_OUT' && store.get('auth') === 'supabase') {
          store.del('token'); store.del('user'); store.del('auth'); setUser(null); setPending(null)
        }
      })
      off = () => data?.subscription?.unsubscribe()
    }
    ;(async () => {
      try {
        if (sb) {
          const { data } = await sb.auth.getSession()
          if (data?.session) { store.set('auth', 'supabase'); store.set('token', data.session.access_token) }
          else if (store.get('auth') === 'supabase') { store.del('token'); store.del('auth'); store.del('user') }
        }
        if (!store.get('token')) return
        setUser(store.get('user'))
        await loadFromBearer()
      } catch {
        store.del('token'); store.del('user'); store.del('auth'); setUser(null)
      } finally { setReady(true) }
    })()
    return off
  }, [])

  // demo login (handle + PIN) or a finished onboarding
  const signIn = async (token, u) => {
    if (token) { store.set('token', token); store.set('auth', 'demo') }
    const full = await api.me().catch(() => u)
    store.set('user', full); setUser(full); setPending(null)
    return full
  }
  // after Google / email sign-in or the email link: returns { user } or { needsOnboarding }
  const syncSupabase = async () => {
    const sb = sbRef.current || supabase()
    const { data } = sb ? await sb.auth.getSession() : { data: null }
    if (!data?.session) return { none: true }
    store.set('auth', 'supabase'); store.set('token', data.session.access_token)
    return loadFromBearer()
  }
  const signOut = async () => {
    const kind = store.get('auth')
    if (kind !== 'supabase') account.logout().catch(() => {})
    store.del('token'); store.del('user'); store.del('auth'); setUser(null); setPending(null)
    if (kind === 'supabase') await (sbRef.current || supabase())?.auth.signOut().catch(() => {})
  }
  const refresh = async () => { const u = await api.me(); store.set('user', u); setUser(u); return u }
  return <AuthCtx.Provider value={{ user, ready, pending, signIn, signOut, refresh, syncSupabase }}>{children}</AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)

// Where each role lands after sign in (admin: ops console).
export const homeFor = role => (role === 'recruiter' ? '/r' : role === 'admin' ? '/admin' : '/l')

export function Guard({ role, children }) {
  const { user, ready, pending } = useAuth()
  const router = useRouter()
  const [mounted, setMounted] = useState(false)  // first client render must match the server (skeleton)
  useEffect(() => setMounted(true), [])
  const wrong = ready && (!user || (role && user.role !== role))
  useEffect(() => {
    if (!wrong) return
    if (!user && pending) router.replace('/onboarding')
    else if (!user) router.replace(`/login?as=${role}`)
    else router.replace(homeFor(user.role))
  }, [wrong])
  if (!mounted || !ready || wrong) return <div className="skel" style={{ height: 160, borderRadius: 14 }} />
  return children
}
