'use client'
// Voice: interviewer speech (cloud TTS with audio-driven lip sync, else browser voice) + speech recognition.
import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { SPEECH_LANG } from '@/lib/i18n'

let ctx
const audioCtx = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)())
const MALE = /(male|ravi|hemant|prabhat|madhur|rishi|david|mark|guy|daniel|george|james)/i
const FEMALE = /(female|heera|kalpana|swara|neerja|veena|lekha|sapna|zira|aria|samantha|google)/i

function pickVoice(lang, gender) {
  const vs = window.speechSynthesis?.getVoices() || []
  const want = SPEECH_LANG[lang]
  const pool = [vs.filter(v => v.lang === want), vs.filter(v => v.lang?.startsWith(lang)),
    lang !== 'en' ? vs.filter(v => v.lang === 'hi-IN') : [], vs.filter(v => v.lang === 'en-IN'), vs.filter(v => v.lang?.startsWith('en'))]
    .find(p => p.length) || []
  const rx = gender === 'm' ? MALE : FEMALE
  return pool.find(v => rx.test(v.name)) || pool[0]
}

export function useSpeaker(lang, persona = 'meera') {
  const [open, setOpen] = useState(0)
  const [wide, setWide] = useState(.5)
  const [speaking, setSpeaking] = useState(false)
  const raf = useRef(0), cur = useRef(null)
  useEffect(() => () => { cancelAnimationFrame(raf.current); window.speechSynthesis?.cancel(); cur.current?.pause?.() }, [])
  const gender = persona === 'arjun' ? 'm' : 'f'

  async function speak(text) {
    setSpeaking(true)
    try {
      const res = await api.tts({ text, lang, persona })
      if (res.status === 200) {
        const url = URL.createObjectURL(await res.blob())
        const a = new Audio(url); cur.current = a
        const ac = audioCtx(); await ac.resume()
        const s = ac.createMediaElementSource(a)
        const an = ac.createAnalyser(); an.fftSize = 1024
        s.connect(an); an.connect(ac.destination)
        const td = new Uint8Array(an.fftSize), fd = new Uint8Array(an.frequencyBinCount)
        let sm = 0
        const tick = () => {
          an.getByteTimeDomainData(td); an.getByteFrequencyData(fd)
          let e = 0; for (const v of td) e += ((v - 128) / 128) ** 2
          const lvl = Math.min(1, Math.sqrt(e / td.length) * 5.5)
          sm = sm * .45 + lvl * .55
          let lo = 0, hi = 0
          for (let i = 2; i < 40; i++) lo += fd[i]
          for (let i = 40; i < 160; i++) hi += fd[i]
          setOpen(sm); setWide(Math.min(1, (hi / 120) / ((lo / 38) + 1) * 1.6))
          raf.current = requestAnimationFrame(tick)
        }
        tick()
        await new Promise(r => { a.onended = r; a.onerror = r; a.play().catch(r) })
        return
      }
    } catch { /* fall back to browser voice */ }
    await new Promise(resolve => {
      if (!window.speechSynthesis) return setTimeout(resolve, Math.min(9000, text.length * 55))
      const u = new SpeechSynthesisUtterance(text)
      const v = pickVoice(lang, gender); if (v) u.voice = v
      u.lang = v?.lang || SPEECH_LANG[lang]; u.rate = .97; u.pitch = gender === 'm' ? .85 : 1.05
      let t0 = performance.now(), wordAt = 0
      const tick = () => {
        const t = (performance.now() - t0) / 1000
        const env = wordAt ? Math.max(.25, 1 - (performance.now() - wordAt) / 1000 * 1.4) : 1
        setOpen(env * (.2 + .6 * Math.abs(Math.sin(t * 10.5)) * (.6 + .4 * Math.sin(t * 2.7))))
        setWide(.5 + .3 * Math.sin(t * 3.3))
        raf.current = requestAnimationFrame(tick)
      }
      u.onstart = () => { t0 = performance.now(); tick() }
      u.onboundary = () => { wordAt = performance.now() }
      u.onend = u.onerror = resolve
      window.speechSynthesis.cancel(); window.speechSynthesis.speak(u)
    })
  }
  async function say(text) {
    try { await speak(text) } finally { cancelAnimationFrame(raf.current); setOpen(0); setSpeaking(false) }
  }
  const stop = () => { window.speechSynthesis?.cancel(); cur.current?.pause?.(); cancelAnimationFrame(raf.current); setOpen(0); setSpeaking(false) }
  return { say, stop, open, wide, speaking }
}

export function useListener(lang) {
  const [SR, setSR] = useState(null)
  useEffect(() => { const R = window.SpeechRecognition || window.webkitSpeechRecognition; if (R) setSR(() => R) }, [])
  const [text, setText] = useState('')
  const [on, setOn] = useState(false)
  const [lastAt, setLastAt] = useState(0)
  const [firstAt, setFirstAt] = useState(0)
  const rec = useRef(null), base = useRef(''), want = useRef(false), textRef = useRef('')
  useEffect(() => { textRef.current = text }, [text])
  function start() {
    if (!SR || want.current) return
    want.current = true
    const r = new SR(); r.lang = SPEECH_LANG[lang]; r.interimResults = true; r.continuous = true
    base.current = textRef.current ? textRef.current + ' ' : ''
    r.onresult = e => {
      let fin = '', mid = ''
      for (const res of e.results) (res.isFinal ? (fin += res[0].transcript + ' ') : (mid += res[0].transcript))
      const now = Date.now()
      setFirstAt(f => f || now); setLastAt(now)
      setText((base.current + fin + mid).trim())
    }
    // Chrome ends recognition after silence; restart while the mic should stay on, keeping what was said
    r.onend = () => {
      if (!want.current) return setOn(false)
      base.current = textRef.current ? textRef.current + ' ' : ''
      try { r.start() } catch { want.current = false; setOn(false) }
    }
    r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { want.current = false; setOn(false) } }
    rec.current = r; r.start(); setOn(true)
  }
  const stop = () => { want.current = false; rec.current?.stop(); setOn(false) }
  const reset = () => { setText(''); textRef.current = ''; setFirstAt(0); setLastAt(0); base.current = '' }
  useEffect(() => () => { want.current = false; rec.current?.abort?.() }, [])
  return { supported: !!SR, text, setText, on, start, stop, reset, lastAt, firstAt }
}
