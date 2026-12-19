// Shared UI kit. Inline SVG only (no icon library, no images). Owner: P4.
import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { useT } from './i18n'

const P = {
  check: 'M20 6 9 17l-5-5', x: 'M18 6 6 18M6 6l12 12', arrow: 'M5 12h14M13 6l6 6-6 6', chev: 'm6 9 6 6 6-6',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  search: 'm21 21-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4',
  scale: 'M12 3v18M5 7h14M5 7l-3 8a4 4 0 0 0 6 0L5 7zM19 7l-3 8a4 4 0 0 0 6 0l-3-8z',
  phone: 'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2',
  lock: 'M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5z',
  mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM19 11a7 7 0 0 1-14 0M12 18v4',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14', upload: 'M12 15V3M7 8l5-5 5 5M5 21h14',
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
  share: 'M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v14',
  print: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  wifi: 'M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01M2 9a15 15 0 0 1 20 0',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5V21h16',
  flag: 'M4 22V4M4 4h13l-2 4 2 4H4',
  trend: 'M22 7 13.5 15.5 8.5 10.5 2 17M16 7h6v6',
  eye: 'M2 12s4-8 10-8 10 8 10 8-4 8-10 8S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  award: 'M12 15a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM8.2 13.9 7 23l5-3 5 3-1.2-9.1',
  home: 'M3 11 12 3l9 8M5 10v10h14V10', refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  chain: 'M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8',
  sparkles: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9z',
  layers: 'M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  zap: 'M13 2 3 14h9l-1 8 10-12h-9z',
  globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6',
}
export const ThemeCtx = createContext({ theme: 'light', setTheme: () => {} })
export function Icon({ n, size, className, ...rest }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      width={size} height={size} className={className} aria-hidden="true" focusable="false" {...rest}><path d={P[n]} /></svg>
  )
}

export function Logo({ className = 'logo' }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#14625F" />
      <path d="M7 22c4 0 5-12 9-12s4 12 9 12" fill="none" stroke="#F6F1E4" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="25" cy="22" r="3" fill="#E9A23B" />
    </svg>
  )
}

export function LevelPill({ level, size }) {
  return <span className={`lvl l${level} ${size || ''}`} aria-label={`Level ${level}`}>{level}</span>
}

export function Meter({ level, need }) {
  return (
    <div className="meter" role="img" aria-label={`Level ${level} of 4${need != null ? `, needed ${need}` : ''}`}>
      {[1, 2, 3, 4].map(i => <i key={i} className={(i <= level ? 'on ' : '') + (need === i ? 'need' : '')} />)}
    </div>
  )
}

export function Ring({ pct, size = 150, label }) {
  const r = 54, c = 2 * Math.PI * r
  const [v, setV] = useState(0)
  useEffect(() => { const id = requestAnimationFrame(() => setV(pct)); return () => cancelAnimationFrame(id) }, [pct])
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`${pct}%`}>
      <svg viewBox="0 0 132 132"><circle className="bg" cx="66" cy="66" r={r} /><circle className="fg" cx="66" cy="66" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} /></svg>
      <b><span>{pct}%<small>{label}</small></span></b>
    </div>
  )
}

export function ScoreRing({ pct }) {
  const r = 24, c = 2 * Math.PI * r
  const [v, setV] = useState(0)
  useEffect(() => { const id = requestAnimationFrame(() => setV(pct)); return () => cancelAnimationFrame(id) }, [pct])
  return (
    <div className="score-ring" role="img" aria-label={`${pct}%`}>
      <svg viewBox="0 0 56 56"><circle className="bg" cx="28" cy="28" r={r} /><circle className="fg" cx="28" cy="28" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} /></svg>
      <b>{pct}%</b>
    </div>
  )
}

export function Spark({ values, label }) {
  if (!values || values.length < 2) return null
  const w = 240, h = 56, pad = 6
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1
  const pts = values.map((v, i) => [pad + (i * (w - 2 * pad)) / (values.length - 1), h - pad - ((v - min) / span) * (h - 2 * pad)])
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('')
  const last = pts[pts.length - 1]
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <path className="area" d={`${d}L${last[0]} ${h}L${pts[0][0]} ${h}Z`} /><path className="line" d={d} />
      <circle cx={last[0]} cy={last[1]} r="5" />
    </svg>
  )
}

export function Spinner() { return <span className="spin" role="status" aria-label="loading" /> }

export function Skeleton({ h = 20, w = '100%', style }) { return <div className="skel" style={{ height: h, width: w, ...style }} /> }
export function PageSkeleton() {
  return <div className="stack" aria-busy="true"><Skeleton h={40} w="70%" /><Skeleton h={18} w="90%" /><Skeleton h={120} /><Skeleton h={120} /></div>
}

export function ErrorBox({ error, onRetry }) {
  const t = useT()
  return (
    <div className="card stack" role="alert">
      <div className="err-box"><Icon n="alert" /><div><b>{t('error')}</b><div>{t('errorD')}</div>
        {error?.message && <div className="tiny mono" style={{ marginTop: 6, opacity: .8 }}>{String(error.message).slice(0, 160)}</div>}</div></div>
      {onRetry && <button className="btn ghost" onClick={onRetry}><Icon n="refresh" />{t('retry')}</button>}
    </div>
  )
}

export function Empty({ icon = 'target', title, text, children }) {
  return <div className="card empty"><Icon n={icon} /><h2>{title}</h2>{text && <p>{text}</p>}{children}</div>
}

// useAsync: load data, expose loading/error/reload.
export function useAsync(fn, deps = []) {
  const [s, setS] = useState({ data: null, error: null, loading: true })
  const run = useCallback(() => {
    let live = true
    setS(x => ({ ...x, loading: true, error: null }))
    Promise.resolve().then(fn).then(data => live && setS({ data, error: null, loading: false }), error => live && setS({ data: null, error, loading: false }))
    return () => { live = false }
  }, deps) // eslint-disable-line
  useEffect(run, [run])
  return { ...s, reload: run }
}

// Toast
const ToastCtx = createContext(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }) {
  const [msg, setMsg] = useState(null), timer = useRef()
  const show = useCallback(m => { setMsg(m); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(null), 2200) }, [])
  return <ToastCtx.Provider value={show}>{children}{msg && <div className="toast" role="status">{msg}</div>}</ToastCtx.Provider>
}

export const initials = s => (s || '?').trim().slice(0, 1).toUpperCase()
export const lvlKey = n => `lvl${Math.max(0, Math.min(4, n | 0))}`

// Online status
export function useOnline() {
  const [on, setOn] = useState(navigator.onLine)
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false)
    addEventListener('online', a); addEventListener('offline', b)
    return () => { removeEventListener('online', a); removeEventListener('offline', b) }
  }, [])
  return on
}
