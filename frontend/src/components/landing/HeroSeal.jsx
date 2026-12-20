'use client'
// Hero centerpiece. Static seal first; the 3D seal loads after, only when WebGL works and the user is not saving data.
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import SealFallback from './SealFallback'
import { useT } from '@/lib/i18n'
import './landing.css'

const Hero3D = dynamic(() => import('./Hero3D'), { ssr: false })

function canWebGL() {
  try {
    if (navigator.connection?.saveData) return false
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch { return false }
}

export default function HeroSeal() {
  const t = useT()
  const [use3d, set3d] = useState(false)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    // Wait for the page to settle so the 3D chunk never competes with the first paint.
    const go = () => set3d(canWebGL())
    const id = 'requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 1200 }) : setTimeout(go, 300)
    return () => ('cancelIdleCallback' in window ? cancelIdleCallback(id) : clearTimeout(id))
  }, [])
  return (
    <div className={'lp-stage' + (ready ? ' live' : '')}>
      <SealFallback hidden={ready} />
      {use3d && <Hero3D onReady={() => setReady(true)} />}
      <p className="lp-stage-cap">{ready ? t('land.sealDrag') + ' ' : ''}{t('land.sealCap')}</p>
    </div>
  )
}
