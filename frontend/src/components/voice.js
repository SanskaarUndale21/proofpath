'use client'
// Voice for the interview room.
// Speaker: natural neural voices from the server first (Hindi, Kannada, Indian English), then the device's own voice.
//   When a real-time human avatar is connected, the audio is streamed into it so the face speaks it with lip sync.
//   Text is spoken sentence by sentence with a watchdog, because Chrome can stop long utterances without firing onend.
// Listener, best first: 'stream' realtime speech to text (Sarvam, through the API's WebSocket proxy, live partial words;
//   only where the API runs as a long lived server), then 'chunks' (Sarvam over plain HTTP: short PCM windows of the
//   current phrase, works on serverless hosts), then Web Speech recognition where available (Chrome, Edge, Safari),
//   then record phrases and transcribe on the server (Gemini). Language is the one passed in (the speak picker), never
//   the UI language, and nothing is ever translated. Silence is never sent. Nothing here ever submits an answer.
//   Each recognition session is a fresh object so a late 'end' from an old session can never kill the new one.
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, authToken } from '@/lib/api'
import { SPEECH_LANG } from '@/lib/i18n'

let ctx = null
export const audioCtx = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)())

// The real-time avatar registers a sink: (AudioBuffer, AudioContext) => Promise resolved when the face has said it,
// and a clear function that stops what the face is saying (barge-in). The sink owns the one audible path:
// the avatar's own WebRTC audio, or (if that cannot play) the same clip played here with the face's audio muted.
let sink = null, sinkClear = null
export const setAvatarSink = (fn, clear = null) => { sink = fn; sinkClear = fn ? clear : null }
export const hasAvatarSink = () => !!sink

// Which path made each sound: 'simli' | 'local' | 'local+lips' | 'device' | 'none'. For debugging and tests.
export function voiceLog(path, extra = {}) {
  const e = { path, at: Date.now(), ...extra }
  try { (window.__voiceLog ||= []).push(e); console.info('[voice]', path, JSON.stringify(extra)) } catch { }
}

// Neural clips are cached by (text, lang, persona): fillers and repeats play instantly.
const clipCache = new Map()
async function fetchClip(text, lang, persona, ms = 9000) {
  const key = lang + '|' + persona + '|' + text
  if (clipCache.has(key)) return clipCache.get(key)
  const p = (async () => {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms)
    try {
      const r = await api.tts({ text, lang, persona }, ctl.signal)
      if (r.status !== 200) throw new Error('no cloud voice ' + r.status)
      return await audioCtx().decodeAudioData(await r.arrayBuffer())
    } finally { clearTimeout(to) }
  })()
  clipCache.set(key, p)
  p.catch(() => clipCache.delete(key))
  if (clipCache.size > 80) clipCache.delete(clipCache.keys().next().value)
  return p
}
export const prefetchVoice = (text, lang, persona) => sentences(text).forEach(s => fetchClip(s, lang, persona).catch(() => {}))

// Call from a click handler (a user gesture) before the room opens, or the first question plays silently.
export function unlockAudio() {
  try {
    const ac = audioCtx(); ac.resume()
    const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(0)
  } catch { /* no web audio */ }
  try {
    const u = new SpeechSynthesisUtterance(' '); u.volume = 0; window.speechSynthesis?.speak(u)
  } catch { /* no speech synthesis */ }
}

const sentences = text => (text.match(/[^.!?।]+[.!?।]*\s*/g) || [text]).map(s => s.trim()).filter(Boolean)
  .reduce((acc, s) => { if (acc.length && acc[acc.length - 1].length < 40) acc[acc.length - 1] += ' ' + s; else acc.push(s); return acc }, [])

function loadVoices() {
  return new Promise(res => {
    const ss = window.speechSynthesis; if (!ss) return res([])
    const v = ss.getVoices(); if (v.length) return res(v)
    const done = () => res(ss.getVoices())
    ss.addEventListener?.('voiceschanged', done, { once: true }); setTimeout(done, 1500)
  })
}

const MALE = /(male|ravi|hemant|prabhat|madhur|rishi|gagan|david|mark|guy|daniel|george|james|arjun|kumar)/i
const FEMALE = /(female|heera|kalpana|swara|neerja|veena|lekha|sapna|zira|aria|samantha|jenny|sonia)/i
// Best voice for a language: exact locale, then natural/neural voices, then Google, then gender.
export async function pickVoice(lang, gender) {
  const vs = await loadVoices(), want = SPEECH_LANG[lang], base = want.split('-')[0]
  let best = null, top = -1
  for (const v of vs) {
    const l = (v.lang || '').replace('_', '-')
    let s = l === want ? 100 : l.startsWith(base) ? 70 : lang === 'en' && l.startsWith('en') ? (l === 'en-GB' ? 45 : 40) : -1
    if (s < 0) continue
    if (/natural|neural|online|premium|enhanced/i.test(v.name)) s += 40
    if (/google/i.test(v.name)) s += 20
    if ((gender === 'm' ? MALE : FEMALE).test(v.name)) s += 15
    else if ((gender === 'm' ? FEMALE : MALE).test(v.name)) s -= 10
    if (/compact|espeak/i.test(v.name)) s -= 30
    if (s > top) { top = s; best = v }
  }
  return best
}

