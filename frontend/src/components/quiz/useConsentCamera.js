'use client'
// Optional camera for a quiz, only after the learner ticks the box. Small and low resolution (320x240), so it works on
// old phones; frames stay on the device (useIntegrity looks at them for a phone in view, head down glances and a
// covered lens). Turning it off, or never turning it on, changes nothing about the quiz or the score.
import { useCallback, useEffect, useRef, useState } from 'react'

export function useConsentCamera() {
  const videoRef = useRef(null)
  const [stream, setStream] = useState(null)
  const [failed, setFailed] = useState(false)
  const start = useCallback(async () => {
    setFailed(false)
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: 'user' }, audio: false })
      setStream(s)
    } catch { setFailed(true) }
  }, [])
  const stop = useCallback(() => { setStream(s => { s?.getTracks().forEach(t => t.stop()); return null }) }, [])
  useEffect(() => { if (stream && videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play?.().catch(() => {}) } }, [stream])
  useEffect(() => () => stream?.getTracks().forEach(t => t.stop()), [stream])
  return { on: !!stream, failed, start, stop, videoRef }
}
