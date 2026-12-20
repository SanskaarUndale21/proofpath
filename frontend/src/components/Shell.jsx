'use client'
// App shell. Public pages: top nav. Signed-in app: top bar + bottom tabs (left rail on desktop).
// Full-screen flows (challenge, interview, lesson, lab) hide navigation.
import { Suspense, useContext, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LangCtx, useT } from '@/lib/i18n'
import { AuthProvider, useAuth } from '@/lib/auth'
import { Icon, Logo, Mark, ThemeToggle, UIProvider } from './ui'
import Guide from './Guide'
import SkillSheet from './SkillSheet'

const LEARNER_TABS = [['/l', 'home', 'tHome'], ['/l/path', 'path', 'tPath'], ['/l/prove', 'bolt', 'tProve'], ['/l/feed', 'brief', 'tJobs'], ['/l/proof', 'shield', 'tProof'], ['/l/me', 'user', 'tMe']]
const RECRUITER_TABS = [['/r/feed', 'brief', 'tJobs'], ['/r/jobs', 'list', 'tPosts'], ['/r', 'search', 'tSearch'], ['/r/pipeline', 'cols', 'tPipeline'], ['/verify', 'check', 'tVerify'], ['/r/me', 'user', 'tAccount']]
const IMMERSIVE = ['/l/challenge', '/l/interview', '/l/lesson', '/l/learn']

function LangPick() {
  const { lang, setLang } = useContext(LangCtx)
  const t = useT()
  return (
    <select className="langpick" value={lang} onChange={e => setLang(e.target.value)} aria-label={t('c.language')} title={t('c.language')}>
      <option value="en">EN</option><option value="hi">हि</option><option value="kn">ಕ</option>
    </select>
  )
}

function PublicNav() {
  const t = useT()
  const { user } = useAuth()
  const path = usePathname()
  const L = (href, label) => <Link href={href} className={path === href ? 'on' : ''}>{label}</Link>
  return (
    <nav className="nav">
      <Link href="/" aria-label={t('shell.home')}><Logo /></Link>
      <div className="links" style={{ flexWrap: 'nowrap', gap: 4 }}>
        <span className="hide-sm">{L('/verify', t('verifyCred'))}</span><span className="hide-sm">{L('/fairness', t('fairness'))}</span>
        {user ? <Link className="btn sm" href={user.role === 'recruiter' ? '/r' : '/l'}>{t('dashboard')}</Link> : L('/login', t('login'))}
        <LangPick /><ThemeToggle />
      </div>
    </nav>
  )
}

function TabBar({ tabs }) {
  const t = useT()
  const path = usePathname()
  const active = href => href === '/l' || href === '/r' ? path === href : (path === href || path.startsWith(href + '/'))
  return (
    <nav className="tabbar" aria-label={t('shell.main')}>
      <Link href="/" className="rail-logo" aria-label="ProofPath"><Mark size={30} /></Link>
      {tabs.map(([href, icon, key]) => (
        <Link key={href} href={href} className={'tab' + (active(href) ? ' on' : '')} aria-current={active(href) ? 'page' : undefined}>
          <Icon n={icon} /><span>{t(key)}</span>
        </Link>
      ))}
    </nav>
  )
}

function AppFrame({ children }) {
  const t = useT()
  const { user, ready } = useAuth()
  const path = usePathname()
  const app = path.startsWith('/l/') || path === '/l' || path.startsWith('/r/') || path === '/r' ||
    (user && (path === '/verify' || path === '/fairness'))
  const immersive = IMMERSIVE.some(p => path.startsWith(p))
  if (!app) return <><PublicNav /><main>{children}</main></>
  if (immersive) return <main className="immersive">{children}</main>
  const tabs = user?.role === 'recruiter' ? RECRUITER_TABS : LEARNER_TABS
  return (
    <div className="app">
      {ready && user && <TabBar tabs={tabs} />}
      <div className="app-main">
        <header className="appbar">
          <Link href={user?.role === 'recruiter' ? '/r' : '/l'} className="appbar-logo" aria-label={t('shell.home')}><Logo small /></Link>
          {user?.org && <span className="muted hide-sm">{user.org}</span>}
          <span style={{ marginLeft: 'auto' }} />
          {user && <Guide role={user.role} />}
          <LangPick /><ThemeToggle />
        </header>
        <main className="app-body">{children}</main>
      </div>
    </div>
  )
}

function Skills({ children }) {
  const { user } = useAuth()
  return <UIProvider renderSkill={user?.learner_id ? (sid, close) => <SkillSheet sid={sid} onClose={close} /> : null}>{children}</UIProvider>
}

export default function Shell({ children }) {
  const [lang, setLangState] = useState('en')
  useEffect(() => {
    const l = localStorage.getItem('pp_lang'); if (l) { setLangState(l); document.documentElement.lang = l }
    if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register('/sw.js').catch(() => {})
  }, [])
  const setLang = l => { localStorage.setItem('pp_lang', l); setLangState(l); document.documentElement.lang = l }
  return (
    <LangCtx.Provider value={{ lang, setLang }}>
      <AuthProvider>
        <Skills>
          <AppFrame><Suspense fallback={null}>{children}</Suspense></AppFrame>
        </Skills>
      </AuthProvider>
    </LangCtx.Provider>
  )
}
