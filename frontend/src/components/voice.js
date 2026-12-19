'use client'
// Voice: avatar speech (cloud TTS with lip-sync, else browser voice) + speech recognition.
import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { SPEECH_LANG } from '@/lib/i18n'

let ctx
const audioCtx = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)())

function pickVoice(lang) {
  const vs = window.speechSynthesis?.getVoices() || []
  const want = SPEECH_LANG[lang]
  return vs.find(v => v.lang === want) || vs.find(v => v.lang?.startsWith(lang)) ||
    (lang !== 'en' && vs.find(v => v.lang === 'hi-IN')) || vs.find(v => v.lang === 'en-IN') || vs.find(v => v.lang?.startsWith('en'))
}

export function useSpeaker(lang) {
  const [open, setOpen] = useState(0)
  const [speaking, setSpeaking] = useState(false)
  const raf = useRef(0)
  const cur = useRef(null)
  useEffect(() => () => { cancelAnimationFrame(raf.current); window.speechSynthesis?.cancel(); cur.current?.pause?.() }, [])

  async function speak(text) {
    setSpeaking(true)
    try {
      const res = await api.tts({ text, lang })
      if (res.status === 200) {
        const url = URL.createObjectURL(await res.blob())
        const a = new Audio(url)
        cur.current = a
        const ac = audioCtx(); await ac.resume()
        const src = ac.createMediaElementSource(a); const an = ac.createAnalyser(); an.fftSize = 512
        src.connect(an); an.connect(ac.destination)
        const buf = new Uint8Array(an.fftSize)
        const tick = () => {
          an.getByteTimeDomainData(buf)
          let s = 0; for (const v of buf) s += ((v - 128) / 128) ** 2
          setOpen(Math.min(1, Math.sqrt(s / buf.length) * 5)); raf.current = requestAnimationFrame(tick)
        }
        tick()
        await new Promise(r => { a.onended = r; a.onerror = r; a.play().catch(r) })
        return
      }
    } catch { /* fall back to browser voice */ }
    await new Promise(resolve => {
      if (!window.speechSynthesis) return setTimeout(resolve, Math.min(9000, text.length * 55))
      const u = new SpeechSynthesisUtterance(text)
      const v = pickVoice(lang); if (v) u.voice = v
      u.lang = v?.lang || SPEECH_LANG[lang]; u.rate = .95; u.pitch = 1.05
      let t0 = performance.now()
      const tick = () => {
        const t = (performance.now() - t0) / 1000
        setOpen(.25 + .55 * Math.abs(Math.sin(t * 9.5)) * (.6 + .4 * Math.sin(t * 2.3)))
        raf.current = requestAnimationFrame(tick)
      }
      u.onstart = () => { t0 = performance.now(); tick() }
      u.onend = u.onerror = resolve
      window.speechSynthesis.cancel(); window.speechSynthesis.speak(u)
    })
  }
  async function say(text) {
    try { await speak(text) } finally { cancelAnimationFrame(raf.current); setOpen(0); setSpeaking(false) }
  }
  const stop = () => { window.speechSynthesis?.cancel(); cur.current?.pause?.(); cancelAnimationFrame(raf.current); setOpen(0); setSpeaking(false) }
  return { say, stop, open, speaking }
}

export function useListener(lang) {
  const [SR, setSR] = useState(null)
  useEffect(() => { const R = window.SpeechRecognition || window.webkitSpeechRecognition; if (R) setSR(() => R) }, [])
  const [text, setText] = useState('')
  const [on, setOn] = useState(false)
  const rec = useRef(null)
  const base = useRef('')
  function start() {
    if (!SR) return
    const r = new SR(); r.lang = SPEECH_LANG[lang]; r.interimResults = true; r.continuous = true
    base.current = text ? text + ' ' : ''
    r.onresult = e => {
      let fin = '', mid = ''
      for (const res of e.results) (res.isFinal ? (fin += res[0].transcript + ' ') : (mid += res[0].transcript))
      setText((base.current + fin + mid).trim())
    }
    r.onend = () => setOn(false)
    r.onerror = () => setOn(false)
    rec.current = r; r.start(); setOn(true)
  }
  const stop = () => { rec.current?.stop(); setOn(false) }
  useEffect(() => () => rec.current?.abort?.(), [])
  return { supported: !!SR, text, setText, on, start, stop }
}
