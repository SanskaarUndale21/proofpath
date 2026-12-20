'use client'
// How questions are delivered, and the learner's accessibility settings. Stored on this device only.
//   video  default: the interviewer reads the question and the options aloud, the scenario is drawn as a moving visual,
//          options are A B C D buttons with short labels, captions roll on request
//   audio  slow or metered connection: same voice and visuals, no avatar face
//   text   only when the learner picks it (accessibility or offline): the old on-screen text. Noted, never penalised
// hearing: captions always on and a little more time. extra: 50% more time. Neither costs points.
import { useCallback, useEffect, useState } from 'react'

const K = { mode: 'hu.qmode', hearing: 'hu.hearing', extra: 'hu.extratime' }
const read = (k, d) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
const write = (k, v) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

export function lowData() {
  if (typeof navigator === 'undefined') return false
  const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection
  if (!c) return false
  return !!c.saveData || ['slow-2g', '2g', '3g'].includes(c.effectiveType)
}

export function usePrefs() {
  const [p, setP] = useState({ mode: 'video', hearing: false, extra: false, low: false, ready: false })
  useEffect(() => {
    setP({ mode: read(K.mode, 'video') === 'text' ? 'text' : 'video', hearing: read(K.hearing, '0') === '1', extra: read(K.extra, '0') === '1', low: lowData(), ready: true })
  }, [])
  const set = useCallback((k, v) => {
    write(K[k], k === 'mode' ? v : v ? '1' : '0')
    setP(x => ({ ...x, [k]: v }))
  }, [])
  const delivery = p.mode === 'text' ? 'text' : p.low ? 'audio' : 'video'
  return { ...p, delivery, set }
}
