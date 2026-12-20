'use client'
// App shell. Public pages: top nav. Signed-in app: top bar + bottom tabs (left rail on desktop).
// Full-screen flows (challenge, interview, lesson, lab) hide navigation.
import { Suspense, useContext, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LangCtx, useT } from '@/lib/i18n'
import { AuthProvider, homeFor, useAuth } from '@/lib/auth'
import { trackPage } from '@/lib/api_ops'
import { initSentry } from '@/lib/sentry'
import { Icon, Logo, Mark, ThemeToggle, UIProvider } from './ui'
import Guide from './Guide'
import LegalFooter from './legal/LegalFooter'
import SkillSheet from './SkillSheet'
import NotifBell from './recruit/team/NotifBell'
import { useHireMe } from '@/lib/api_hire'

const LEARNER_TABS = [['/l', 'home', 'tHome'], ['/l/path', 'path', 'tPath'], ['/l/prove', 'bolt', 'tProve'], ['/l/feed', 'people', 'sf.navFeed'], ['/l/proof', 'shield', 'tProof'], ['/l/me', 'user', 'tMe']]
// Recruiter tabs come from /api/hire/me (by org kind: employer or institution). Fallback until it answers: employer tabs.
const RECRUITER_TABS = [['/r', 'home', 'r.tab.home'], ['/r/jobs', 'brief', 'r.tab.jobs'], ['/r/talent', 'search', 'r.tab.talent'], ['/r/insights', 'cols', 'r.tab.insights'], ['/r/feed', 'people', 'r.tab.feed'], ['/r/me', 'user', 'r.tab.account']]
const hireTabs = me => me?.tabs?.length ? me.tabs.map(x => [x.href, x.icon, 'r.tab.' + x.key]) : null
const IMMERSIVE = ['/l/challenge', '/l/interview', '/l/lesson', '/l/learn', '/l/read', '/l/watch']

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
        {user ? <Link className="btn sm" href={homeFor(user.role)}>{t('dashboard')}</Link> : L('/login', t('login'))}
        <LangPick /><ThemeToggle />
      </div>
    </nav>
  )
}

function TabBar({ tabs }) {
  const t = useT()
  const path = usePathname()
  // the most specific tab wins (so /r/campus/drives lights Drives, not Students)
  // a job's workspace and its applicants belong to the Jobs tab
  const p = /^\/r\/(job|applicant)(\/|$)/.test(path) ? '/r/jobs/x' : path
  const best = tabs.map(x => x[0]).filter(h => h === p || (h !== '/l' && h !== '/r' && p.startsWith(h + '/'))).sort((a, b) => b.length - a.length)[0]
  const active = href => href === best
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
  const me = useHireMe(user?.role === 'recruiter' ? user.id || user.handle : null)
  const app = path.startsWith('/l/') || path === '/l' || path.startsWith('/r/') || path === '/r' ||
    (user && (path === '/verify' || path === '/fairness'))
  const immersive = IMMERSIVE.some(p => path.startsWith(p))
  if (!app) return <><PublicNav /><main>{children}<LegalFooter /></main></>
  if (immersive) return <main className="immersive">{children}</main>
  const rec = user?.role === 'recruiter'
  const tabs = rec ? (hireTabs(me) || RECRUITER_TABS) : LEARNER_TABS
  return (
    <div className="app">
      {ready && user && <TabBar tabs={tabs} />}
      <div className="app-main">
        <header className="appbar">
          <Link href={user?.role === 'recruiter' ? '/r' : '/l'} className="appbar-logo" aria-label={t('shell.home')}><Logo small /></Link>
          {(me?.org_name || user?.org) && <span className="muted hide-sm">{rec ? me?.org_name || user.org : user.org}</span>}
          <span style={{ marginLeft: 'auto' }} />
          {rec && <span className="rk-bell"><NotifBell /></span>}
          {user && <Guide role={user.role} />}
          <LangPick /><ThemeToggle />
        </header>
        <main className="app-body">{children}<LegalFooter /></main>
      </div>
    </div>
  )
}

// First-party page views (no cookies, DNT respected) and browser error reporting when a Sentry DSN is set.
function Observe() {
  const path = usePathname()
  useEffect(() => { initSentry() }, [])
  useEffect(() => { if (path) trackPage(path) }, [path])
  return null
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
          <Observe />
          <AppFrame><Suspense fallback={null}>{children}</Suspense></AppFrame>
        </Skills>
      </AuthProvider>
    </LangCtx.Provider>
  )
}
