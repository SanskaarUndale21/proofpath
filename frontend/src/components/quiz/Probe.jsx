'use client'
// Explain-why follow up (after some correct answers) and the confidence card at the end of a quiz.
// Neither ever changes the score: a right answer without the reasoning lowers confidence, shown with plain reasons.
import { useEffect, useState } from 'react'
import { req } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useListener } from '@/components/voice'
import { Icon } from '@/components/ui'
import './quiz.css'

export function ProbeCard({ sid, probe, lang, onDone }) {
  const t = useT(), mic = useListener(lang)
  const [busy, setBusy] = useState(false)
  async function send(text) {
    setBusy(true)
    try { await req('POST', `/assess/${sid}/probe`, { probe_id: probe.probe_id, text, mode: mic.firstAt ? 'voice' : 'text' }) } catch { /* a lost follow up never blocks the quiz */ }
    mic.stop(); mic.reset(); setBusy(false); onDone()
  }
  return (
    <div className="card qg-probe" role="dialog" aria-label={t('qg.whyH')}>
      <div className="kicker">{t('qg.whyH')}</div>
      <h2 style={{ marginTop: 6 }}>{probe.head}</h2>
      <p className="note">{t('qg.whyD')}</p>
      <textarea value={mic.text} onChange={e => mic.setText(e.target.value)} placeholder={t('answer')} rows={3} />
      {mic.supported && <button className="btn ghost block" onClick={mic.on ? mic.stop : mic.start}><Icon n="mic" size={18} /> {mic.on ? t('stop') : t('speak')}</button>}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn ghost sm" disabled={busy} onClick={() => send('')}>{t('qg.whySkip')}</button>
        <button className="btn" style={{ flex: 1 }} disabled={busy || !mic.text.trim()} onClick={() => send(mic.text)}>{t('qg.whySend')}</button>
      </div>
    </div>
  )
}

export function Confidence({ sid, skillName }) {
  const t = useT()
  const [c, setC] = useState(null)
  useEffect(() => { req('GET', `/assess/${sid}/confidence`).then(setC).catch(() => {}) }, [sid])
  const rows = Object.entries(c?.skills || {})
  if (!rows.length) return null
  return (
    <div className="card qg-conf">
      <div className="kicker">{t('qg.confH')}</div>
      {rows.map(([s, v]) => (
        <div key={s} className="qg-confrow">
          <b>{skillName ? skillName(s) : s}</b>
          <span className={'tag qg-cl ' + v.level}>{t('qg.conf.' + v.level)}</span>
          {v.reasons?.length > 0 && <small className="muted">{[...new Set(v.reasons)].map(r => t.p(r)).join('. ')}</small>}
        </div>))}
      <p className="note">{t('qg.confD')}</p>
    </div>
  )
}
