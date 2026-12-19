import React, { Component, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Routes, Route, Link, useLocation } from 'react-router-dom'
import { LangCtx, LANG_NAMES, useT } from './i18n'
import { Icon, Logo, ToastProvider, PageSkeleton, Empty } from './ui'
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
    return <Empty icon="alert" title="Something broke"><button className="btn" onClick={() => { this.setState({ err: null }); location.hash = '/' }}>Home</button></Empty>
  }
}

function Shell({ theme, setTheme }) {
  const t = useT(), loc = useLocation()
  const { lang, setLang } = React.useContext(LangCtx)
  const [install, setInstall] = useState(null)
  useEffect(() => { window.scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }) }, [loc.pathname])
  useEffect(() => {
    const h = e => { e.preventDefault(); setInstall(e) }
    addEventListener('beforeinstallprompt', h)
    return () => removeEventListener('beforeinstallprompt', h)
  }, [])
  return (
    <>
      <a href="#main" className="skip" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus() }}>{t('skip')}</a>
      <header className="top">
        <div className="top-in">
          <Link to="/" className="brand" aria-label="ProofPath"><Logo />ProofPath</Link>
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
          <Suspense fallback={<PageSkeleton />}>
            <Routes>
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
              <Route path="*" element={<Empty icon="search" title={t('notFoundPage')}><Link className="btn" to="/">{t('goHome')}</Link></Empty>} />
            </Routes>
          </Suspense>
        </Boundary>
      </main>
      <footer className="foot">
        <div><Link to="/fairness">{t('fairness')}</Link><Link to="/verify">{t('verify')}</Link><Link to="/recruiter">{t('recruiter')}</Link></div>
        <p style={{ marginTop: 10 }}>{t('footer')}</p>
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
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#141A0C' : '#FEFAE0')
  }, [theme])
  return (
    <LangCtx.Provider value={{ lang, setLang }}>
      <ToastProvider>
        <HashRouter><Shell theme={theme} setTheme={setTheme} /></HashRouter>
      </ToastProvider>
    </LangCtx.Provider>
  )
}

createRoot(document.getElementById('root')).render(<App />)
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => navigator.serviceWorker.register('/sw.js'))