export function useSpeaker(lang, persona = 'meera') {
  const [open, setOpen] = useState(0), [wide, setWide] = useState(.5), [speaking, setSpeaking] = useState(false)
  const [noVoice, setNoVoice] = useState(false), [deviceVoice, setDeviceVoice] = useState(false)
  const raf = useRef(0), src = useRef(null), stopped = useRef(false)
  const gender = persona === 'arjun' ? 'm' : 'f'
  useEffect(() => () => { cancelAnimationFrame(raf.current); window.speechSynthesis?.cancel(); try { src.current?.stop() } catch { } }, [])

  async function cloud(parts) {
    const ac = audioCtx(); await Promise.race([ac.resume(), new Promise(r => setTimeout(r, 800))])
    const get = async t => { try { return await fetchClip(t, lang, persona) } catch { return await fetchClip(t, lang, persona, 12000) } }  // one retry
    const jobs = parts.map(get)   // fetch all sentences at once, play in order
    jobs.forEach(j => j.catch(() => {}))
    try { await jobs[0] } catch (e) { voiceLog('tts-failed', { err: String(e?.message || e) }); return false }
    const an = ac.createAnalyser(); an.fftSize = 1024; an.connect(ac.destination)
    const td = new Uint8Array(an.fftSize), fd = new Uint8Array(an.frequencyBinCount)
    let sm = 0
    const tick = () => {
      an.getByteTimeDomainData(td); an.getByteFrequencyData(fd)
      let e = 0; for (const v of td) e += ((v - 128) / 128) ** 2
      sm = sm * .45 + Math.min(1, Math.sqrt(e / td.length) * 5.5) * .55
      let lo = 0, hi = 0; for (let i = 2; i < 40; i++) lo += fd[i]; for (let i = 40; i < 160; i++) hi += fd[i]
      setOpen(sm); setWide(Math.min(1, (hi / 120) / ((lo / 38) + 1) * 1.6))
      raf.current = requestAnimationFrame(tick)
    }
    tick()
    for (let i = 0; i < jobs.length && !stopped.current; i++) {
      let buf
      try { buf = await jobs[i] } catch { voiceLog('tts-failed', { sentence: i }); continue }   // skip a sentence, never switch voices mid-question
      if (stopped.current) break
      if (sink) {
        try { await sink(buf, ac, i === jobs.length - 1); continue } catch (e) { voiceLog('sink-failed', { err: String(e?.message || e) }) }
      }
      voiceLog('local', { secs: +buf.duration.toFixed(2) })
      await new Promise(res => { const s = ac.createBufferSource(); s.buffer = buf; s.connect(an); s.onended = res; src.current = s; s.start() })
    }
    return true
  }

  async function device(parts) {
    const ss = window.speechSynthesis
    setDeviceVoice(true); voiceLog('device', { n: parts.length })
    const v = await pickVoice(lang, gender)
    if (!ss || (!v && lang !== 'en')) { setNoVoice(true); await new Promise(r => setTimeout(r, Math.min(9000, parts.join(' ').length * 60))); return }
    let wordAt = 0, t0 = performance.now()
    const tick = () => {
      const t = (performance.now() - t0) / 1000
      const env = wordAt ? Math.max(.25, 1 - (performance.now() - wordAt) / 1000 * 1.4) : 1
      setOpen(env * (.2 + .6 * Math.abs(Math.sin(t * 10.5)) * (.6 + .4 * Math.sin(t * 2.7)))); setWide(.5 + .3 * Math.sin(t * 3.3))
      raf.current = requestAnimationFrame(tick)
    }
    tick()
    for (const p of parts) {
      if (stopped.current) break
      await new Promise(resolve => {
        const u = new SpeechSynthesisUtterance(p)
        if (v) u.voice = v
        u.lang = v?.lang || SPEECH_LANG[lang]; u.rate = lang === 'en' ? 1 : .95; u.pitch = gender === 'm' ? .9 : 1.05
        const guard = setTimeout(resolve, 2500 + p.length * 95)   // watchdog: never hang the room
        u.onboundary = () => { wordAt = performance.now() }
        u.onend = u.onerror = () => { clearTimeout(guard); resolve() }
        ss.speak(u)
      })
    }
  }

  const say = useCallback(async text => {
    stopped.current = false; setSpeaking(true)
    window.speechSynthesis?.cancel()
    const parts = sentences(text)
    try {
      if (!(await cloud(parts)) && !stopped.current) {
        // The avatar is live: never put a second, robotic voice over its face. Captions carry the question instead.
        if (sink) { setNoVoice(true); voiceLog('none', { why: 'tts failed while avatar live' }); await new Promise(r => setTimeout(r, Math.min(6000, text.length * 45))) }
        else await device(parts)
      }
    }
    catch { /* never block the interview on audio */ }
    finally { cancelAnimationFrame(raf.current); setOpen(0); setSpeaking(false) }
  }, [lang, persona])
  const stop = () => {
    stopped.current = true; window.speechSynthesis?.cancel(); try { src.current?.stop() } catch { }
    try { sinkClear?.() } catch { }
    cancelAnimationFrame(raf.current); setOpen(0); setSpeaking(false)
  }
  const prefetch = useCallback(text => prefetchVoice(text, lang, persona), [lang, persona])
  return { say, stop, prefetch, open, wide, speaking, noVoice, deviceVoice }
}

