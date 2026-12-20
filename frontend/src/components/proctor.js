'use client'
// Interview proctoring. Everything runs on the device: video never leaves it, only counters are sent.
// Signals are graded on the server and shown to the recruiter for review. Nothing auto-fails.
// Anti-proxy: if the learner verified their identity (/l/verify-me), the live face is compared with the
// enrolled template on the device every 60 s; a mismatch adds to face_mismatch.
import { useCallback, useEffect, useRef, useState } from 'react'
import { MP_WASM, frameOf } from './identity/face'
import { useIdentityCheck } from './identity/useIdentityCheck'

const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'

const ZERO = { tab_hidden: 0, hidden_s: 0, blur: 0, blur_s: 0, fs_exits: 0, paste_blocked: 0, copy_blocked: 0, bulk_insert: 0, robotic_typing: 0,
  devtools: 0, split_screen: 0, multi_screen: 0, no_face_s: 0, multi_face: 0, look_away_s: 0, camera_off: 0, face_mismatch: 0 }

const MSG = {
  tab_hidden: 'You left the interview tab. This is recorded.',
  blur: 'Another window took focus. Stay on the interview.',
  fs_exits: 'You exited full screen. Return to continue.',
  paste_blocked: 'Pasting is turned off during the interview.',
  copy_blocked: 'Copying is turned off during the interview.',
  bulk_insert: 'Text appeared without typing. This is recorded.',
  robotic_typing: 'Typing rhythm looks automated. This is recorded.',
  devtools: 'Developer tools are not allowed during the interview.',
  split_screen: 'The window got smaller. Close other apps and use full screen.',
  multi_face: 'More than one face is visible.',
  no_face: 'We cannot see your face. Look at the camera.',
  look_away: 'Please look at the screen.',
  face_mismatch: 'Your face did not match the one you verified. This is noted for review.',
}

// Face detector: the browser's own (Chrome on Android, light) or MediaPipe from the CDN.
async function makeDetector() {
  if (typeof window !== 'undefined' && 'FaceDetector' in window) {
    try {
      const d = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 })
      return async v => (await d.detect(v)).map(f => {
        const lm = Object.fromEntries((f.landmarks || []).map(l => [l.type, l.locations[0]]))
        const eyes = (f.landmarks || []).filter(l => l.type === 'eye').map(l => l.locations[0])
        return { box: f.boundingBox, re: eyes[0], le: eyes[1], nose: lm.nose, w: v.videoWidth, h: v.videoHeight }
      })
    } catch { /* fall through */ }
  }
  const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision')
  const fs = await FilesetResolver.forVisionTasks(MP_WASM)
  const d = await FaceDetector.createFromOptions(fs, { baseOptions: { modelAssetPath: MP_MODEL, delegate: 'CPU' }, runningMode: 'VIDEO', minDetectionConfidence: 0.55 })
  return async v => d.detectForVideo(frameOf(v), performance.now()).detections.map(x => {   // upscaled copy: small 320x240 frames miss faces
    const k = x.keypoints || []
    const px = p => p && { x: p.x * v.videoWidth, y: p.y * v.videoHeight }
    return { box: x.boundingBox, re: px(k[0]), le: px(k[1]), nose: px(k[2]), w: v.videoWidth, h: v.videoHeight }
  })
}

// Head pose from eye and nose positions: yaw = nose offset from the eye midpoint, pitch = nose drop below eyes.
function lookingAway(f) {
  if (!f.re || !f.le || !f.nose) return false
  const mx = (f.re.x + f.le.x) / 2, my = (f.re.y + f.le.y) / 2
  const d = Math.hypot(f.re.x - f.le.x, f.re.y - f.le.y) || 1
  const yaw = (f.nose.x - mx) / d, pitch = (f.nose.y - my) / d
  return Math.abs(yaw) > 0.42 || pitch > 0.95 || pitch < 0.2
}

