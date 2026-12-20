'use client'
// The proof seal: one small mark used on every verified thing (skills, credentials, feed proof posts, recruiter rows).
// A scalloped rosette with a tick, in the verified green. ring: adds the word "Verified" around it (credential cards).
// sheen: a holographic light sweep every few seconds. Props: { size = 16, ring, sheen, title, className }
import { useId } from 'react'
import { useT } from '@/lib/i18n'
import './viz.css'

// 14 lobe rosette, built once
const LOBES = 14
const ROSETTE = (() => {
  const pts = []
  for (let i = 0; i < LOBES * 2; i++) {
    const a = (Math.PI * i) / LOBES - Math.PI / 2, r = i % 2 ? 9.6 : 11.4
    pts.push(`${(12 + r * Math.cos(a)).toFixed(2)},${(12 + r * Math.sin(a)).toFixed(2)}`)
  }
  return 'M' + pts.join('L') + 'Z'
})()

export default function Seal({ size = 16, ring, sheen, title, className = '' }) {
  const t = useT()
  const id = useId().replace(/:/g, '')
  const label = title || t('vz.sealAria')
  if (ring) {
    const word = t('vz.verified')
    return (
      <span className={'vz-seal ring' + (sheen ? ' sheen' : '') + ' ' + className} style={{ '--sz': size + 'px' }} role="img" aria-label={label}>
        <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
          <defs><path id={'p' + id} d="M50,50 m-36,0 a36,36 0 1,1 72,0 a36,36 0 1,1 -72,0" /></defs>
          <circle cx="50" cy="50" r="47" className="vz-seal-o" />
          <circle cx="50" cy="50" r="43.5" className="vz-seal-o2" />
          <text className="vz-seal-txt"><textPath href={'#p' + id} startOffset="0" textLength="222" lengthAdjust="spacing">
            {`${word} · ${word} · ${word} ·`}</textPath></text>
          <g transform="translate(26 26) scale(2)">
            <path d={ROSETTE} className="vz-seal-r" />
            <path d="M7.6 12.3l3 3 5.8-6.2" className="vz-seal-tk" />
          </g>
        </svg>
      </span>
    )
  }
  return (
    <span className={'vz-seal' + (sheen ? ' sheen' : '') + ' ' + className} style={{ '--sz': size + 'px' }} role="img" aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
        <path d={ROSETTE} className="vz-seal-r" />
        <path d="M7.6 12.3l3 3 5.8-6.2" className="vz-seal-tk" />
      </svg>
    </span>
  )
}
