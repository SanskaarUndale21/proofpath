'use client'
// Landing page helpers. The page is a calm document: no pointer tilt, no highlighter sweeps, no moving tape.
// MarkText keeps the translated heading format ({m} slot) and renders it as plain text.
import './motion.css'

export function MarkText({ text, mark }) {
  const [a, b = ''] = String(text).split('{m}')
  return <>{a}{mark}{b}</>
}

export default function LandingFX() { return null }