export function useProctor({ active, videoRef, camera, identityContext = 'interview', identityRef = null }) {
  const c = useRef({ ...ZERO })
  const [counts, setCounts] = useState({ ...ZERO })
  const [alert, setAlert] = useState(null)
  const [locked, setLocked] = useState(null)   // reason the room is covered: 'hidden' | 'fullscreen'
  const [face, setFace] = useState(camera ? 'starting' : 'off')
  const keys = useRef([]), lastLen = useRef(0), alertT = useRef(0)

  const bump = useCallback((k, n = 1, msgKey) => {
    c.current[k] += n
    setCounts({ ...c.current })
    if (msgKey !== null) {
      setAlert(MSG[msgKey || k]); clearTimeout(alertT.current)
      alertT.current = setTimeout(() => setAlert(null), 4000)
    }
  }, [])

  useEffect(() => {
    if (!active) return
    let hiddenAt = 0, blurAt = 0
    if (window.screen?.isExtended) bump('multi_screen', 1, null)
    const onVis = () => {
      if (document.hidden) { hiddenAt = Date.now(); bump('tab_hidden'); setLocked('hidden') }
      else if (hiddenAt) { bump('hidden_s', Math.round((Date.now() - hiddenAt) / 1000), null); hiddenAt = 0 }
    }
    const onBlur = () => { if (!document.hidden) blurAt = Date.now() }
    const onFocus = () => {
      if (!blurAt) return
      const ms = Date.now() - blurAt; blurAt = 0
      if (ms > 1500) { bump('blur_s', Math.round(ms / 1000), null); bump('blur') }   // brief blips (permission prompts) are ignored
    }
    const onFs = () => { if (!document.fullscreenElement && document.fullscreenEnabled) { bump('fs_exits'); setLocked('fullscreen') } }
    const block = k => e => { e.preventDefault(); bump(k) }
    const onPaste = block('paste_blocked'), onCopy = block('copy_blocked'), onCut = block('copy_blocked')
    const onDrop = block('paste_blocked'), onMenu = e => e.preventDefault()
    const onKey = e => {
      const k = e.key.toLowerCase()
      if (e.key === 'F12' || ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(k)) || ((e.ctrlKey || e.metaKey) && e.altKey && k === 'i')) { e.preventDefault(); bump('devtools') }
    }
    let lastSplit = 0
    const onResize = () => {
      const small = window.innerWidth < screen.availWidth * 0.75 || window.innerHeight < screen.availHeight * 0.6
      if (small && !document.fullscreenElement && Date.now() - lastSplit > 10000) { lastSplit = Date.now(); bump('split_screen') }
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('blur', onBlur); window.addEventListener('focus', onFocus)
    document.addEventListener('fullscreenchange', onFs)
    document.addEventListener('paste', onPaste, true); document.addEventListener('copy', onCopy, true); document.addEventListener('cut', onCut, true)
    document.addEventListener('drop', onDrop, true); document.addEventListener('contextmenu', onMenu)
    document.addEventListener('keydown', onKey, true); window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('blur', onBlur); window.removeEventListener('focus', onFocus)
      document.removeEventListener('fullscreenchange', onFs)
      document.removeEventListener('paste', onPaste, true); document.removeEventListener('copy', onCopy, true); document.removeEventListener('cut', onCut, true)
      document.removeEventListener('drop', onDrop, true); document.removeEventListener('contextmenu', onMenu)
      document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', onResize)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [active, camera, bump])

  useEffect(() => { c.current.camera_off = camera ? 0 : 1 }, [camera])

  // Face tracking: sample twice a second. Seconds without a face / looking away accumulate; extra faces count as events.
  useEffect(() => {
    if (!active || !camera) return
    let stop = false, timer, detect, multiOn = false, noFace = 0, away = 0
    makeDetector().then(d => { detect = d; setFace('ok') }).catch(() => setFace('unavailable'))
    const tick = async () => {
      if (stop) return
      const v = videoRef.current
      if (detect && v && v.readyState >= 2) {
        try {
          const fs = await detect(v)
          if (fs.length === 0) { noFace += 0.5; if (noFace >= 5) { c.current.no_face_s += 0.5; setFace('none'); if (noFace === 5) bump('no_face_s', 0, 'no_face') } }   // 5 s grace: low light, a glance away
          else { noFace = 0 }
          if (fs.length > 1) { if (!multiOn) { multiOn = true; bump('multi_face') } setFace('multi') } else multiOn = false
          if (fs.length === 1) {
            if (lookingAway(fs[0])) { away += 0.5; c.current.look_away_s += 0.5; setFace('away'); if (away === 3) bump('look_away_s', 0, 'look_away') }
            else { away = 0; setFace('ok') }
          }
          setCounts({ ...c.current })
        } catch { /* skip frame */ }
      }
      timer = setTimeout(tick, 500)
    }
    tick()
    return () => { stop = true; clearTimeout(timer) }
  }, [active, camera, videoRef, bump])

  // Attach to the answer box: catches injected text and machine-regular keystrokes.
  const inputProps = {
    onKeyDown: e => {
      if (e.key.length !== 1) return
      const now = performance.now(), ks = keys.current
      ks.push(now); if (ks.length > 40) ks.shift()
      if (ks.length === 40) {
        const gaps = ks.slice(1).map((t, i) => t - ks[i])
        const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
        const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length)
        if (sd < 10 && mean < 90) { bump('robotic_typing'); keys.current = [] }
      }
    },
    onBeforeInput: e => {
      const t = e.nativeEvent?.inputType || ''
      if (t === 'insertFromPaste' || t === 'insertFromDrop' || (t === 'insertReplacementText' && (e.data || '').length > 25)) { e.preventDefault(); bump(t === 'insertReplacementText' ? 'bulk_insert' : 'paste_blocked') }
    },
    onInputLen: len => {
      // voice dictation legitimately adds words in chunks; only flag huge jumps while typing
      if (len - lastLen.current > 60 && keys.current.length < 3) bump('bulk_insert')
      lastLen.current = len
    },
  }

  // Anti-proxy check against the enrolled face template (skipped when not enrolled or no camera).
  const ident = useIdentityCheck({ active: active && camera, videoRef, context: identityContext, sessionRef: identityRef,
    onResult: r => { if (r.result === 'flag') bump('face_mismatch') } })

  const enterFullscreen = () => document.documentElement.requestFullscreen?.().then(() => setLocked(l => l === 'fullscreen' ? null : l)).catch(() => {})
  const resume = () => { setLocked(null); if (document.fullscreenEnabled && !document.fullscreenElement) enterFullscreen() }
  return { counts, report: () => Object.fromEntries(Object.entries(c.current).map(([k, v]) => [k, Math.round(v)])), alert, locked, resume, enterFullscreen, face, inputProps,
    identity: ident.status, identityLast: ident.last }
}
