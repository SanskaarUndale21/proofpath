'use client'
// Technical round extras on top of useProctor: camera stream, entire-screen sharing and the snapshot timeline.
// Screen: getDisplayMedia must be the ENTIRE screen (displaySurface 'monitor'). Sharing a window or tab, or stopping
// the share, is counted for human review. Phones cannot share a screen: that is noted, never held against anyone.
// Snapshots: one small screen frame and one small camera frame about every 20 s, sent to the server for the
// recruiter's integrity timeline. No continuous video or audio is recorded.
import { useCallback, useEffect, useRef, useState } from 'react'

export const SNAP_MS = 20000
const ZERO = { screen_not_monitor: 0, screen_stopped: 0, screen_unsupported: 0, snapshots: 0, camera_lost: 0 }

export const canShareScreen = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia

export function useCamera() {
  const [stream, setStream] = useState(null)
  const [err, setErr] = useState(null)
  const [lost, setLost] = useState(0)
  const start = useCallback(async () => {
    setErr(null)
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: 'user' }, audio: false })
      s.getVideoTracks()[0]?.addEventListener('ended', () => { setStream(null); setLost(n => n + 1) })
      setStream(s)
      return s
    } catch (e) { setErr(e?.name === 'NotFoundError' ? 'nocam' : 'blocked'); return null }
  }, [])
  const stop = useCallback(() => setStream(s => { s?.getTracks().forEach(t => t.stop()); return null }), [])
  return { stream, err, lost, start, stop }
}

export function useScreenShare() {
  const [state, setState] = useState(canShareScreen() ? 'off' : 'unsupported')  // off | monitor | window | browser | unknown | stopped | denied | unsupported
  const [stream, setStream] = useState(null)
  const counts = useRef({ ...ZERO, screen_unsupported: canShareScreen() ? 0 : 1 })
  const [, force] = useState(0)
  const bump = k => { counts.current[k] += 1; force(n => n + 1) }
  const request = useCallback(async () => {
    if (!canShareScreen()) { setState('unsupported'); counts.current.screen_unsupported = 1; return 'unsupported' }
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'monitor', frameRate: 2, width: { ideal: 1280 } }, audio: false,
        monitorTypeSurfaces: 'include', selfBrowserSurface: 'exclude', surfaceSwitching: 'exclude' })
      const tr = s.getVideoTracks()[0]
      const surf = tr?.getSettings?.().displaySurface || 'unknown'
      const st = surf === 'monitor' ? 'monitor' : surf === 'unknown' ? 'unknown' : surf === 'browser' ? 'browser' : 'window'
      if (st === 'window' || st === 'browser') bump('screen_not_monitor')
      tr?.addEventListener('ended', () => { setStream(null); setState('stopped'); bump('screen_stopped') })
      setStream(old => { old?.getTracks().forEach(t => t.stop()); return s })
      setState(st)
      return st
    } catch { setState(x => (x === 'stopped' ? 'stopped' : 'denied')); return 'denied' }
  }, [])
  const stop = useCallback(() => setStream(s => { s?.getTracks().forEach(t => t.stop()); return null }), [])
  return { state, stream, request, stop, counts: () => ({ ...counts.current }), bumpSnap: () => { counts.current.snapshots += 1 },
    setCameraLost: n => { counts.current.camera_lost = n } }
}

// One JPEG frame from a MediaStream (or a <video>), at most `w` pixels wide.
async function frame(src, w, q) {
  let v = src
  if (src && !(src instanceof HTMLVideoElement)) {
    v = document.createElement('video')
    v.muted = true; v.playsInline = true; v.srcObject = src
    try { await v.play() } catch { return null }
    if (v.readyState < 2) await new Promise(r => { v.onloadeddata = r; setTimeout(r, 1500) })
  }
  if (!v || !v.videoWidth) return null
  const c = document.createElement('canvas')
  const k = Math.min(1, w / v.videoWidth)
  c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k)
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height)
  if (src !== v) { v.pause(); v.srcObject = null }
  const url = c.toDataURL('image/jpeg', q)
  return url.length > 150000 ? c.toDataURL('image/jpeg', q / 2) : url
}

// Every SNAP_MS while active: screen frame (480 px) + camera frame (160 px) -> send(b). First one after 3 s.
export function useSnapshots({ active, screen, camVideo, send, counts }) {
  const sendRef = useRef(send), countsRef = useRef(counts), scr = useRef(screen)
  sendRef.current = send; countsRef.current = counts; scr.current = screen
  useEffect(() => {
    if (!active) return
    let dead = false, timer
    const shoot = async () => {
      if (dead) return
      const screen = scr.current
      try {
        const [s, c] = await Promise.all([screen?.stream ? frame(screen.stream, 480, 0.5) : null, camVideo?.current ? frame(camVideo.current, 160, 0.6) : null])
        if ((s || c) && !dead) { screen?.bumpSnap(); await sendRef.current({ screen: s || undefined, cam: c || undefined, counts: countsRef.current(), surface: screen?.state }) }
      } catch { /* a missed frame is fine */ }
      timer = setTimeout(shoot, SNAP_MS)
    }
    timer = setTimeout(shoot, 3000)
    return () => { dead = true; clearTimeout(timer) }
  }, [active])
}
