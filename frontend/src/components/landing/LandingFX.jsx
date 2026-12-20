'use client'
// Landing page helpers. The page is a calm document: no pointer tilt, no highlighter sweeps, no moving tape.
// MarkText keeps the translated heading format ({m} slot); the slot renders as <em>, set in italic muted serif by the page CSS.
import './motion.css'

export function MarkText({ text, mark }) {
  const [a, b = ''] = String(text).split('{m}')
  return <>{a}<em>{mark}</em>{b}</>
}

export default function LandingFX() { return null }
