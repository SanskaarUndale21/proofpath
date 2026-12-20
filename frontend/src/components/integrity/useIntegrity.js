'use client'
// One integrity recorder for every assessment (interview, technical round, challenge, 3 minute check, sandbox, canvas).
// It emits timestamped EVENTS (with durations for tab away, looking away, no face, full screen exit, ...) into the
// offline safe queue (queue.js), and keeps the old cumulative COUNTS for the pages and graders that read them.
//
// Modes
//   full   camera + face, full screen lock, copy and paste blocked: AI interview and technical round
//   light  no camera needed, nothing blocked, works on old phones: tab, focus, paste, copy, typing and timing only
//
// Everything runs on the device. No video or audio leaves it: only events like "looked away, 6 s" are sent.
// Every event is a flag for a person to review at most; severity and grace windows are decided on the server.
import { useCallback, useEffect, useRef, useState } from 'react'
import { MP_WASM, frameOf } from '../identity/face'
import { useIdentityCheck } from '../identity/useIdentityCheck'
import { push, wire } from './queue'

const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'
// COCO object detector, only its "cell phone" class is used: a phone held up to photograph the screen
const OBJ_MODEL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite'

async function makeObjectDetector() {
  const { ObjectDetector, FilesetResolver } = await import('@mediapipe/tasks-vision')
  const fs = await FilesetResolver.forVisionTasks(MP_WASM)
  const d = await ObjectDetector.createFromOptions(fs, { baseOptions: { modelAssetPath: OBJ_MODEL, delegate: 'CPU' }, runningMode: 'VIDEO',
    scoreThreshold: 0.45, maxResults: 3, categoryAllowlist: ['cell phone'] })
  return v => d.detectForVideo(frameOf(v), performance.now()).detections.map(x => ({ label: x.categories?.[0]?.categoryName, score: x.categories?.[0]?.score || 0 }))
}
const headDown = f => {
  if (!f.re || !f.le || !f.nose) return false
  const my = (f.re.y + f.le.y) / 2, d = Math.hypot(f.re.x - f.le.x, f.re.y - f.le.y) || 1
  return (f.nose.y - my) / d > 0.9
}

export const ZERO = { tab_hidden: 0, hidden_s: 0, blur: 0, blur_s: 0, fs_exits: 0, paste_blocked: 0, copy_blocked: 0, bulk_insert: 0, robotic_typing: 0,
  devtools: 0, split_screen: 0, multi_screen: 0, no_face_s: 0, multi_face: 0, look_away_s: 0, camera_off: 0, face_mismatch: 0 }

// English source text; pages render t.p(alert), hi and kn live in lib/i18n/integrity.js phrases.
const MSG = {
  tab_hidden: 'You left the interview tab. This is recorded.',
  tab_light: 'You left the page. This is noted in your session record.',
  blur: 'Another window took focus. Stay on the interview.',
  fs_exits: 'You exited full screen. Return to continue.',
  paste_blocked: 'Pasting is turned off during the interview.',
  paste_light: 'Pasted text is noted in your session record.',
  copy_blocked: 'Copying is turned off during the interview.',
  bulk_insert: 'Text appeared without typing. This is recorded.',
  robotic_typing: 'Typing rhythm looks automated. This is recorded.',
  devtools: 'Developer tools are not allowed during the interview.',
  split_screen: 'The window got smaller. Close other apps and use full screen.',
  multi_face: 'More than one face is visible.',
  no_face: 'We cannot see your face. Look at the camera.',
  look_away: 'Please look at the screen.',
  face_mismatch: 'Your face did not match the one you verified. This is noted for review.',
  camera_virtual: 'A virtual camera was detected. Please use your real camera.',
  camera_frozen: 'Your camera picture looks frozen. Please check your camera.',
  voice_background: 'We hear talking in the background. This is noted for review.',
}

const VIRTUAL = [[/obs/i, 'OBS'], [/manycam/i, 'ManyCam'], [/snap ?camera/i, 'Snap Camera'], [/xsplit/i, 'XSplit'], [/droidcam/i, 'DroidCam'],
  [/epoccam/i, 'EpocCam'], [/iriun/i, 'Iriun'], [/camtwist/i, 'CamTwist'], [/mmhmm/i, 'mmhmm'], [/nvidia broadcast/i, 'NVIDIA Broadcast'],
  [/virtual|vcam|fake|dummy/i, 'virtual']]
