'use client'
// Hero background: the LiquidEther fluid, loaded lazily and only where it is cheap.
// Off on reduced motion, Save-Data, low core count or low memory, when WebGL2 is missing,
// and if the first frames run slower than about 22 fps (the component reports it through onSlow).
// The static radial glow in CSS (.lp-glow) is always there, so the fallback looks the same at rest.
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'

const LiquidEther = dynamic(() => import('./LiquidEther'), { ssr: false })

function capable() {
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false
    const n = navigator
    if (n.connection?.saveData) return false
    if ((n.hardwareConcurrency || 8) <= 4) return false
    if ((n.deviceMemory || 8) <= 4) return false
    const c = document.createElement('canvas')
    return !!c.getContext('webgl2')
  } catch { return false }
}

export default function Fluid() {
  const [on, setOn] = useState(false), [force, setForce] = useState(false)
  useEffect(() => {
    // start after first paint and when the main thread is idle, so it never competes with page load
    let id, idle
    const go = () => { const f = new URLSearchParams(location.search).has('fluid'); setForce(f); setOn(f || capable()) }
    id = setTimeout(() => { idle = 'requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 1500 }) : (go(), 0) }, 600)
    return () => { clearTimeout(id); if (idle && 'cancelIdleCallback' in window) cancelIdleCallback(idle) }
  }, [])
  return (
    <div className="lp-fx" aria-hidden="true">
      <div className="lp-glow" />
      {on && <LiquidEther className="lp-fluid" colors={['#5A2414', '#D97757', '#F2C2AE']} resolution={0.5} maxDevicePixelRatio={1.5}
        intensity={2.6} mouseForce={18} cursorSize={150} persistence={0.78} viscosity={0.4} clickBurst={false} intro={false}
        onSlow={force ? undefined : () => setOn(false)}
        autoDemo autoSpeed={0.22} autoIntensity={3} autoResumeDelay={1800} />}
    </div>
  )
}
