'use client'
// Plays a one time "stamp" on its child (a seal) when play turns true: drops in, presses, leaves an ink ring.
// The only motion over 400 ms (720 ms). Reduced motion: no movement. Props: { play, children, label }
import './viz.css'

export default function Stamp({ play, children, label }) {
  return (
    <span className={'vz-stamp' + (play ? ' play' : '')}>
      {children}
      {play && label && <span className="vz-stamp-l" role="status">{label}</span>}
    </span>
  )
}
