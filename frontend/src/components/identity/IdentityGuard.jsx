'use client'
// Drop-in anti-proxy check for challenges and assessments (pages that do not already run the proctor camera).
// <IdentityGuard context="challenge" sessionRef={sid} />  Opens a small camera preview after the learner taps,
// checks at the start and every 60 s on the device, and sends only the score and pass / flag to the server.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Icon } from '@/components/ui'
import { useT } from '@/lib/i18n'
import { useIdentityCheck } from './useIdentityCheck'
import './identity.css'

export default function IdentityGuard({ context = 'challenge', sessionRef = null, auto = false }) {
  const t = useT()
  const [on, setOn] = useState(auto), [stream, setStream] = useState(null), [err, setErr] = useState('')
  const videoRef = useRef(null)
  useEffect(() => {
    if (!on) return
    let s
    navigator.mediaDevices?.getUserMedia({ video: { width: 320, height: 240, facingMode: 'user' }, audio: false })
      .then(x => { s = x; setStream(x) }).catch(() => { setErr('id.camBlocked'); setOn(false) })
    return () => s?.getTracks().forEach(t => t.stop())
  }, [on])
  useEffect(() => { if (videoRef.current && stream) videoRef.current.srcObject = stream }, [stream])
  const { status } = useIdentityCheck({ active: on && !!stream, videoRef, context, sessionRef })

  if (status === 'not_enrolled') return (
    <div className="idguard note"><Icon n="face" size={14} /> {(() => { const [a, b] = t('id.addToProof').split('{link}'); return <>{a}<Link href="/l/verify-me">{t('id.title')}</Link>{b}</> })()}</div>
  )
  if (!on) return (
    <div className="idguard">
      <button className="btn ghost sm" onClick={() => { setErr(''); setOn(true) }}><Icon n="face" size={16} /> {t('id.addCheck')}</button>
      <span className="note">{t(err || 'id.camStays')}</span>
    </div>
  )
  return (
    <div className={'idguard live ' + status}>
      <video ref={videoRef} autoPlay muted playsInline aria-label={t('id.yourCam')} />
      <span>{t('id.status.' + (t.has('id.status.' + status) ? status : 'loading'))}</span>
    </div>
  )
}
