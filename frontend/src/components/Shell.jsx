'use client'
// App shell: providers + top nav that changes with the signed-in role.
import { Suspense, useContext, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LangCtx, useT } from '@/lib/i18n'
import { AuthProvider, useAuth } from '@/lib/auth'

export const Mark = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="var(--ac)" />
    <path d="M7 22 C11 22 12 10 16 10 C20 10 21 22 25 22" fill="none" stroke="var(--onac)" strokeWidth="3" strokeLinecap="round" />
    <circle cx="23.5" cy="9" r="3" fill="var(--gold)" /></svg>
)

function ThemeBtn() {
  const [th, setTh] = useState('light')
  useEffect(() => setTh(document.documentElement.dataset.theme || 'light'), [])
  const flip = () => { const n = th === 'dark' ? 'light' : 'dark'; setTh(n); document.documentElement.dataset.theme = n; localStorage.setItem('pp_theme', n) }
  return (
    <button className="themebtn" onClick={flip} aria-label={th === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
      {th === 'dark'
        ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
        : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>}
    </button>
  )
}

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
      <Link href="/" className="logo" aria-label="ProofPath home"><Mark /><span>ProofPath</span></Link>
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
        <ThemeBtn />
        {user && <button className="btn ghost sm" onClick={() => { signOut(); router.push('/') }}>{t('logout')}</button>}
      </div>
    </nav>
  )
}

const useLangCtx = () => useContext(LangCtx)

function Main({ children }) {
  const path = usePathname()
  return <main className={path === '/' ? 'home' : ''}>{children}</main>
}

export default function Shell({ children }) {
  const [lang, setLangState] = useState('en')
  useEffect(() => {
    const l = localStorage.getItem('pp_lang'); if (l) { setLangState(l); document.documentElement.lang = l }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { threshold: .12 })
    const scan = () => document.querySelectorAll('.rv:not(.in)').forEach(n => io.observe(n))
    scan(); const mo = new MutationObserver(scan); mo.observe(document.body, { childList: true, subtree: true })
    if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register('/sw.js').catch(() => {})
    return () => { io.disconnect(); mo.disconnect() }
  }, [])
  const setLang = l => { localStorage.setItem('pp_lang', l); setLangState(l); document.documentElement.lang = l }
  return (
    <LangCtx.Provider value={{ lang, setLang }}>
      <AuthProvider>
        <Nav />
        <Main><Suspense fallback={<p className="muted">Loading...</p>}>{children}</Suspense></Main>
      </AuthProvider>
    </LangCtx.Provider>
  )
}
