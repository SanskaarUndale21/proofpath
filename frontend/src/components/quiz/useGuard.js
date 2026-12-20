'use client'
// Question guard for one quiz session: hides the question while the tab or window is not in front (a photo of a
// blurred card is useless), and measures, per item, how long the screen sat idle or was left, and how quickly the
// answer came after the learner came back. The server turns these into review flags only (assess.py), never scores.
import { useCallback, useEffect, useRef, useState } from 'react'

const RESUME_GAP = 4000   // a pause this long, then activity again, counts as "came back"

export function useGuard(active = true) {
  const [away, setAway] = useState(false)
  const s = useRef({ lastAct: 0, maxIdle: 0, awayMs: 0, awayAt: 0, resumeAt: 0, renderAt: 0, deliveredAt: 0 })

  const reset = useCallback(() => {
    const now = performance.now()
    s.current = { lastAct: now, maxIdle: 0, awayMs: 0, awayAt: 0, resumeAt: 0, renderAt: now, deliveredAt: 0 }
  }, [])
  const delivered = useCallback(() => { const now = performance.now(); s.current.deliveredAt = now; s.current.lastAct = now }, [])

  useEffect(() => {
    if (!active) return
    reset()
    const act = () => {
      const x = s.current, now = performance.now(), gap = now - x.lastAct
      if (gap > x.maxIdle) x.maxIdle = gap
      if (gap >= RESUME_GAP) x.resumeAt = now
      x.lastAct = now
    }
    const leave = () => { const x = s.current; if (!x.awayAt) x.awayAt = performance.now(); setAway(true) }
    const back = () => {
      const x = s.current, now = performance.now()
      if (x.awayAt) { x.awayMs += now - x.awayAt; x.awayAt = 0; x.resumeAt = now; x.lastAct = now }
      setAway(false)
    }
    const vis = () => (document.hidden ? leave() : back())
    const evs = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']
    evs.forEach(e => window.addEventListener(e, act, { passive: true }))
    window.addEventListener('blur', leave); window.addEventListener('focus', back)
    document.addEventListener('visibilitychange', vis)
    return () => {
      evs.forEach(e => window.removeEventListener(e, act))
      window.removeEventListener('blur', leave); window.removeEventListener('focus', back)
      document.removeEventListener('visibilitychange', vis)
    }
  }, [active, reset])

  // Timing for the answer being sent now. ms runs from when the question was fully delivered (rendered, or finished
  // playing), so a slow network or a long narration never counts against the learner.
  const snapshot = useCallback(() => {
    const x = s.current, now = performance.now()
    const from = x.deliveredAt || x.renderAt
    const idleNow = now - x.lastAct
    return {
      ms: Math.max(0, Math.round(now - from)), listen_ms: x.deliveredAt ? Math.round(x.deliveredAt - x.renderAt) : 0,
      idle_ms: Math.round(Math.max(x.maxIdle, idleNow)), away_ms: Math.round(x.awayMs + (x.awayAt ? now - x.awayAt : 0)),
      resume_ms: x.resumeAt ? Math.round(now - x.resumeAt) : null,
    }
  }, [])

  return { away, reset, delivered, snapshot }
}
