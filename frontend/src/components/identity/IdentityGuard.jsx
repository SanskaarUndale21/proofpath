'use client'
// Drop-in anti-proxy check for challenges and assessments (pages that do not already run the proctor camera).
// <IdentityGuard context="challenge" sessionRef={sid} />  Opens a small camera preview after the learner taps,
// checks at the start and every 60 s on the device, and sends only the score and pass / flag to the server.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Icon } from '@/components/ui'
import { ID_LABEL, useIdentityCheck } from './useIdentityCheck'
import './identity.css'

export default function IdentityGuard({ context = 'challenge', sessionRef = null, auto = false }) {
  const [on, setOn] = useState(auto), [stream, setStream] = useState(null), [err, setErr] = useState('')
  const videoRef = useRef(null)
  useEffect(() => {
    if (!on) return
    let s
    navigator.mediaDevices?.getUserMedia({ video: { width: 320, height: 240, facingMode: 'user' }, audio: false })
      .then(x => { s = x; setStream(x) }).catch(() => { setErr('Camera blocked. The identity check is skipped.'); setOn(false) })
    return () => s?.getTracks().forEach(t => t.stop())
  }, [on])
  useEffect(() => { if (videoRef.current && stream) videoRef.current.srcObject = stream }, [stream])
  const { status } = useIdentityCheck({ active: on && !!stream, videoRef, context, sessionRef })

  if (status === 'not_enrolled') return (
    <div className="idguard note"><Icon n="face" size={14} /> <Link href="/l/verify-me">Verify it&apos;s you</Link> to add an identity check to this proof.</div>
  )
  if (!on) return (
    <div className="idguard">
      <button className="btn ghost sm" onClick={() => { setErr(''); setOn(true) }}><Icon n="face" size={16} /> Add identity check</button>
      <span className="note">{err || 'Camera stays on this device. Only a match score is saved.'}</span>
    </div>
  )
  return (
    <div className={'idguard live ' + status}>
      <video ref={videoRef} autoPlay muted playsInline aria-label="Your camera, for the identity check" />
      <span>{ID_LABEL[status] || ID_LABEL.loading}</span>
    </div>
  )
}
