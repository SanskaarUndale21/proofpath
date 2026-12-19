'use client'
// Shared app UI: icons, bottom sheet, toast, skill chip, level dots, skeleton, empty state, UI context.
import { createContext, useCallback, useContext, useEffect, useState } from 'react'

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }
const ICONS = {
  home: <><path d="M3 11l9-7 9 7" {...P} /><path d="M5 10v10h14V10" {...P} /></>,
  path: <><circle cx="6" cy="18" r="2" {...P} /><circle cx="18" cy="6" r="2" {...P} /><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6" {...P} /></>,
  bolt: <path d="M13 3L5 14h6l-1 7 8-11h-6z" {...P} />,
  shield: <><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" {...P} /><path d="M9 12l2 2 4-4" {...P} /></>,
  user: <><circle cx="12" cy="8" r="4" {...P} /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" {...P} /></>,
  search: <><circle cx="11" cy="11" r="7" {...P} /><path d="M20 20l-4-4" {...P} /></>,
  cols: <><rect x="3" y="4" width="5" height="16" rx="1.5" {...P} /><rect x="10" y="4" width="5" height="11" rx="1.5" {...P} /><rect x="17" y="4" width="4" height="7" rx="1.5" {...P} /></>,
  check: <><circle cx="12" cy="12" r="9" {...P} /><path d="M8 12l3 3 5-6" {...P} /></>,
  x: <path d="M6 6l12 12M18 6L6 18" {...P} />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" {...P} />,
  flame: <path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 1.5 1 2.5 2.5 3 4 .5-2 0-5 0-7z" {...P} />,
  play: <path d="M7 4l13 8-13 8z" {...P} />,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" {...P} /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" {...P} /></>,
  book: <><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" {...P} /><path d="M4 19V5" {...P} /></>,
  lab: <><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" {...P} /></>,
  share: <><circle cx="6" cy="12" r="2.5" {...P} /><circle cx="18" cy="6" r="2.5" {...P} /><circle cx="18" cy="18" r="2.5" {...P} /><path d="M8 11l8-4M8 13l8 4" {...P} /></>,
}
export const Icon = ({ n, size = 22 }) => <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">{ICONS[n]}</svg>

export function LevelDots({ level = 0, need }) {
  return (
    <span className="dots" aria-label={`level ${level} of 4${need ? `, needs ${need}` : ''}`}>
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
        <button className="sheet-x" onClick={onClose} aria-label="Close"><Icon n="x" size={20} /></button>
        {open && children}
      </div>
    </div>
  )
}

const UICtx = createContext({ toast: () => {}, openSkill: () => {}, closeSkill: () => {} })
export const useUI = () => useContext(UICtx)

export function UIProvider({ children, renderSkill }) {
  const [msg, setMsg] = useState(null)
  const [skill, setSkill] = useState(null)
  const toast = useCallback((m) => { setMsg(m); setTimeout(() => setMsg(x => (x === m ? null : x)), 2600) }, [])
  const openSkill = useCallback(sid => setSkill(sid), [])
  const closeSkill = useCallback(() => setSkill(null), [])
  return (
    <UICtx.Provider value={{ toast, openSkill, closeSkill }}>
      {children}
      <Sheet open={!!skill} onClose={closeSkill} title="Skill">{skill && renderSkill?.(skill, closeSkill)}</Sheet>
      {msg && <div className="toast" role="status">{msg}</div>}
    </UICtx.Provider>
  )
}
