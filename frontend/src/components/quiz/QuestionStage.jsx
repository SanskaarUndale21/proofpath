'use client'
// Video delivery of a question. The interviewer (static avatar with live lip movement, voice from the server's neural
// voices or the device voice) reads the question and the options aloud in the learner's language, while the scenario
// is drawn as a moving visual. The full question text is never on screen: options are A B C D buttons with short
// labels, captions roll a few words at a time and disappear. One replay. Captions and replays are noted in the session
// record (never penalised). Learners who set a hearing need get captions always on and more time.
// Text mode is only an explicit accessibility or offline choice.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n'
import Avatar from '@/components/Avatar'
import { audioCtx, unlockAudio, useSpeaker } from '@/components/voice'
import Visual from './Visual'
import Watermark from './Watermark'
import './quiz.css'

export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']
const PICK = ['livechart', 'livelog', 'hotspot']
const CHUNK = 6                     // words per caption line
const sentences = text => (String(text).match(/[^.!?।]+[.!?।]*\s*/g) || [String(text)]).map(s => s.trim()).filter(Boolean)

// What is spoken: the question, then each option with its letter.
export function script(item, t) {
  const parts = sentences(item.head || item.prompt || '')
  if (item.kind === 'mcq' && item.options) item.options.forEach((o, i) => parts.push(t('qg.optSay', { l: LETTERS[i], o })))
  return parts
}

function useNarrator(lang, hearing) {
  const sp = useSpeaker(lang, 'meera')
  const [cap, setCap] = useState('')
  const [playing, setPlaying] = useState(false)
  const run = useRef(0)
  const play = useCallback(async parts => {
    const id = ++run.current
    setPlaying(true)
    for (const p of parts) {
      if (run.current !== id) return false
      const words = p.split(/\s+/)
      const chunks = []
      for (let i = 0; i < words.length; i += CHUNK) chunks.push(words.slice(i, i + CHUNK).join(' '))
      // captions run on their own clock (about 0.38 s a word, longer for a hearing need) alongside the voice
      const caps = (async () => {
        for (const c of chunks) {
          if (run.current !== id) return
          setCap(c)
          await new Promise(r => setTimeout(r, Math.max(1100, c.split(' ').length * 380 * (hearing ? 1.25 : 1))))
        }
      })()
      await Promise.all([sp.say(p), caps])
    }
    if (run.current === id) { setCap(''); setPlaying(false) }
    return run.current === id
  }, [sp, hearing])
  const stop = useCallback(() => { run.current++; sp.stop(); setCap(''); setPlaying(false) }, [sp])
  return { play, stop, cap, playing, sp }
}

