'use client'
// On-device face tools for identity checks. The camera image never leaves the device.
// Uses MediaPipe tasks-vision (same package, wasm and CDN as the proctor):
//   Face Landmarker: 478 landmarks + blendshapes, for liveness (blink, head turn) and face geometry.
//   Image Embedder (MobileNet v3 small): a generic appearance vector of the aligned face crop.
// The descriptor is a compact, quantized mix of both. It is NOT a certified face recognition model:
// it can tell clearly different faces apart in decent light, but look-alikes, twins, big changes in
// lighting, glasses or beard can fool it either way. It only raises a flag for a person to review.

export const MP_VER = '1.5.0'
export const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}/wasm`
const LM_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
const EMB_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float32/1/mobilenet_v3_small.tflite'
export const VERSION = 'geo1+mnv3s'

// Combined score at or above this counts as the same person. Calibrated on 15 synthetic (generated) faces,
// each under crop, scale, light, blur, tilt and 320x240 changes (about 4000 pairs): same face median 0.95,
// different faces median 0.17. At 0.62 about 1% of same-face pairs were flagged and about 3.5% of
// different-face pairs passed. Real cameras, days and lighting will be worse. Kept in step with
// THRESHOLD in backend/app/identity.py.
export const THRESHOLD = 0.62

let _files, _emb
const _lm = {}
function files() {
  return (_files ||= import('@mediapipe/tasks-vision').then(async m => ({ m, fs: await m.FilesetResolver.forVisionTasks(MP_WASM) }))
    .catch(e => { _files = null; throw e }))
}
export function loadLandmarker(mode = 'VIDEO') {
  return (_lm[mode] ||= files().then(({ m, fs }) => m.FaceLandmarker.createFromOptions(fs, {
    baseOptions: { modelAssetPath: LM_MODEL, delegate: 'CPU' }, runningMode: mode, numFaces: 2, outputFaceBlendshapes: true,
    minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5,
  })).catch(e => { delete _lm[mode]; throw e }))
}
// Optional: if it fails (offline, very old phone) the descriptor falls back to geometry only.
export function loadEmbedder() {
  return (_emb ||= files().then(({ m, fs }) => m.ImageEmbedder.createFromOptions(fs, {
    baseOptions: { modelAssetPath: EMB_MODEL, delegate: 'CPU' }, runningMode: 'IMAGE', l2Normalize: true,
  })).catch(() => null))
}

let _ts = 0
const stamp = () => (_ts = Math.max(_ts + 1, performance.now()))   // VIDEO mode needs rising timestamps
export function detect(lm, src, mode = 'VIDEO') {
  return mode === 'VIDEO' ? lm.detectForVideo(src, stamp()) : lm.detect(src)
}

// Rigid points only (eyes, nose, face outline, chin, forehead). Mouth and brows move with expression.
const GEO = [33, 133, 362, 263, 168, 6, 4, 1, 2, 98, 327, 10, 152, 234, 454, 132, 361, 58, 288]
const size = src => [src.videoWidth || src.naturalWidth || src.width, src.videoHeight || src.naturalHeight || src.height]

// One frame -> what the face is doing. null when there is no face.
export function read(res, src) {
  const faces = res?.faceLandmarks || []
  if (!faces.length) return { faces: 0 }
  const [W, H] = size(src)
  const p = faces[0].map(l => [l.x * W, l.y * H, l.z * W])
  const bs = Object.fromEntries((res.faceBlendshapes?.[0]?.categories || []).map(c => [c.categoryName, c.score]))
  const L = p[234], R = p[454], N = p[1]
  const yaw = (N[0] - L[0]) / ((R[0] - L[0]) || 1) - 0.5     // about 0 facing the camera, +-0.2 or more when turned
  const roll = Math.atan2(p[263][1] - p[33][1], p[263][0] - p[33][0])
  const iod = Math.hypot(p[263][0] - p[33][0], p[263][1] - p[33][1])
  return {
    faces: faces.length, p, yaw, roll, iod, W, H,
    blink: ((bs.eyeBlinkLeft || 0) + (bs.eyeBlinkRight || 0)) / 2,
    neutral: (bs.jawOpen || 0) < 0.3,   // an open jaw moves the chin points; a smile barely moves the rigid points
  }
}
export const frontal = f => f && f.faces >= 1 && Math.abs(f.yaw) < 0.09 && Math.abs(f.roll) < 0.25 && f.blink < 0.4 && f.iod > 24

// Face geometry: log of every pairwise 3D distance between the rigid points, over the eye distance.
export function geometry(f) {
  const P = GEO.map(i => f.p[i]), iod = Math.hypot(...[0, 1, 2].map(k => f.p[263][k] - f.p[33][k])) || 1
  const out = []
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++)
    out.push(Math.log(Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1], P[i][2] - P[j][2]) / iod + 1e-6))
  return out
}

// Aligned face crop (eyes level, face filling the square) for the appearance vector.
let _cv
function crop(f, src) {
  const xs = f.p.map(q => q[0]), ys = f.p.map(q => q[1])
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2
  const s = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.05
  const cv = (_cv ||= document.createElement('canvas')); cv.width = cv.height = 160
  const g = cv.getContext('2d', { willReadFrequently: true })
  g.fillStyle = '#808080'; g.fillRect(0, 0, 160, 160)
  g.save(); g.translate(80, 80); g.rotate(-f.roll); g.scale(160 / s, 160 / s); g.translate(-cx, -cy)
  g.drawImage(src, 0, 0); g.restore()
  return cv
}
export function appearance(emb, f, src) {
  if (!emb) return null
  try { return Array.from(emb.embed(crop(f, src)).embeddings[0].floatEmbedding) } catch { return null }
}

const mean = vs => vs[0].map((_, k) => vs.reduce((a, v) => a + v[k], 0) / vs.length)
const unit = v => { const n = Math.hypot(...v) || 1; return v.map(x => x / n) }
export function makeDescriptor(geos, apps) {
  const a = apps.filter(Boolean)
  return { g: mean(geos), a: a.length ? unit(mean(a)) : null }
}

// Similarity 0..1. Geometry: distance of the log-ratio vectors. Appearance: cosine, stretched.
const GEO_SIGMA = 0.045, APP_LO = 0.55, APP_HI = 0.9
export function similarity(x, y) {
  const n = Math.min(x.g.length, y.g.length)
  let d = 0
  for (let k = 0; k < n; k++) d += (x.g[k] - y.g[k]) ** 2
  const geo = Math.exp(-((Math.sqrt(d / n) / GEO_SIGMA) ** 2))
  if (!x.a || !y.a || x.a.length !== y.a.length) return { score: geo, geo, app: null }
  let c = 0
  for (let k = 0; k < x.a.length; k++) c += x.a[k] * y.a[k]
  const app = Math.min(1, Math.max(0, (c - APP_LO) / (APP_HI - APP_LO)))
  return { score: 0.45 * geo + 0.55 * app, geo, app, cos: c }
}

// Template: "<version>|<int16 geometry b64>|<int8 appearance b64>". Not a photo; a face cannot be rebuilt from it.
const b64 = u8 => btoa(String.fromCharCode(...u8))
const unb64 = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0))
export function encode(d) {
  const g = new Int16Array(d.g.map(v => Math.max(-32767, Math.min(32767, Math.round(v * 8000)))))
  let a = ''
  if (d.a) {
    const m = Math.max(...d.a.map(Math.abs)) || 1
    a = b64(new Uint8Array(new Int8Array(d.a.map(v => Math.round(v / m * 127))).buffer))
  }
  return `${VERSION}|${b64(new Uint8Array(g.buffer))}|${a}`
}
export function decode(t) {
  const [v, g, a] = String(t || '').split('|')
  if (v !== VERSION || !g) return null
  const gb = unb64(g), ab = a ? unb64(a) : null
  return { g: Array.from(new Int16Array(gb.buffer, 0, gb.length >> 1), x => x / 8000), a: ab ? unit(Array.from(new Int8Array(ab.buffer))) : null }
}

// Liveness: look straight (descriptor frames), blink, turn to one side, then the other.
// A printed photo cannot blink or turn; a replayed video of the person still could (see docs).
export const STEPS = ['straight', 'blink', 'turn1', 'turn2', 'done']
export function newLive() { return { step: 'straight', geos: [], apps: [], closed: false, side: 0, multi: false, at: 0 } }
// getApp(): appearance vector of this frame, called for a few of the straight frames.
export function liveStep(s, f, getApp) {
  s = { ...s, multi: (f?.faces || 0) > 1 }
  if (!f || f.faces !== 1) return s
  if (s.step === 'straight') {
    if (frontal(f) && f.neutral) {
      s.geos = [...s.geos, geometry(f)]
      if (getApp && s.geos.length % 3 === 0) s.apps = [...s.apps, getApp()]
    }
    if (s.geos.length >= 12) s.step = 'blink'
  } else if (s.step === 'blink') {
    if (f.blink > 0.5) s.closed = true
    else if (s.closed && f.blink < 0.25) s.step = 'turn1'
  } else if (s.step === 'turn1') {
    if (Math.abs(f.yaw) > 0.17) { s.side = Math.sign(f.yaw); s.step = 'turn2' }
  } else if (s.step === 'turn2') {
    if (f.yaw * s.side < -0.17) s.step = 'done'
  }
  return s
}

// Small camera streams (the interview uses 320x240) are copied to a canvas at least 640 wide:
// the landmarker misses small faces in low resolution video frames.
let _fr
export function frameOf(video) {
  const w = video.videoWidth, h = video.videoHeight, k = w && w < 640 ? 640 / w : 1
  const cv = (_fr ||= document.createElement('canvas'))
  if (cv.width !== Math.round(w * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k) }
  cv.getContext('2d').drawImage(video, 0, 0, cv.width, cv.height)
  return cv
}

// Sample a few frames from a running video and compare with the enrolled template.
// Returns { similarity, result: 'pass' | 'flag' | 'no_face' }. Takes about 3 seconds.
export async function checkVideo(video, template, { frames = 8, gap = 350 } = {}) {
  const ref = typeof template === 'string' ? decode(template) : template
  if (!ref) throw new Error('bad template')
  const [lm, emb] = await Promise.all([loadLandmarker('VIDEO'), ref.a ? loadEmbedder() : null])
  const got = []
  for (let i = 0; i < frames; i++) {
    if (video.readyState >= 2) {
      try {
        const src = frameOf(video)
        const f = read(detect(lm, src), src)
        if (f.faces === 1 && Math.abs(f.yaw) < 0.12 && f.blink < 0.45 && f.iod > 14)
          got.push(similarity({ g: geometry(f), a: emb ? appearance(emb, f, src) : null }, ref).score)
      } catch { /* skip frame */ }
    }
    await new Promise(r => setTimeout(r, gap))
  }
  if (!got.length) return { similarity: null, result: 'no_face' }
  // second best frame, so one lucky frame cannot hide a swap and one bad frame cannot raise a flag
  got.sort((x, y) => y - x)
  const sim = got[Math.min(1, got.length - 1)]
  return { similarity: Math.round(sim * 1000) / 1000, result: sim >= THRESHOLD ? 'pass' : 'flag' }
}
