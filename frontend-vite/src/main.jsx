import React, { Component, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Routes, Route, Link, NavLink, useLocation } from 'react-router-dom'
import { LangCtx, LANG_NAMES, useT } from './i18n'
import { Icon, Logo, ToastProvider, PageSkeleton, Empty, ThemeCtx } from './ui'
import { MotionRoot, ScrollBar, m, EASE } from './motion'
import './styles.css'
import Home from './pages/Home'

const Onboard = lazy(() => import('./pages/Onboard'))
const Assess = lazy(() => import('./pages/Assess'))
const Results = lazy(() => import('./pages/Results'))
const Roadmap = lazy(() => import('./pages/Roadmap'))
const Credential = lazy(() => import('./pages/Credential'))
const Verify = lazy(() => import('./pages/Verify'))
const Recruiter = lazy(() => import('./pages/Recruiter'))
const Fairness = lazy(() => import('./pages/Fairness'))

const read = (k, d) => { try { return localStorage.getItem(k) || d } catch { return d } }
const write = (k, v) => { try { localStorage.setItem(k, v) } catch { /* ignore */ } }

class Boundary extends Component {
  state = { err: null }
  static getDerivedStateFromError(err) { return { err } }
  render() {
    if (!this.state.err) return this.props.children
    return <div className="wrap page"><Empty icon="alert" title="Something broke"><button className="btn" onClick={() => { this.setState({ err: null }); location.hash = '/' }}>Home</button></Empty></div>
  }
}

function Shell() {
  const t = useT(), loc = useLocation()
  const { lang, setLang } = React.useContext(LangCtx)
  const { theme, setTheme } = React.useContext(ThemeCtx)
  const [install, setInstall] = useState(null)
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  useEffect(() => {
    const h = e => { e.preventDefault(); setInstall(e) }
    addEventListener('beforeinstallprompt', h)
    return () => removeEventListener('beforeinstallprompt', h)
  }, [])
  return (
    <>
      <ScrollBar />
      <a href="#main" className="skip" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus() }}>{t('skip')}</a>
      <header className="top">
        <div className="wrap top-in">
          <Link to="/" className="brand" aria-label="ProofPath"><Logo />ProofPath</Link>
          <nav className="nav" aria-label="Main">
            <NavLink to="/onboard" className={({ isActive }) => (isActive ? 'on' : '')}>{t('learner')}</NavLink>
            <NavLink to="/recruiter" className={({ isActive }) => (isActive ? 'on' : '')}>{t('recruiter')}</NavLink>
            <NavLink to="/verify" className={({ isActive }) => (isActive ? 'on' : '')}>{t('verify')}</NavLink>
            <NavLink to="/fairness" className={({ isActive }) => (isActive ? 'on' : '')}>{t('fairness')}</NavLink>
          </nav>
          {install && <button className="btn sm ghost" onClick={() => { install.prompt(); setInstall(null) }}><Icon n="download" />{t('install')}</button>}
          <div className="seg" role="group" aria-label={t('language')}>
            {Object.keys(LANG_NAMES).map(l => (
              <button key={l} aria-pressed={lang === l} lang={l} onClick={() => setLang(l)} title={LANG_NAMES[l]}>{l === 'en' ? 'EN' : l === 'hi' ? 'हि' : 'ಕ'}</button>
            ))}
          </div>
          <button className="icon-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t('theme')} title={t('theme')}>
            <Icon n={theme === 'dark' ? 'sun' : 'moon'} size={18} />
          </button>
        </div>
      </header>
      <main id="main" tabIndex={-1} style={{ outline: 'none' }}>
        <Boundary key={loc.pathname}>
          <m.div key={loc.pathname} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }}>
            <Suspense fallback={<div className="wrap page"><PageSkeleton /></div>}>
              <Routes location={loc}>
                <Route path="/" element={<Home />} />
                <Route path="/onboard" element={<Onboard />} />
                <Route path="/assess" element={<Assess />} />
                <Route path="/results" element={<Results />} />
                <Route path="/roadmap" element={<Roadmap />} />
                <Route path="/credential" element={<Credential />} />
                <Route path="/verify" element={<Verify />} />
                <Route path="/verify/:cid" element={<Verify />} />
                <Route path="/recruiter" element={<Recruiter />} />
                <Route path="/fairness" element={<Fairness />} />
                <Route path="*" element={<div className="wrap page"><Empty icon="search" title={t('notFoundPage')}><Link className="btn" to="/">{t('goHome')}</Link></Empty></div>} />
              </Routes>
            </Suspense>
          </m.div>
        </Boundary>
      </main>
      <footer className="foot">
        <div className="wrap">
          <div className="big">{t('tagline')}</div>
          <div><Link to="/onboard">{t('learner')}</Link><Link to="/recruiter">{t('recruiter')}</Link><Link to="/verify">{t('verify')}</Link><Link to="/fairness">{t('fairness')}</Link></div>
          <p className="small" style={{ opacity: .7 }}>{t('footer')}</p>
        </div>
      </footer>
    </>
  )
}

function App() {
  const [lang, setLangState] = useState(() => read('pp_lang', 'en'))
  const [theme, setThemeState] = useState(() => read('pp_theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  const setLang = l => { write('pp_lang', l); setLangState(l) }
  const setTheme = v => { write('pp_theme', v); setThemeState(v) }
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#0D1A19' : '#F6F1E4')
  }, [theme])
  return (
    <LangCtx.Provider value={{ lang, setLang }}>
      <ThemeCtx.Provider value={{ theme, setTheme }}>
        <MotionRoot><ToastProvider><HashRouter><Shell /></HashRouter></ToastProvider></MotionRoot>
      </ThemeCtx.Provider>
    </LangCtx.Provider>
  )
}

createRoot(document.getElementById('root')).render(<App />)
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => navigator.serviceWorker.register('/sw.js'))
