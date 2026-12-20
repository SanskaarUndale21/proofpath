'use client'
// Plain words for the recruiter: the six groups a small firm thinks in (New, Shortlisted, Interview, Offer, Hired,
// Not selected) over the server's nine stages, a stage label without jargon, and a small "?" tooltip for terms.
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './simple.css'

// group -> server stages. Interview covers the AI interview and the team interview; Not selected covers people who
// were turned down or withdrew.
export const BUCKETS = [
  ['new', ['applied', 'review']],
  ['shortlisted', ['shortlisted']],
  ['interview', ['interview', 'panel']],
  ['offer', ['offer']],
  ['hired', ['hired']],
  ['not_selected', ['not_now', 'withdrawn']],
]
export const BUCKET_KEYS = BUCKETS.map(b => b[0])
export const bucketOf = stage => (BUCKETS.find(([, s]) => s.includes(stage)) || ['new'])[0]
export const countBuckets = counts => Object.fromEntries(BUCKETS.map(([k, s]) => [k, s.reduce((a, x) => a + (counts?.[x] || 0), 0)]))

export function PlainStage({ stage }) {
  const t = useT()
  if (!stage) return null
  return <span className={'rs-stage b-' + bucketOf(stage)}>{t('rs.st.' + stage)}</span>
}

export function RecBadge({ rec, big }) {
  const t = useT()
  const r = rec || 'not_yet'
  return <span className={'rs-rec ' + r + (big ? ' big' : '')}>{t('rs.rec.' + r)}</span>
}

// "?" button that shows a one or two line definition. Tap or hover; Escape or a tap outside closes it.
export function Tip({ k, label, text }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const off = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const esc = e => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <span className="rs-tip" ref={ref}>
      <button type="button" className="rs-tipb" aria-label={label || t('rs.tip.what')} aria-expanded={open}
        onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(!open) }}><Icon n="help" size={14} /></button>
      {open && <span className="rs-tipbox" role="tooltip">{text || t('rs.def.' + k)}</span>}
    </span>
  )
}