// custom elements our own app or the framework add; anything else injected into the page is noted once per tag
const OWN_TAGS = new Set(['next-route-announcer', 'nextjs-portal'])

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
  return async v => d.detectForVideo(frameOf(v), performance.now()).detections.map(x => {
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

function deviceInfo() {
  try {
    return { screen: `${screen.width}x${screen.height}`, cores: navigator.hardwareConcurrency || 0, mem: navigator.deviceMemory || 0,
      touch: (navigator.maxTouchPoints || 0) > 0, device: (navigator.userAgentData?.platform || navigator.platform || '').slice(0, 40) }
  } catch { return {} }
}

export function useIntegrity({ kind, sessionId = null, mode = 'full', active = true, videoRef = null, camera = false, audioStream = null,
  quietRef = null, identityContext = 'interview', identityRef = null, objects = true }) {
  const full = mode === 'full'
  const c = useRef({ ...ZERO })
  const [counts, setCounts] = useState({ ...ZERO })
  const [alert, setAlert] = useState(null)
  const [locked, setLocked] = useState(null)   // reason the room is covered: 'hidden' | 'fullscreen' (full mode only)
  const [face, setFace] = useState(camera ? 'starting' : 'off')
  const keys = useRef([]), lastLen = useRef(0), alertT = useRef(0)
  const t0 = useRef(0), startedAt = useRef(''), buf = useRef([]), meta = useRef(null)

  if (!t0.current && typeof performance !== 'undefined') { t0.current = performance.now(); startedAt.current = new Date().toISOString() }

  // event out: buffered until the session id is known, then straight into the offline safe queue
  const emit = useCallback((type, { start, dur, d } = {}) => {
    const at = start ?? performance.now()
    const ev = { type, t: Math.max(0, Math.round(at - t0.current)), at: new Date(Date.now() - (performance.now() - at)).toISOString(),
      ...(dur != null ? { dur: Math.round(dur * 10) / 10 } : {}), ...(d ? { d } : {}) }
    if (meta.current) push(meta.current, ev)
    else buf.current.push(ev)
  }, [])

  useEffect(() => {
    if (!sessionId || !kind) return
    wire()
    meta.current = { kind, session_id: String(sessionId), mode, started_at: startedAt.current }
    for (const ev of buf.current) push(meta.current, ev)
    buf.current = []
  }, [kind, sessionId, mode])

  const bump = useCallback((k, n = 1, msgKey) => {
    if (k in c.current) c.current[k] += n
    setCounts({ ...c.current })
    if (msgKey !== null && (MSG[msgKey || k])) {
      setAlert(MSG[msgKey || k]); clearTimeout(alertT.current)
      alertT.current = setTimeout(() => setAlert(null), 4000)
    }
  }, [])

  // session start and end, page level signals
  useEffect(() => {
    if (!active) return
    const now = () => performance.now()
    emit('session_start', { d: { mode, consent: true, ...deviceInfo() } })
    if (full && !camera) emit('camera_off')
    let hiddenAt = 0, blurAt = 0, fsAt = 0, offAt = 0, lastMenu = 0, lastSplit = 0, lastDev = 0
    if (window.screen?.isExtended) { bump('multi_screen', 1, null); emit('multi_screen') }
    const inField = el => !!el && (el.closest?.('textarea, input, [contenteditable="true"], .cm-editor') != null)
    const onVis = () => {
      if (document.hidden) { hiddenAt = now(); bump('tab_hidden', 1, null); if (full) setLocked('hidden') }
      else if (hiddenAt) {
        const s = (now() - hiddenAt) / 1000
        bump('hidden_s', Math.round(s), s >= 3 ? (full ? 'tab_hidden' : 'tab_light') : null)
        emit('tab_away', { start: hiddenAt, dur: s }); hiddenAt = 0
      }
    }
    const onBlur = () => { if (!document.hidden) blurAt = now() }
    const onFocus = () => {
      if (!blurAt) return
      const ms = now() - blurAt, st = blurAt; blurAt = 0
      if (ms > 1500) { bump('blur_s', Math.round(ms / 1000), null); bump('blur', 1, full ? undefined : null); emit('window_blur', { start: st, dur: ms / 1000 }) }
    }
    const onFs = () => {
      if (!document.fullscreenEnabled) return
      if (!document.fullscreenElement) { fsAt = now(); if (full) { bump('fs_exits'); setLocked('fullscreen') } }
      else if (fsAt) { emit('fullscreen_exit', { start: fsAt, dur: (now() - fsAt) / 1000 }); fsAt = 0 }
    }
    const clipLen = e => (e.clipboardData?.getData?.('text') || '').length
    const onPaste = e => {
      if (full) { e.preventDefault(); bump('paste_blocked'); emit('paste_blocked', { d: { chars: clipLen(e) } }) }
      else { bump('paste_blocked', 1, 'paste_light'); emit('paste', { d: { chars: clipLen(e) } }) }
    }
    const onCopy = e => {
      const where = inField(e.target) ? 'answer' : 'question'
      if (full) { e.preventDefault(); bump('copy_blocked'); emit('copy_blocked', { d: { where } }) }
      else if (where === 'question') { bump('copy_blocked', 1, null); emit('copy', { d: { where } }) }
    }
    const onDrop = e => { if (full) { e.preventDefault(); bump('paste_blocked'); emit('paste_blocked', { d: { where: 'drop' } }) } }
    const onMenu = e => {
      if (full) e.preventDefault()
      if (now() - lastMenu > 5000) { lastMenu = now(); emit('context_menu') }
    }
    const onKey = e => {
      const k = (e.key || '').toLowerCase()
      if (e.key === 'F12' || ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(k)) || ((e.ctrlKey || e.metaKey) && e.altKey && k === 'i')) {
        if (full) e.preventDefault()
        bump('devtools'); emit('devtools')
      }
    }
    const onResize = () => {
      const small = window.innerWidth < screen.availWidth * 0.75 || window.innerHeight < screen.availHeight * 0.6
      if (small && !document.fullscreenElement && now() - lastSplit > 10000) {
        lastSplit = now(); bump('split_screen', 1, full ? undefined : null); emit('split_screen', { d: { w: window.innerWidth, h: window.innerHeight } })
      }
      // docked developer tools (or a browser side panel) leave a big gap between the window and the page
      if (!document.fullscreenElement && (window.outerWidth - window.innerWidth > 220 || window.outerHeight - window.innerHeight > 260) && now() - lastDev > 60000) {
        lastDev = now(); emit('devtools_open', { d: { w: window.outerWidth - window.innerWidth, h: window.outerHeight - window.innerHeight } })
      }
    }
    const onOff = () => { offAt = now() }
    const onOn = () => { if (offAt) { emit('offline', { start: offAt, dur: (now() - offAt) / 1000 }); offAt = 0 } }
    const onScreen = () => { if (window.screen?.isExtended) { bump('multi_screen', 1, null); emit('multi_screen') } }
    // extensions that inject DOM over the app (answer helpers, overlays): noted once per kind of element
    const seen = new Set()
    const mo = new MutationObserver(list => {
      for (const m of list) for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue
        const tag = n.tagName.toLowerCase()
        let key = null, d = null
        if (tag === 'iframe') {
          let host = ''
          try { host = new URL(n.src || 'about:blank', location.href).host } catch { /* ignore */ }
          if (host && host !== location.host) { key = 'iframe:' + host; d = { tag, host } }
        } else if (tag.includes('-') && !OWN_TAGS.has(tag)) { key = tag; d = { tag } }
        if (key && !seen.has(key)) { seen.add(key); emit('dom_injected', { d }) }
      }
    })
    mo.observe(document.documentElement, { childList: true, subtree: true })
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('blur', onBlur); window.addEventListener('focus', onFocus)
    document.addEventListener('fullscreenchange', onFs)
    document.addEventListener('paste', onPaste, true); document.addEventListener('copy', onCopy, true); document.addEventListener('cut', onCopy, true)
    document.addEventListener('drop', onDrop, true); document.addEventListener('contextmenu', onMenu)
    document.addEventListener('keydown', onKey, true); window.addEventListener('resize', onResize)
    window.addEventListener('offline', onOff); window.addEventListener('online', onOn)
    window.screen?.addEventListener?.('change', onScreen)
    return () => {
      mo.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('blur', onBlur); window.removeEventListener('focus', onFocus)
      document.removeEventListener('fullscreenchange', onFs)
      document.removeEventListener('paste', onPaste, true); document.removeEventListener('copy', onCopy, true); document.removeEventListener('cut', onCopy, true)
      document.removeEventListener('drop', onDrop, true); document.removeEventListener('contextmenu', onMenu)
      document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', onResize)
      window.removeEventListener('offline', onOff); window.removeEventListener('online', onOn)
      window.screen?.removeEventListener?.('change', onScreen)
      if (fsAt) emit('fullscreen_exit', { start: fsAt, dur: (now() - fsAt) / 1000 })
      if (hiddenAt) emit('tab_away', { start: hiddenAt, dur: (now() - hiddenAt) / 1000 })
      emit('session_end', { d: { mode } })
      if (full && document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [active, full, mode, emit, bump]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { c.current.camera_off = camera ? 0 : 1 }, [camera])

  // Camera: faces twice a second (no face, more than one face, looking away, each with a duration),
  // the camera's own name (virtual cameras like OBS), and a frozen or looped picture (frames that never change, or repeat).
  useEffect(() => {
    if (!active || !camera || !videoRef) return
    let stop = false, timer, detect, tickN = 0
    let noFaceAt = 0, awayAt = 0, multiAt = 0, maxFaces = 0, labelChecked = false
    let prev = null, stillAt = 0, frozenFlagged = false
    // phone in view (about once a second, every 2 s on low-end phones), head down glances while the screen is idle, lens covered
    const lowEnd = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 2
    const objEvery = lowEnd ? 2000 : 1000
    let objDet = null, lastObj = 0, phoneAt = 0, phoneHits = 0, phoneMiss = 0, phoneBest = 0
    let lastInput = performance.now(), wasDown = false, downs = [], lastDownFlag = 0, darkAt = 0
    const onInput = () => { lastInput = performance.now() }
    const inputs = ['pointerdown', 'keydown', 'touchstart', 'wheel']
    inputs.forEach(e => window.addEventListener(e, onInput, { passive: true }))
    if (objects) makeObjectDetector().then(d => { if (!stop) objDet = d }).catch(() => { /* offline or blocked: no phone check, nothing else changes */ })
    const endPhone = () => { if (phoneAt) emit('phone_in_frame', { start: phoneAt, dur: (performance.now() - phoneAt) / 1000, d: { score: Math.round(phoneBest * 100) / 100 } }); phoneAt = 0; phoneHits = 0; phoneBest = 0 }
    const hashes = [], loopHits = []
    const cv = document.createElement('canvas'); cv.width = 32; cv.height = 24
    const ctx = cv.getContext('2d', { willReadFrequently: true })
    makeDetector().then(d => { detect = d; setFace('ok') }).catch(() => setFace('unavailable'))
    const end = (startRef, type, extra) => { const s = (performance.now() - startRef) / 1000; emit(type, { start: startRef, dur: s, d: extra }); return s }
    const frameCheck = v => {
      try {
        ctx.drawImage(v, 0, 0, 32, 24)
        const px = ctx.getImageData(0, 0, 32, 24).data
        const y = new Float32Array(768)
        for (let i = 0; i < 768; i++) y[i] = 0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2]
        const now = performance.now()
        let lum = 0
        for (let i = 0; i < 768; i++) lum += y[i]
        lum /= 768
        if (lum < 12) { if (!darkAt) darkAt = now }
        else if (darkAt && lum > 20) { const s = (now - darkAt) / 1000; if (s >= 3) emit('camera_covered', { start: darkAt, dur: s }); darkAt = 0 }
        if (prev) {
          let diff = 0
          for (let i = 0; i < 768; i++) diff += Math.abs(y[i] - prev[i])
          diff /= 768
          // a real sensor always has some noise; a frozen or still image source gives exactly the same frame
          if (diff < 0.35) { if (!stillAt) stillAt = now; if (!frozenFlagged && now - stillAt > 12000) { frozenFlagged = true; bump('camera_off', 0, 'camera_frozen') } }
          else { if (stillAt && frozenFlagged) end(stillAt, 'camera_frozen'); stillAt = 0; frozenFlagged = false }
          // loop: the exact same coarse picture comes back after 3 s or more while the picture is moving in between
          let h = ''
          for (let by = 0; by < 6; by++) for (let bx = 0; bx < 8; bx++) h += (y[(by * 4 + 2) * 32 + bx * 4 + 2] >> 4).toString(16)
          if (diff > 2) {
            if (hashes.some(x => x.h === h && now - x.at > 3000)) loopHits.push(now)
            while (loopHits.length && now - loopHits[0] > 20000) loopHits.shift()
            if (loopHits.length >= 6) { emit('camera_looped', { d: { count: loopHits.length } }); loopHits.length = 0; hashes.length = 0 }
          }
          hashes.push({ h, at: now }); if (hashes.length > 60) hashes.shift()
        }
        prev = y
      } catch { /* cross origin or not ready */ }
    }
    const tick = async () => {
      if (stop) return
      const v = videoRef.current
      if (v && !labelChecked && v.srcObject?.getVideoTracks) {
        labelChecked = true
        const label = v.srcObject.getVideoTracks()[0]?.label || ''
        const hit = VIRTUAL.find(([rx]) => rx.test(label))
        if (hit) { emit('camera_virtual', { d: { brand: hit[1] } }); bump('camera_off', 0, 'camera_virtual') }
      }
      if (v && v.readyState >= 2 && ++tickN % 2 === 0) frameCheck(v)
      if (objDet && v && v.readyState >= 2 && performance.now() - lastObj >= objEvery) {
        lastObj = performance.now()
        try {
          const hit = objDet(v).find(o => o.label === 'cell phone')
          if (hit) {
            phoneMiss = 0; phoneBest = Math.max(phoneBest, hit.score)
            if (++phoneHits >= 2 && !phoneAt) phoneAt = lastObj - objEvery   // seen twice in a row: started a second ago
          } else if (phoneHits && ++phoneMiss >= 2) { endPhone(); phoneMiss = 0 }
        } catch { /* skip */ }
      }
      if (detect && v && v.readyState >= 2) {
        try {
          const fs = await detect(v)
          const now = performance.now()
          if (fs.length === 0) {
            if (!noFaceAt) noFaceAt = now
            const s = (now - noFaceAt) / 1000
            if (s >= 5) { c.current.no_face_s += 0.5; setFace('none'); if (s < 5.5) bump('no_face_s', 0, 'no_face') }   // 5 s grace: low light, a glance away
          } else if (noFaceAt) { if ((now - noFaceAt) / 1000 >= 3) end(noFaceAt, 'no_face'); noFaceAt = 0 }
          if (fs.length > 1) { maxFaces = Math.max(maxFaces, fs.length); if (!multiAt) { multiAt = now; bump('multi_face') } setFace('multi') }
          else if (multiAt) { end(multiAt, 'multi_face', { faces: maxFaces }); multiAt = 0; maxFaces = 0 }
          if (fs.length === 1) {
            const down = headDown(fs[0])
            if (down && !wasDown && now - lastInput > 5000) {
              downs.push(now); downs = downs.filter(x => now - x < 60000)
              if (downs.length >= 3 && now - lastDownFlag > 60000) { lastDownFlag = now; emit('head_down_idle', { d: { glances: downs.length } }); downs = [] }
            }
            wasDown = down
            if (lookingAway(fs[0])) {
              if (!awayAt) awayAt = now
              c.current.look_away_s += 0.5; setFace('away')
              const s = (now - awayAt) / 1000; if (s >= 1.5 && s < 2) bump('look_away_s', 0, 'look_away')
            } else { if (awayAt && (now - awayAt) / 1000 >= 2) end(awayAt, 'look_away'); awayAt = 0; setFace('ok') }
          }
          setCounts({ ...c.current })
        } catch { /* skip frame */ }
      }
      timer = setTimeout(tick, 500)
    }
    tick()
    return () => {
      stop = true; clearTimeout(timer)
      inputs.forEach(e => window.removeEventListener(e, onInput))
      endPhone()
      if (darkAt && (performance.now() - darkAt) / 1000 >= 3) emit('camera_covered', { start: darkAt, dur: (performance.now() - darkAt) / 1000 })
      if (noFaceAt && (performance.now() - noFaceAt) / 1000 >= 3) end(noFaceAt, 'no_face')
      if (awayAt && (performance.now() - awayAt) / 1000 >= 2) end(awayAt, 'look_away')
      if (multiAt) end(multiAt, 'multi_face', { faces: maxFaces })
    }
  }, [active, camera, videoRef, bump, emit, objects])

  // Background voice: only while the candidate is NOT answering by voice and the interviewer is quiet (quietRef).
  // Speech band energy well above the room's noise floor for most of 5 s is noted. Conservative on purpose.
  useEffect(() => {
    if (!active || !audioStream || !audioStream.getAudioTracks?.().length) return
    let ctx, timer, src
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)()
      src = ctx.createMediaStreamSource(audioStream)
      const an = ctx.createAnalyser(); an.fftSize = 1024; src.connect(an)
      const td = new Float32Array(an.fftSize), fd = new Uint8Array(an.frequencyBinCount)
      const hz = ctx.sampleRate / an.fftSize, lo = Math.floor(300 / hz), hi = Math.ceil(3400 / hz)
      let floor = 0.01, win = [], talkAt = 0
      timer = setInterval(() => {
        an.getFloatTimeDomainData(td); an.getByteFrequencyData(fd)
        let s = 0; for (const x of td) s += x * x
        const rms = Math.sqrt(s / td.length)
        let band = 0, all = 1; for (let i = 0; i < fd.length; i++) { all += fd[i]; if (i >= lo && i <= hi) band += fd[i] }
        const quiet = quietRef ? quietRef.current !== false : true
        const voiced = quiet && rms > Math.max(0.02, floor * 3) && band / all > 0.55
        if (!voiced) floor = floor * 0.98 + rms * 0.02
        win.push(voiced ? 1 : 0); if (win.length > 20) win.shift()
        const on = win.reduce((a, b) => a + b, 0)
        const now = performance.now()
        if (!talkAt && on >= 14) talkAt = now - 5000
        else if (talkAt && on <= 4) {
          const d = (now - talkAt) / 1000
          if (d >= 6) { emit('voice_background', { start: talkAt, dur: d }); bump('blur', 0, 'voice_background') }
          talkAt = 0
        }
      }, 250)
    } catch { /* no audio context */ }
    return () => { clearInterval(timer); try { src?.disconnect(); ctx?.close() } catch { /* ignore */ } }
  }, [active, audioStream, quietRef, emit, bump])

  // Attach to the answer box: catches injected text and machine-regular keystrokes.
  const inputProps = {
    onKeyDown: e => {
      if (!e.key || e.key.length !== 1) return
      const now = performance.now(), ks = keys.current
      ks.push(now); if (ks.length > 40) ks.shift()
      if (ks.length === 40) {
        const gaps = ks.slice(1).map((t, i) => t - ks[i])
        const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
        const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length)
        if (sd < 10 && mean < 90) { bump('robotic_typing'); emit('robotic_typing', { d: { cps: Math.round(1000 / mean) } }); keys.current = [] }
      }
    },
    onBeforeInput: e => {
      const t = e.nativeEvent?.inputType || ''
      if (t === 'insertFromPaste' || t === 'insertFromDrop' || (t === 'insertReplacementText' && (e.data || '').length > 25)) {
        if (full) e.preventDefault()
        const bulk = t === 'insertReplacementText'
        bump(bulk ? 'bulk_insert' : 'paste_blocked', 1, full ? undefined : null)
        if (bulk) emit('bulk_insert', { d: { chars: (e.data || '').length } })
      }
    },
    onInputLen: len => {
      // voice dictation legitimately adds words in chunks; only flag huge jumps while typing
      if (len - lastLen.current > 60 && keys.current.length < 3) { bump('bulk_insert', 1, full ? undefined : null); emit('bulk_insert', { d: { chars: len - lastLen.current } }) }
      lastLen.current = len
    },
  }

  // An answer was sent. Typed answers that arrive faster than a person can type are noted (voice answers are not).
  const answered = useCallback((text, ms, { voice = false, item = '' } = {}) => {
    const chars = (text || '').length, secs = Math.max(0.1, (ms || 0) / 1000)
    if (!voice && chars >= 120 && chars / secs > 9) emit('fast_answer', { d: { chars, secs: Math.round(secs), cps: Math.round(chars / secs), item: String(item).slice(0, 40) } })
    lastLen.current = 0
  }, [emit])

  // Anti-proxy check against the enrolled face template (skipped when not enrolled or no camera).
  const ident = useIdentityCheck({ active: active && camera && full, videoRef, context: identityContext, sessionRef: identityRef,
    onResult: r => { if (r.result === 'flag') { bump('face_mismatch'); emit('face_mismatch') } } })

  const enterFullscreen = () => document.documentElement.requestFullscreen?.().then(() => setLocked(l => l === 'fullscreen' ? null : l)).catch(() => {})
  const resume = () => { setLocked(null); if (full && document.fullscreenEnabled && !document.fullscreenElement) enterFullscreen() }
  return { counts, report: () => Object.fromEntries(Object.entries(c.current).map(([k, v]) => [k, Math.round(v)])), alert, locked, resume, enterFullscreen, face, inputProps,
    identity: ident.status, identityLast: ident.last, answered, emit }
}
