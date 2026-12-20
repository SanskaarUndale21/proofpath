'use client'
// Anti-proxy check: compares the live camera face with the learner's enrolled template, on the device,
// at the start and then every 60 seconds. Only the similarity score and pass / flag / no_face go to the server.
import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { checkVideo } from './face'

export const EVERY_MS = 60000

// status: off | loading | not_enrolled | checking | pass | flag | no_face | unavailable
export function useIdentityCheck({ active, videoRef, context = 'interview', sessionRef = null, onResult }) {
  const [status, setStatus] = useState('off')
  const [last, setLast] = useState(null)
  const ref = useRef(sessionRef), cb = useRef(onResult)
  useEffect(() => { ref.current = sessionRef; cb.current = onResult })

  useEffect(() => {
    if (!active) { setStatus('off'); return }
    let stop = false, timer
    setStatus('loading')
    api.idMe().then(me => {
      if (stop) return
      if (!me.template) { setStatus('not_enrolled'); return }
      const run = async () => {
        if (stop) return
        const v = videoRef.current
        if (!v || v.readyState < 2 || document.hidden) { timer = setTimeout(run, 2000); return }
        setStatus('checking')
        let r
        try { r = await checkVideo(v, me.template) } catch { if (!stop) setStatus('unavailable'); return }
        if (stop) return
        setStatus(r.result); setLast({ ...r, at: Date.now() })
        cb.current?.(r)
        api.idCheck({ context, ref: ref.current || null, similarity: r.similarity, digest: me.digest }).catch(() => {})
        timer = setTimeout(run, EVERY_MS)
      }
      timer = setTimeout(run, 2500)   // let the camera settle
    }).catch(() => { if (!stop) setStatus('unavailable') })
    return () => { stop = true; clearTimeout(timer) }
  }, [active, videoRef, context])

  return { status, last }
}

// English labels, kept for non-React callers; the UI uses id.status.<status> from lib/i18n/interview.js.
export const ID_LABEL = {
  off: 'Identity check off', loading: 'Identity check starting', not_enrolled: 'Identity not verified yet',
  checking: 'Checking it is you', pass: 'Same person as verified', flag: 'Face did not match, noted for review',
  no_face: 'No clear face for the identity check', unavailable: 'Identity check unavailable on this device',
}
