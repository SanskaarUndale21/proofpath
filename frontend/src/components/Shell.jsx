'use client'
// App shell: providers + top nav that changes with the signed-in role.
import { Suspense, useContext, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LangCtx, useT } from '@/lib/i18n'
import { AuthProvider, useAuth } from '@/lib/auth'

function Nav() {
  const t = useT()
  const { user, signOut } = useAuth()
  const path = usePathname()
  const router = useRouter()
  const { lang, setLang } = useLangCtx()
  const L = (href, label, cls = '') =>
    <Link href={href} className={(path === href ? 'on ' : '') + cls}>{label}</Link>
  return (
    <nav className="nav">
      <Link href="/" className="logo"><i />ProofPath</Link>
      <div className="links">
        {user?.role === 'learner' && <>
          {L('/l', t('dashboard'))}{L('/l/challenge', t('challenge'), 'hide-sm')}{L('/l/interview', t('interview'), 'hide-sm')}
          {L('/l/learn', t('learn'), 'hide-sm')}{L('/l/map', t('map'), 'hide-sm')}{L('/l/credential', t('credential'), 'hide-sm')}
        </>}
        {user?.role === 'recruiter' && <>{L('/r', t('candidates'))}{L('/fairness', t('fairness'), 'hide-sm')}</>}
        {!user && <>{L('/verify', t('verifyCred'), 'hide-sm')}{L('/fairness', t('fairness'), 'hide-sm')}{L('/login', t('login'))}</>}
        <select value={lang} onChange={e => setLang(e.target.value)} aria-label="Language">
          <option value="en">EN</option><option value="hi">हि</option><option value="kn">ಕ</option>
        </select>
        {user && <button className="btn ghost sm" onClick={() => { signOut(); router.push('/') }}>{t('logout')}</button>}
      </div>
    </nav>
  )
}

const useLangCtx = () => useContext(LangCtx)

export default function Shell({ children }) {
  const [lang, setLangState] = useState('en')
  useEffect(() => {
    const l = localStorage.getItem('pp_lang'); if (l) setLangState(l)
    if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register('/sw.js').catch(() => {})
  }, [])
  const setLang = l => { localStorage.setItem('pp_lang', l); setLangState(l); document.documentElement.lang = l }
  return (
    <LangCtx.Provider value={{ lang, setLang }}>
      <AuthProvider>
        <Nav />
        <main><Suspense fallback={<p className="muted">Loading...</p>}>{children}</Suspense></main>
      </AuthProvider>
    </LangCtx.Provider>
  )
}
