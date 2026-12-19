'use client'
// Live AI interview: Meera speaks each question, listens, adapts the next one.
import { useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useLang, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import Avatar from '@/components/Avatar'
import { useListener, useSpeaker } from '@/components/voice'

const MOVE = { harder: 'Good answer, so a harder follow-up', 'probe:example': 'Asked for a real example',
  'probe:reasoning': 'Asked for your reasoning', 'probe:tradeoff_or_check': 'Asked about risks and checking',
  easier: 'Rephrased more simply', next: 'Moved to the next topic' }

export default function Interview() {
  const t = useT(), { lang } = useLang()
  const { user } = useAuth()
  const voice = useSpeaker(lang)
  const mic = useListener(lang)
  const [iv, setIv] = useState(null), [q, setQ] = useState(null), [caption, setCaption] = useState('')
  const [log, setLog] = useState([]), [busy, setBusy] = useState(false), [done, setDone] = useState(false)
  const [typingPref, setTyping] = useState(false), [t0, setT0] = useState(0), [turn, setTurn] = useState(0)
  const typing = typingPref || !mic.supported

  async function speakThen(text) {
    setCaption(text)
    mic.stop()
    await voice.say(text)
    if (!typing && mic.supported) { mic.setText(''); mic.start() }
    setT0(Date.now())
  }
  async function begin() {
    setBusy(true)
    const r = await api.ivStart({ learner_id: user.learner_id, lang })
    setIv(r); setQ(r.question); setBusy(false)
    await speakThen(r.say)
  }
  async function send() {
    const text = mic.text.trim(); if (!text) return
    mic.stop(); setBusy(true)
    const r = await api.ivAnswer(iv.interview_id, { text, mode: typing ? 'text' : 'voice', ms: Date.now() - t0 })
    setLog(l => [...l, { q: q.text, a: text, ...r.last }]); setTurn(r.turn)
    mic.setText(''); setQ(r.question); setBusy(false)
    if (r.done) { await api.ivFinish(iv.interview_id); setDone(true) }
    await speakThen(r.say)
  }

  const state = voice.speaking ? 'speaking' : mic.on ? 'listening' : 'idle'
  return (
    <div className="narrow">
      <div className="spread"><span className="kicker">{t('interview')}</span>{iv && <span className="note">turn {turn + 1} of up to {iv.max_turns}</span>}</div>
      <Avatar open={voice.open} state={state} />
      <div className="caption">{caption || 'Hi, I am Meera. I will ask a few questions about real work and follow up on what you say.'}</div>
      {q?.code && <pre>{q.code}</pre>}

      {!iv && <>
        <div className="card">
          <div className="note">she speaks · you answer by voice or typing · she adapts to your answer</div>
          <div className="note">your name and college are never sent to the scorer</div>
          <div className="note">audio is not stored. only the text of your answer</div>
        </div>
        <button className="btn block" disabled={busy} onClick={begin}>🎙 {t('begin')}</button>
      </>}

      {iv && !done && <div className="card">
        <div className="spread">
          <span className="muted">{state === 'listening' ? '● ' + t('listening') : state === 'speaking' ? 'Meera is speaking…' : t('answer')}</span>
          {mic.supported && <button className="btn ghost sm" onClick={() => { setTyping(!typing); mic.stop() }}>{typing ? t('useVoice') : t('typeInstead')}</button>}
        </div>
        <textarea value={mic.text} onChange={e => mic.setText(e.target.value)} placeholder={typing ? t('answer') : 'Speak, your words appear here. You can edit before sending.'} />
        <div className="row">
          {!typing && mic.supported && !mic.on && !voice.speaking && <button className="btn ghost" onClick={mic.start}>🎙 {t('speak')}</button>}
          {voice.speaking && <button className="btn ghost" onClick={voice.stop}>Skip voice</button>}
          <button className="btn" style={{ flex: 1 }} disabled={busy || !mic.text.trim()} onClick={send}>{busy ? t('loading') : t('doneAnswer')}</button>
        </div>
      </div>}

      {done && <div className="card hot">
        <h2 style={{ marginTop: 0 }}>Interview complete</h2>
        <p className="muted">Your answers became evidence for your skills. See your levels, feedback and what to learn next.</p>
        <div className="row"><Link className="btn" href="/l/results">{t('results')} →</Link><Link className="btn ghost" href="/l">{t('dashboard')}</Link></div>
      </div>}

      {log.length > 0 && <>
        <h2>How the interview adapted</h2>
        {log.map((x, i) => (
          <div className="card" key={i}>
            <div className="muted">Q{i + 1}. {x.q}</div>
            <div style={{ margin: '6px 0' }}>{x.a}</div>
            <div className="row"><span className="lvl">{x.score}</span><span className="tag ac">{MOVE[x.move] || x.move}</span></div>
            <div className="note">{x.why}</div>
          </div>
        ))}
      </>}
    </div>
  )
}