// Sarvam speech to text, as the API reports it (SARVAM_API_KEY set on the server). Asked once per page load.
//   stream: WebSocket proxy (local / long lived servers; serverless hosts have no WebSockets). chunks: HTTP windows.
let sttCap = null
const NO_CAP = { stream: false, chunks: false }
const sttCaps = () => (sttCap ||= api.health().then(h => ({ stream: !!h?.stt_stream, chunks: !!h?.stt_sarvam })).catch(() => { sttCap = null; return NO_CAP }))
// chunks mode: a phrase ends on this much quiet; its first partial goes out at FIRST ms, then every PARTIAL ms;
// long phrases are cut at a soft pause after SOFT ms, or at HARD ms regardless
const SEG_PAUSE_MS = 600, SEG_FIRST_MS = 1000, SEG_PARTIAL_MS = 1300, SEG_SOFT_MAX_MS = 6000, SEG_HARD_MAX_MS = 9000
const pcmB64 = frames => {
  let n = 0; for (const f of frames) n += f.byteLength
  const u = new Uint8Array(n); let o = 0
  for (const f of frames) { u.set(new Uint8Array(f), o); o += f.byteLength }
  let bin = ''; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000))
  return btoa(bin)
}
const workletLoad = new WeakMap()
const HANG_MS = 1400     // keep sending this long after the voice drops, so the server sees the pause that ends a sentence
const PRE_CHUNKS = 3     // 300 ms kept from before the voice starts, so first syllables are not cut
// ScriptProcessor fallback for browsers without AudioWorklet: same downsampling as public/stt-worklet.js.
function pcm16Downsampler(rate, emit) {
  const ratio = rate / 16000; let t = 0, sum = 0, cnt = 0, out = new Int16Array(1600), n = 0, sq = 0
  return ch => {
    for (let i = 0; i < ch.length; i++) {
      sum += ch[i]; cnt++; t += 1
      if (t >= ratio) {
        t -= ratio; const v = Math.max(-1, Math.min(1, sum / cnt)); sum = 0; cnt = 0; sq += v * v
        out[n++] = v < 0 ? v * 0x8000 : v * 0x7fff
        if (n === out.length) { emit(out.buffer, Math.sqrt(sq / n)); out = new Int16Array(1600); n = 0; sq = 0 }
      }
    }
  }
}

const blobToB64 = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(b) })

