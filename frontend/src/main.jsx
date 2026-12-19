import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Routes, Route, Link } from 'react-router-dom'
import { LangCtx } from './i18n'
import './styles.css'
import Home from './pages/Home'
import Onboard from './pages/Onboard'
import Assess from './pages/Assess'
import Results from './pages/Results'
import Roadmap from './pages/Roadmap'
import Credential from './pages/Credential'
import Verify from './pages/Verify'
import Recruiter from './pages/Recruiter'
import Fairness from './pages/Fairness'

function App() {
  const [lang, setLangState] = useState(localStorage.getItem('pp_lang') || 'en')
  const setLang = l => { localStorage.setItem('pp_lang', l); setLangState(l) }
  return (
    <LangCtx.Provider value={{ lang, setLang }}>
      <HashRouter>
        <header className="top">
          <Link to="/" className="brand">ProofPath</Link>
          <select value={lang} onChange={e => setLang(e.target.value)} aria-label="Language">
            <option value="en">English</option>
            <option value="hi">हिन्दी</option>
            <option value="kn">ಕನ್ನಡ</option>
          </select>
        </header>
        <main>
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
          </Routes>
        </main>
      </HashRouter>
    </LangCtx.Provider>
  )
}

createRoot(document.getElementById('root')).render(<App />)
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js')
