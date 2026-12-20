'use client'
// Shared app UI: icons, bottom sheet, toast, skill chip, level dots, skeleton, empty state, UI context.
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'

import { BriefcaseBusiness, ListChecks, Scale, House, Route, Zap, ShieldCheck, UserRound, Search, Columns3, CircleCheck, X, ArrowRight, Flame, Play, Mic, MicOff, BookOpen, FlaskConical,
  Share2, Sun, Moon, Eye, ScanFace, MonitorX, ClipboardX, Users, Maximize, CircleAlert, Star, TrendingUp, Check, ChevronLeft, CircleHelp, Download, RotateCcw, Keyboard, Send, SkipForward, PhoneOff, Captions, Video, VideoOff, Volume2, VolumeX, Lock,
  CodeXml, Cpu, Sigma, Brain, Landmark, HeartPulse, Trophy, Target, Sparkles, FileText, MonitorPlay, Boxes, Printer, ChevronRight, Award, Compass, Clock, Gem, Layers } from 'lucide-react'

const ICONS = { home: House, path: Route, bolt: Zap, shield: ShieldCheck, user: UserRound, search: Search, cols: Columns3, check: CircleCheck, tick: Check,
  x: X, arrow: ArrowRight, back: ChevronLeft, flame: Flame, play: Play, mic: Mic, micoff: MicOff, book: BookOpen, lab: FlaskConical, share: Share2, sun: Sun, moon: Moon,
  eye: Eye, face: ScanFace, screen: MonitorX, paste: ClipboardX, people: Users, full: Maximize, alert: CircleAlert, star: Star, up: TrendingUp, help: CircleHelp,
  download: Download, again: RotateCcw, keyboard: Keyboard, send: Send, skip: SkipForward, end: PhoneOff, cc: Captions, cam: Video, camoff: VideoOff,
  sound: Volume2, mute: VolumeX, lock: Lock, brief: BriefcaseBusiness, list: ListChecks, scale: Scale,
  // track (field) icons + learning modes + XP
  code: CodeXml, cpu: Cpu, zap: Zap, flask: FlaskConical, sigma: Sigma, brain: Brain, landmark: Landmark, heart: HeartPulse,
  trophy: Trophy, target: Target, sparkles: Sparkles, file: FileText, video: MonitorPlay, sandbox: Boxes, print: Printer,
  next: ChevronRight, award: Award, compass: Compass, clock: Clock, gem: Gem, layers: Layers }
export const Icon = ({ n, size = 22 }) => { const C = ICONS[n] || CircleHelp; return <C size={size} strokeWidth={1.75} aria-hidden="true" /> }

// The mark: a violet attestation stamp. Ring, inner ring, and a rising path that ends in a tick.
export const Mark = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="mark">
    <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="2" />
    <circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="1.6 1.6" />
    <path d="M8.5 19.5l4-3.5 3 2.5 7-8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
export const Logo = ({ small }) => <span className={'logo' + (small ? ' sm' : '')}><Mark size={small ? 24 : 28} /><span>ProofPath</span></span>

export function useTheme() {
  const [theme, set] = useState('light')
  useEffect(() => { set(document.documentElement.dataset.theme || 'light') }, [])
  const toggle = () => { const t = theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('pp_theme', t); set(t) }
  return [theme, toggle]
}
export function ThemeToggle() {
  const [theme, toggle] = useTheme()
  const t = useT()
  return <button className="iconbtn" onClick={toggle} aria-label={theme === 'dark' ? t('ui.toLight') : t('ui.toDark')} title={t('ui.theme')}><Icon n={theme === 'dark' ? 'sun' : 'moon'} size={18} /></button>
}

export function LevelDots({ level = 0, need }) {
  const t = useT()
  return (
    <span className="dots" aria-label={need ? t('ui.lvlNeedAria', { l: level, n: need }) : t('ui.lvlAria', { l: level })}>
      {[1, 2, 3, 4].map(i => <i key={i} className={(i <= level ? 'on' : '') + (need && i === need ? ' need' : '')} />)}
    </span>
  )
}

export function SkillChip({ s, onOpen }) {
  const st = s.status || (s.need != null && s.level >= s.need ? 'met' : 'gap')
  return (
    <button className={'schip ' + st + (s.priority ? ' pri' : '')} onClick={() => onOpen?.(s.skill_id)}>
      <span className="nm">{s.skill}</span>
      <LevelDots level={s.level} need={s.need} />
    </button>
  )
}

export const Skel = ({ h = 16, w = '100%', r = 8, style }) => <div className="skel" style={{ height: h, width: w, borderRadius: r, ...style }} />
export const SkelCard = () => <div className="card"><Skel h={12} w="40%" /><Skel h={24} style={{ marginTop: 10 }} /><Skel h={12} w="70%" style={{ marginTop: 10 }} /></div>

export function Empty({ title, body, action }) {
  return <div className="empty"><b>{title}</b>{body && <p className="muted">{body}</p>}{action}</div>
}

export function Sheet({ open, onClose, children, title }) {
  const t = useT()
  useEffect(() => {
    if (!open) return
    const k = e => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = '' }
  }, [open])
  return (
    <div className={'sheet-wrap' + (open ? ' open' : '')} aria-hidden={!open}>
      <div className="sheet-bg" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grip" />
        <button className="sheet-x" onClick={onClose} aria-label={t('close')}><Icon n="x" size={20} /></button>
        {open && children}
      </div>
    </div>
  )
}

const UICtx = createContext({ toast: () => {}, openSkill: () => {}, closeSkill: () => {} })
export const useUI = () => useContext(UICtx)

export function UIProvider({ children, renderSkill }) {
  const t = useT()
  const [msg, setMsg] = useState(null)
  const [skill, setSkill] = useState(null)
  const toast = useCallback((m) => { setMsg(m); setTimeout(() => setMsg(x => (x === m ? null : x)), 2600) }, [])
  const openSkill = useCallback(sid => setSkill(sid), [])
  const closeSkill = useCallback(() => setSkill(null), [])
  return (
    <UICtx.Provider value={{ toast, openSkill, closeSkill }}>
      {children}
      <Sheet open={!!skill} onClose={closeSkill} title={t('ui.skill')}>{skill && renderSkill?.(skill, closeSkill)}</Sheet>
      {msg && <div className="toast" role="status">{msg}</div>}
    </UICtx.Provider>
  )
}