export function useListener(lang) {
  const [mode, setModeS] = useState(null)          // 'stream' | 'chunks' | 'browser' | 'server' | null (no mic support)
  // refs, not state, inside start/stop: callers keep the hook's first-render functions (e.g. an effect that
  // runs once), and a stale `mode` of null there silently stopped the mic from ever starting.
  const modeRef = useRef(null), langRef = useRef(lang); langRef.current = lang
  const setMode = m => { modeRef.current = m; setModeS(m) }
  const [text, setTextS] = useState(''), [on, setOn] = useState(false), [hearing, setHearing] = useState(false)
  const [lastAt, setLastAt] = useState(0), [firstAt, setFirstAt] = useState(0), [error, setError] = useState(null), [level, setLevel] = useState(0)
  const textRef = useRef(''), want = useRef(false), rec = useRef(null), base = useRef(''), sess = useRef(0)
  const media = useRef(null), mr = useRef(null), vad = useRef(0), browserOk = useRef(false), heardAt = useRef(0), fails = useRef(0), watchSet = useRef(false)
  const baseMode = useRef(null), streamOk = useRef(false), streamDead = useRef(false), streamRef = useRef(null)
  const chunkOk = useRef(false), chunkDead = useRef(false), chunkRef = useRef(null)
  const bestMode = () => streamOk.current && !streamDead.current ? 'stream' : chunkOk.current && !chunkDead.current ? 'chunks' : baseMode.current

  useEffect(() => {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition
    const srv = !!(window.MediaRecorder && navigator.mediaDevices?.getUserMedia)
    const force = (() => { try { return localStorage.getItem('pp_stt') } catch { return null } })()   // 'server' to skip browser speech
    const m = R && force !== 'server' ? 'browser' : srv ? 'server' : null
    baseMode.current = m; setMode(m)
    const can = !!(navigator.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext))
    if (can && force !== 'server' && force !== 'browser') sttCaps().then(c => {
      streamOk.current = c.stream && !!window.WebSocket && force !== 'chunks'; chunkOk.current = c.chunks
      if (!want.current) setMode(bestMode())
    })
  }, [])
  const setText = t => { textRef.current = t; setTextS(t) }

  function startBrowser() {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition
    const id = ++sess.current
    const r = new R(); r.lang = SPEECH_LANG[langRef.current]; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1
    base.current = textRef.current ? textRef.current + ' ' : ''
    // Watchdog: some browsers expose speech recognition but have no working speech service (no network to it,
    // Brave, some Edge setups). Sound is heard but no words ever arrive. Then switch to server transcription.
    const fallback = (reason = 'no words from browser speech') => {
      if (browserOk.current || !want.current || modeRef.current !== 'browser') return
      voiceLog('mic-fallback', { reason })
      setMode('server'); sess.current++
      // let the browser recognizer release the microphone first, or getUserMedia can wait on it
      const r0 = rec.current; let go = false
      const next = () => { if (go) return; go = true; setTimeout(() => want.current && startServer(), 150) }
      if (r0) { r0.onend = next; try { r0.abort() } catch { next() } setTimeout(next, 1500) } else next()
    }
    r.onsoundstart = r.onspeechstart = () => {
      if (id !== sess.current) return
      setHearing(true)
      if (!browserOk.current && !heardAt.current) { heardAt.current = Date.now(); voiceLog('mic-sound'); setTimeout(fallback, 9000) }
    }
    r.onspeechend = () => { if (id === sess.current) setHearing(false) }
    r.onresult = e => {
      if (id !== sess.current) return
      let fin = '', mid = ''
      for (const res of e.results) (res.isFinal ? (fin += res[0].transcript + ' ') : (mid += res[0].transcript))
      if (!(fin + mid).trim()) return          // empty results (seen when the speech service is unreachable)
      browserOk.current = true
      const now = Date.now(); setFirstAt(f => f || now); setLastAt(now); setHearing(true)
      setText((base.current + fin + mid).replace(/\s+/g, ' ').trim())
    }
    r.onerror = e => {
      if (id !== sess.current) return
      if (e.error !== 'no-speech' && e.error !== 'aborted') voiceLog('mic-error', { error: e.error })
      if (e.error === 'service-not-allowed') { fallback('browser speech service not allowed'); return }   // e.g. Brave, Opera: no speech service
      if (e.error === 'not-allowed') { want.current = false; setError('blocked'); setOn(false) }
      else if (e.error === 'audio-capture') { want.current = false; setError('nomic'); setOn(false) }
      else if (e.error === 'network' || e.error === 'language-not-supported') { setMode('server'); sess.current++; setTimeout(() => want.current && startServer(), 100) }
      // 'no-speech' and 'aborted' are normal: onend restarts
    }
    r.onend = () => {
      if (id !== sess.current) return             // a stale session: ignore
      setHearing(false)
      if (want.current) setTimeout(() => { if (want.current && id === sess.current) startBrowser() }, 250)
      else setOn(false)
    }
    // Second watchdog: some browsers never even report sound (speech service missing or silently blocked).
    // Measure the mic level ourselves: if the person has been speaking for ~2.5 s and no words came back,
    // switch to server transcription. Silence while thinking never triggers it.
    if (!watchSet.current && !browserOk.current) {
      watchSet.current = true
      ;(async () => {
        try {
          media.current ||= await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
          const ac = audioCtx(), an = ac.createAnalyser(); an.fftSize = 512
          ac.createMediaStreamSource(media.current).connect(an)
          const td = new Uint8Array(an.fftSize); let talk = 0, last = performance.now()
          const tick = () => {
            if (browserOk.current || !want.current || modeRef.current !== 'browser') return
            an.getByteTimeDomainData(td); let e = 0; for (const v of td) e += ((v - 128) / 128) ** 2
            const now = performance.now(), lvl = Math.min(1, Math.sqrt(e / td.length) * 6)
            if (lvl > .18) talk += now - last
            last = now
            if (talk > 6000) { fallback('speech heard, no words from browser'); return }
            requestAnimationFrame(tick)
          }
          tick()
        } catch { }
      })()
    }
    rec.current = r
    try { r.start(); setOn(true); setError(null) } catch { setTimeout(() => want.current && id === sess.current && startBrowser(), 400) }
  }

  // Server mode: record, detect pauses by loudness, send each phrase for transcription.
  async function startServer() {
    const id = ++sess.current
    voiceLog('mic-server-start', { want: want.current })
    try {
      const ask = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      const timed = () => Promise.race([ask(), new Promise((_, no) => setTimeout(() => no(new Error('mic timeout')), 4000))])
      media.current ||= await timed().catch(e => e.message === 'mic timeout' ? timed() : Promise.reject(e))
    } catch (e) { voiceLog('mic-server-fail', { err: e.name + ' ' + e.message }); want.current = false; setError(e.name === 'NotFoundError' ? 'nomic' : 'blocked'); setOn(false); return }
    const ac = audioCtx(); await Promise.race([ac.resume(), new Promise(r => setTimeout(r, 800))])
    const srcN = ac.createMediaStreamSource(media.current), an = ac.createAnalyser(); an.fftSize = 512; srcN.connect(an)
    const td = new Uint8Array(an.fftSize)
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(m => MediaRecorder.isTypeSupported?.(m)) || ''
    let chunks = [], spoke = false, quietSince = 0, frames = 0, committed = '', inflight = false, lastPeek = 0, phrase = 0
    // live text while the person is still talking: send what they said so far every ~1.5 s
    const peek = async () => {
      if (inflight || !spoke || chunks.length < 8) return
      inflight = true; lastPeek = Date.now(); const ph = phrase
      try {
        const blob = new Blob(chunks, { type: mr.current?.mimeType || mime || 'audio/webm' })
        const { text: t } = await api.stt({ audio_b64: await blobToB64(blob), mime: blob.type, lang: langRef.current })
        if (t && id === sess.current && ph === phrase && t.split(/\s+/).length <= chunks.length * 1.2) setText(((committed ? committed + ' ' : '') + t).trim())
      } catch { } finally { inflight = false }
    }
    const begin = () => { phrase++; committed = textRef.current || ''; chunks = []; spoke = false; const m = new MediaRecorder(media.current, mime ? { mimeType: mime } : {}); m.ondataavailable = e => e.data.size && chunks.push(e.data); m.onstop = flush; mr.current = m; m.start(250) }
    const flush = async () => {
      phrase++   // any live peek still in flight is now stale
      const blob = new Blob(chunks, { type: mr.current?.mimeType || mime || 'audio/webm' })
      voiceLog('mic-flush', { spoke, size: blob.size })
      if (spoke && blob.size > 2000) {
        try {
          const { text: t } = await api.stt({ audio_b64: await blobToB64(blob), mime: blob.type, lang: langRef.current })
          if (t) { const now = Date.now(); setFirstAt(f => f || now); setLastAt(now); setText(((committed ? committed + ' ' : '') + t).trim()); setError(null); fails.current = 0 }
        } catch (e) {
          voiceLog('mic-server-error', { err: e.message })
          // the speech service is down: stop recording instead of failing on every phrase, ask to type
          if (++fails.current >= 2 || /unavailable/i.test(e.message)) { want.current = false; sess.current++; cancelAnimationFrame(vad.current); setOn(false); setHearing(false); setError('server'); return }
          setError('server')
        }
      }
      if (want.current && id === sess.current) begin()
    }
    const loop = () => {
      if (id !== sess.current) return
      an.getByteTimeDomainData(td); let e = 0; for (const v of td) e += ((v - 128) / 128) ** 2
      const lvl = Math.min(1, Math.sqrt(e / td.length) * 6); setLevel(lvl)
      const now = Date.now()
      if (lvl > .08) { spoke = true; quietSince = 0; setHearing(true); setLastAt(now); setFirstAt(f => f || now) }
      else { setHearing(false); if (spoke && !quietSince) quietSince = now; if (spoke && quietSince && now - quietSince > 900 && mr.current?.state === 'recording') { quietSince = 0; mr.current.stop() } }
      if (spoke && now - lastPeek > 1500 && mr.current?.state === 'recording') peek()
      vad.current = requestAnimationFrame(loop)
    }
    begin(); loop(); setOn(true); setError(null)
  }

  // Stream mode: mic -> 16 kHz PCM (AudioWorklet, ScriptProcessor fallback) -> WebSocket -> Sarvam realtime STT.
  // Partial words show live in the answer box (text so far + current partial); each final replaces its partial.
  // Silence is not sent (simple loudness VAD with a short hangover), to save data on patchy networks.
  function untap(s) {
    for (const n of [s.src, s.node, s.sinkG, s.an]) { try { n.disconnect() } catch { } }
    if (s.node.port) s.node.port.onmessage = null
    s.node.onaudioprocess = null
  }
  // mic -> 16 kHz mono PCM in 100 ms frames (AudioWorklet, ScriptProcessor fallback) + the level meter.
  // Shared by 'stream' and 'chunks'. Returns null (and shows the mic error) when the mic cannot be opened.
  async function tapPcm(id, onChunk, tag) {
    try {
      const ask = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
      const timed = () => Promise.race([ask(), new Promise((_, no) => setTimeout(() => no(new Error('mic timeout')), 4000))])
      media.current ||= await timed().catch(e => e.message === 'mic timeout' ? timed() : Promise.reject(e))
    } catch (e) {
      voiceLog('mic-' + tag + '-fail', { err: e.name + ' ' + e.message })
      if (id === sess.current) { want.current = false; setError(e.name === 'NotFoundError' ? 'nomic' : 'blocked'); setOn(false) }
      return null
    }
    if (id !== sess.current) return null
    const ac = audioCtx(); await Promise.race([ac.resume(), new Promise(r => setTimeout(r, 800))])
    if (id !== sess.current) return null
    const src = ac.createMediaStreamSource(media.current), sinkG = ac.createGain(); sinkG.gain.value = 0
    let node
    try {
      if (!ac.audioWorklet || !window.AudioWorkletNode) throw new Error('no worklet')
      if (!workletLoad.has(ac)) workletLoad.set(ac, ac.audioWorklet.addModule('/stt-worklet.js').catch(e => { workletLoad.delete(ac); throw e }))
      await workletLoad.get(ac)
      node = new AudioWorkletNode(ac, 'pp-pcm16', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' })
      node.port.onmessage = e => onChunk(e.data.pcm, e.data.rms)
    } catch {
      node = ac.createScriptProcessor(4096, 1, 1)
      const down = pcm16Downsampler(ac.sampleRate, onChunk)
      node.onaudioprocess = e => down(e.inputBuffer.getChannelData(0))
    }
    if (id !== sess.current) { try { src.disconnect() } catch { } return null }
    src.connect(node); node.connect(sinkG); sinkG.connect(ac.destination)   // muted sink: keeps the node pulled, plays nothing
    const an = ac.createAnalyser(); an.fftSize = 512; src.connect(an)
    const td = new Uint8Array(an.fftSize)
    const meter = () => {
      if (id !== sess.current) return
      an.getByteTimeDomainData(td); let e = 0; for (const v of td) e += ((v - 128) / 128) ** 2
      setLevel(Math.min(1, Math.sqrt(e / td.length) * 6)); vad.current = requestAnimationFrame(meter)
    }
    meter()
    return { src, node, sinkG, an }
  }
  const run = m => m === 'stream' ? startStream() : m === 'chunks' ? startChunks() : m === 'browser' ? startBrowser() : startServer()
  // a Sarvam path failed for good this page load: go to the next best mode and keep listening
  function fallTo(reason, id) {
    voiceLog('mic-fallback', { reason })
    sess.current++
    const b = bestMode(); setMode(b)
    if (!b) { want.current = false; setOn(false); setHearing(false); setError('server'); return }
    setTimeout(() => { if (want.current) run(b) }, 150)
  }

  function endStream() {
    const s = streamRef.current; streamRef.current = null
    if (!s) return
    clearInterval(s.st.pinger)
    untap(s)
    const ws = s.st.ws; s.st.ws = null
    if (ws) {
      ws.onclose = ws.onmessage = ws.onerror = null
      try { if (ws.readyState === 1) ws.send('{"type":"stop"}') } catch { }
      setTimeout(() => { try { ws.close(1000) } catch { } }, 1500)
    }
  }
  function streamFallback(reason, id) {
    if (id !== sess.current) return
    streamDead.current = true; endStream(); fallTo(reason, id)
  }
  async function startStream() {
    const id = ++sess.current, t0 = Date.now()
    voiceLog('mic-stream-start', { lang: langRef.current })
    const st = { ws: null, queue: [], pre: [], speaking: false, hangUntil: 0, lastSend: Date.now(), committed: '', inUtt: false, retries: 0, pinger: 0 }
    const send = buf => {
      if (st.ws?.readyState === 1) { st.ws.send(buf); st.lastSend = Date.now() }
      else { st.queue.push(buf); if (st.queue.length > 30) st.queue.shift() }   // keep 3 s while (re)connecting
    }
    const onChunk = (buf, rms) => {
      if (id !== sess.current) return
      const now = Date.now(), loud = Math.min(1, rms * 6) > .08
      if (loud) { st.hangUntil = now + HANG_MS; setHearing(true); setLastAt(now) }
      if (loud || now < st.hangUntil) {
        if (!st.speaking) { st.speaking = true; st.pre.forEach(send); st.pre = [] }
        send(buf)
      } else {
        if (st.speaking) { st.speaking = false; setHearing(false) }
        st.pre.push(buf); if (st.pre.length > PRE_CHUNKS) st.pre.shift()
      }
    }
    const tap = await tapPcm(id, onChunk, 'stream')
    if (!tap) return
    streamRef.current = { ...tap, st }
    st.pinger = setInterval(() => { if (st.ws?.readyState === 1 && Date.now() - st.lastSend > 15000) { st.ws.send('{"type":"ping"}'); st.lastSend = Date.now() } }, 5000)
    const open = async () => {
      const tok = await authToken().catch(() => null)
      if (id !== sess.current) return
      if (!tok) return streamFallback('stream: not signed in', id)
      const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/stt/stream')
      ws.binaryType = 'arraybuffer'; st.ws = ws
      let ready = false, fatal = '', opened = Date.now()
      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'start', token: tok, lang: langRef.current }))
        for (const b of st.queue) ws.send(b)
        st.queue = []; st.lastSend = Date.now()
      }
      ws.onmessage = e => {
        if (id !== sess.current || typeof e.data !== 'string') return
        let m; try { m = JSON.parse(e.data) } catch { return }
        if (m.type === 'ready') { ready = true; st.retries = 0; setError(null); voiceLog('mic-stream-ready', { ms: Date.now() - opened, lang: m.lang }) }
        else if (m.type === 'partial' || m.type === 'final') {
          const t = (m.text || '').trim()
          if (!st.inUtt) { st.committed = textRef.current || ''; st.inUtt = true }
          if (t) { const now = Date.now(); setFirstAt(f => f || now); setLastAt(now); if (!st.said) { st.said = true; voiceLog('mic-stream-first-words', { ms: now - t0 }) } }
          setText(((st.committed ? st.committed + ' ' : '') + t).replace(/\s+/g, ' ').trim())
          if (m.type === 'final') { st.inUtt = false; voiceLog('mic-stream-final', { len: t.length }) }
        }
        else if (m.type === 'error') { voiceLog('mic-stream-error', { code: m.code }); if (m.fatal) fatal = m.code || 'fatal' }
      }
      ws.onclose = ev => {
        if (id !== sess.current || st.ws !== ws) return
        st.ws = null
        if (!want.current) return
        // a final still pending is lost with the socket: keep the partial text that is on screen
        st.inUtt = false
        if (fatal || (!ready && ++st.retries >= 2) || st.retries >= 4) return streamFallback('stream closed ' + (fatal || ev.code), id)
        if (ready) st.retries++
        setTimeout(() => { if (id === sess.current && want.current) open() }, 300 * st.retries)
      }
    }
    open(); setOn(true); setError(null)
  }

  // Chunks mode (works on serverless hosts, no WebSocket): the phrase being spoken goes to /api/stt/sarvam over plain
  // HTTP, a partial at ~1 s and every ~1.3 s while it lasts and the whole phrase once more as final on a pause (~0.6 s). Each
  // reply replaces that phrase's text, so words are never cut at a window edge. Phrases stay in speaking order even
  // when replies come back out of order, and an older take of a phrase never overwrites a newer one. Silence and
  // clicks (under 300 ms of voice) are never sent. Typing in the box while listening wins over the transcript.
  function endChunks(flush) {
    const s = chunkRef.current; chunkRef.current = null
    if (!s) return
    untap(s)
    if (flush) s.st.flush()
  }
  function chunkFallback(reason, id) {
    if (id !== sess.current) return
    chunkDead.current = true; endChunks(false); fallTo(reason, id)
  }
  async function startChunks() {
    const id = ++sess.current, t0 = Date.now()
    voiceLog('mic-chunks-start', { lang: langRef.current })
    const st = { segs: [], cur: null, pre: [], base: textRef.current || '', shown: textRef.current || '', fails: 0, holdUntil: 0, said: false }
    const render = () => {
      const live = id === sess.current
      if (textRef.current !== st.shown) {
        if (!live) return                                   // the session ended and the text moved on: leave it
        st.base = textRef.current || ''; st.segs = st.segs.filter(g => !g.done)   // the person typed: their text is the new base
      }
      st.shown = [st.base, ...st.segs.map(g => g.text)].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
      setText(st.shown)
    }
    const post = async (g, final) => {
      const n = ++g.sent
      if (!final) g.busy = true
      try {
        const r = await api.sttSarvam({ audio_b64: pcmB64(g.frames), lang: langRef.current, final })
        st.fails = 0
        if (n < g.shownN || (!final && id !== sess.current)) return
        g.shownN = n
        const t = (r.text || '').trim()
        if (t) {
          g.text = t; const now = Date.now(); setFirstAt(f => f || now); setLastAt(now)
          if (!st.said) { st.said = true; voiceLog('mic-chunks-first-words', { ms: now - t0, upstream: r.ms }) }
        }
        if (final) g.done = true
        render(); if (id === sess.current) setError(null)
      } catch (e) {
        if (final) g.done = true
        if (id !== sess.current) return
        voiceLog('mic-chunks-error', { status: e.status, err: e.message })
        if (e.status === 401 || e.status === 503 || (e.status === 429 && /daily/i.test(e.message))) return chunkFallback('chunks ' + e.status, id)
        if (e.status === 429) { st.holdUntil = Date.now() + 4000; return }      // slow down: skip partials for a bit
        if (++st.fails >= 3) chunkFallback('chunks failing ' + (e.status || e.message), id)
      } finally { if (!final) g.busy = false }
    }
    const close = g => {
      st.cur = null
      if (g.voiced < 3) { st.segs = st.segs.filter(x => x !== g); return }   // a click or a cough
      const extra = Math.floor(g.quiet / 100) - 3; if (extra > 0) g.frames.splice(g.frames.length - extra)   // keep 300 ms of tail
      post(g, true)
    }
    st.flush = () => { if (st.cur) close(st.cur) }
    const onChunk = (buf, rms) => {
      if (id !== sess.current) return
      const now = Date.now(), loud = Math.min(1, rms * 6) > .08
      if (loud) { setHearing(true); setLastAt(now) }
      let g = st.cur
      if (!g) {
        if (!loud) { st.pre.push(buf); if (st.pre.length > PRE_CHUNKS) st.pre.shift(); return }
        g = st.cur = { frames: st.pre.concat([buf]), text: '', done: false, sent: 0, shownN: 0, busy: false, quiet: 0, voiced: 1, lastPart: 0 }
        st.pre = []; st.segs.push(g); return
      }
      g.frames.push(buf)
      if (loud) { g.quiet = 0; g.voiced++ } else g.quiet += 100
      const dur = g.frames.length * 100
      if (g.quiet >= SEG_PAUSE_MS || dur >= SEG_HARD_MAX_MS || (dur >= SEG_SOFT_MAX_MS && g.quiet >= 200)) { setHearing(false); return close(g) }
      if (!g.busy && dur - g.lastPart >= (g.lastPart ? SEG_PARTIAL_MS : SEG_FIRST_MS) && now >= st.holdUntil) { g.lastPart = dur; post(g, false) }
    }
    api.sttSarvam({ audio_b64: 'AAAAAAAAAAA=', lang: langRef.current, warm: true }).catch(() => { })   // open the upstream connection now
    const tap = await tapPcm(id, onChunk, 'chunks')
    if (!tap) return
    chunkRef.current = { ...tap, st }
    setOn(true); setError(null)
  }

  function start() {
    if (want.current) return
    const best = bestMode()
    if ((best === 'stream' || best === 'chunks') && modeRef.current !== best) setMode(best)
    const m = modeRef.current
    if (!m) return
    want.current = true; heardAt.current = 0; watchSet.current = false
    voiceLog('mic-start', { mode: m, lang: langRef.current })
    run(m)
  }
  function stop() {
    want.current = false; sess.current++
    try { rec.current?.abort() } catch { }
    if (mr.current?.state === 'recording') mr.current.stop()
    endStream(); endChunks(true)    // the phrase in progress still gets its final text
    cancelAnimationFrame(vad.current); setOn(false); setHearing(false); setLevel(0)
  }
  const reset = () => { setText(''); setFirstAt(0); setLastAt(0); base.current = '' }
  useEffect(() => () => { want.current = false; sess.current++; try { rec.current?.abort() } catch { } endStream(); endChunks(false); cancelAnimationFrame(vad.current); media.current?.getTracks().forEach(t => t.stop()) }, [])
  return { supported: !!mode, mode, text, setText, on, start, stop, reset, lastAt, firstAt, error, hearing, level }
}

