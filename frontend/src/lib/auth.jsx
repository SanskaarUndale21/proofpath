'use client'
import { createContext, useContext, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api, store } from './api'

const AuthCtx = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!store.get('token')) { setReady(true); return }
    setUser(store.get('user'))
    api.me().then(u => { setUser(u); store.set('user', u) })
      .catch(() => { store.del('token'); store.del('user'); setUser(null) })
      .finally(() => setReady(true))
  }, [])
  const signIn = async (token, u) => {
    store.set('token', token)
    const full = await api.me().catch(() => u)
    store.set('user', full); setUser(full)
    return full
  }
  const signOut = () => { store.del('token'); store.del('user'); setUser(null) }
  const refresh = async () => { const u = await api.me(); store.set('user', u); setUser(u); return u }
  return <AuthCtx.Provider value={{ user, ready, signIn, signOut, refresh }}>{children}</AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)

// Where each role lands after sign in (admin: ops console).
export const homeFor = role => (role === 'recruiter' ? '/r' : role === 'admin' ? '/admin' : '/l')

export function Guard({ role, children }) {
  const { user, ready } = useAuth()
  const router = useRouter()
  const [mounted, setMounted] = useState(false)  // first client render must match the server (skeleton)
  useEffect(() => setMounted(true), [])
  const wrong = ready && (!user || (role && user.role !== role))
  useEffect(() => {
    if (!wrong) return
    if (!user) router.replace(`/login?as=${role}`)
    else router.replace(homeFor(user.role))
  }, [wrong])
  if (!mounted || !ready || wrong) return <div className="skel" style={{ height: 160, borderRadius: 14 }} />
  return children
}