export default function QuestionStage({ item, lang, delivery = 'video', hearing = false, handle, emit, onDelivered, children }) {
  const t = useT()
  const { play, stop, cap, playing, sp } = useNarrator(lang, hearing)
  const [caps, setCaps] = useState(hearing)
  const REPLAYS = 5
  const [replays, setReplays] = useState(REPLAYS)
  const [needTap, setNeedTap] = useState(false)
  const [done, setDone] = useState(false)
  const loggedCaps = useRef(false)
  const key = item.item_id + (item.variant || '') + (item.head || '').length
  const spoken = delivery !== 'text'

  const go = useCallback(async () => {
    setNeedTap(false); setDone(false)
    const ok = await play(script(item, t))
    if (ok) { setDone(true); onDelivered?.() }
  }, [item, t, play, onDelivered])

  useEffect(() => {
    setReplays(REPLAYS); loggedCaps.current = false; setCaps(hearing)
    if (!spoken) { onDelivered?.(); return }
    let running = false
    try { running = audioCtx().state === 'running' } catch { /* no web audio: the device voice or captions carry it */ running = true }
    if (running) go(); else setNeedTap(true)
    return () => stop()
  }, [key, spoken]) // eslint-disable-line react-hooks/exhaustive-deps

  // no voice on this device: captions carry the question, noted once with the reason
  useEffect(() => {
    if (spoken && sp.noVoice && !caps) { setCaps(true); if (!loggedCaps.current) { loggedCaps.current = true; emit?.('captions_used', { d: { item: item.item_id, reason: 'no_voice' } }) } }
  }, [sp.noVoice]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleCaps = () => {
    const on = !caps
    setCaps(on)
    if (on && !hearing && !loggedCaps.current) { loggedCaps.current = true; emit?.('captions_used', { d: { item: item.item_id } }) }
  }
  const replay = () => {
    if (replays < 1 || playing) return
    setReplays(0); emit?.('replay', { d: { item: item.item_id } }); go()
  }

  if (!spoken) return <div className="qg-stage text">
    <Watermark handle={handle} code={item.variant} />
    <p className="qg-textnote">{t('qg.textNote')}</p>
    {children}
  </div>

  return (
    <div className={'qg-stage' + (delivery === 'audio' ? ' audio' : '')}>
      <Watermark handle={handle} code={item.variant} />
      <div className="qg-screen">
        {delivery === 'video' && <div className={'qg-face' + (playing ? ' talk' : '')} aria-hidden="true">
          <Avatar persona="meera" open={sp.open} wide={sp.wide} scene={false} state={playing ? 'speaking' : 'idle'} />
        </div>}
        <div className="qg-visual">{PICK.includes(item.kind) ? <Visual level={sp.open} k={key} />  /* the item itself draws the chart, log or circuit */
          : <Visual spec={item.visual} item={item} level={sp.open} k={key} />}</div>
        <div className="qg-cap" aria-live={caps ? 'polite' : 'off'}>{caps && cap ? <span key={cap}>{cap}</span> : null}</div>
        {needTap && <button className="btn qg-play" onClick={() => { unlockAudio(); go() }}>{t('qg.play')}</button>}
      </div>
      <div className="qg-ctrl">
        <span className={'qg-state' + (playing ? ' on' : '')}>{needTap ? t('qg.tapToPlay') : playing ? t('qg.speaking') : done ? t('qg.answerNow') : t('qg.ready')}</span>
        <span className="row" style={{ gap: 6 }}>
          <button className="btn ghost sm" onClick={replay} disabled={replays < 1 || playing || needTap} aria-label={t('qg.replayA')}>{t('qg.replay', { n: replays })}</button>
          <button className={'btn ghost sm' + (caps ? ' on' : '')} onClick={toggleCaps} aria-pressed={caps} disabled={hearing}>{caps ? t('qg.capsOn') : t('qg.caps')}</button>
        </span>
      </div>
      {children}
    </div>
  )
}

// Accessibility and delivery settings, shown before a quiz and from the quiz header.
export function DeliverySettings({ prefs, emit }) {
  const t = useT()
  const row = (k, label, sub, val, on) => (
    <label className="qg-set" key={k}><input type="checkbox" checked={val} onChange={e => on(e.target.checked)} /><span><b>{label}</b><small>{sub}</small></span></label>)
  return (
    <div className="card qg-sets">
      <div className="kicker">{t('qg.setH')}</div>
      {row('hearing', t('qg.hearing'), t('qg.hearingD'), prefs.hearing, v => { prefs.set('hearing', v); if (v) emit?.('a11y_mode', { d: { mode: 'hearing' } }) })}
      {row('extra', t('qg.extra'), t('qg.extraD'), prefs.extra, v => { prefs.set('extra', v); if (v) emit?.('a11y_mode', { d: { mode: 'extra_time' } }) })}
      {row('text', t('qg.textMode'), t('qg.textModeD'), prefs.mode === 'text', v => { prefs.set('mode', v ? 'text' : 'video'); if (v) emit?.('text_mode', { d: { reason: 'chosen' } }) })}
      {prefs.low && prefs.mode !== 'text' && <p className="note">{t('qg.lowData')}</p>}
    </div>
  )
}