export const MIC_ERR = {
  blocked: 'Microphone is blocked. Tap the lock icon in the address bar, allow the microphone, then tap the mic button again. Or type your answer.',
  nomic: 'No microphone found. Plug one in or type your answer.',
  server: 'Voice answers are not available right now, so the mic is paused. Type your answer, or tap the mic to try again.',
}

// Barge-in: while the interviewer speaks, listen with echo cancellation; sustained speech from the candidate
// (louder than the echo floor for ~350 ms) stops the interviewer so they can answer. Off unless active.
export function useBargeIn(active, onSpeech) {
  const cb = useRef(onSpeech); cb.current = onSpeech
  useEffect(() => {
    if (!active || !navigator.mediaDevices?.getUserMedia) return
    let stream, raf = 0, dead = false, loudSince = 0, floor = 0, n = 0
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } }).then(s => {
      if (dead) { s.getTracks().forEach(t => t.stop()); return }
      stream = s
      const ac = audioCtx(), srcN = ac.createMediaStreamSource(s), an = ac.createAnalyser(); an.fftSize = 512; srcN.connect(an)
      const td = new Uint8Array(an.fftSize)
      const loop = () => {
        if (dead) return
        an.getByteTimeDomainData(td); let e = 0; for (const v of td) e += ((v - 128) / 128) ** 2
        const lvl = Math.sqrt(e / td.length)
        if (n < 20) { floor = Math.max(floor, lvl); n++ }          // first ~300 ms: learn the room and echo floor
        const now = performance.now()
        if (n >= 20 && lvl > Math.max(.06, floor * 2.5)) { loudSince ||= now; if (now - loudSince > 350) { loudSince = 0; voiceLog('barge-in', { lvl: +lvl.toFixed(3) }); cb.current?.(); return } }
        else loudSince = 0
        raf = requestAnimationFrame(loop)
      }
      loop()
    }).catch(() => { })
    return () => { dead = true; cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()) }
  }, [active])
}
