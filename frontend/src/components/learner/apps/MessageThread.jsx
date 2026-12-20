'use client'
// Messages for one application with a reply box. Props: { appId, items, org, onSent }
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { my } from '@/lib/api_comms'
import { Icon, useUI } from '@/components/ui'
import './apps.css'

export default function MessageThread({ appId, items, org, revealed, onSent }) {
  const t = useT()
  const { toast } = useUI()
  const [body, setBody] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [all, setAll] = useState(false)
  const list = items || []
  const shown = all ? list : list.slice(-6)
  async function send() {
    setBusy(true); setErr('')
    try { await my.reply(appId, body.trim()); setBody(''); toast(t('ma.msg.sent')); onSent?.() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <section className="card pcl-card" id="messages">
      <h3>{t('ma.msg.title')}</h3>
      {list.length > shown.length && <button className="linkbtn" onClick={() => setAll(true)}>{t('ma.msg.older', { n: list.length - shown.length })}</button>}
      {list.length === 0 && <p className="muted">{t('ma.msg.none')}</p>}
      <div className="pcl-thread">{shown.map(m => <div key={m.id} className={'pcl-msg ' + (m.from === 'learner' ? 'me' : 'them')}>
        <div className="pcl-msg-h"><b>{m.from === 'learner' ? t('ma.msg.you') : org}</b><small>{t.dateTime(m.at)}</small></div>
        {m.from !== 'learner' && <div className="pcl-msg-t">{m.title}</div>}
        <p>{m.body}</p>
      </div>)}</div>
      <label className="lbl" htmlFor={'reply-' + appId}>{t('ma.msg.reply')}</label>
      <textarea id={'reply-' + appId} value={body} maxLength={1000} onChange={e => setBody(e.target.value)} placeholder={t('ma.msg.ph')} style={{ minHeight: 70 }} />
      {!revealed && <p className="note"><Icon n="eye" size={14} /> {t('ma.msg.blind')}</p>}
      {err && <p className="note bad-t" role="alert">{t.p(err)}</p>}
      <button className="btn sm" disabled={busy || body.trim().length < 2} onClick={send} style={{ marginTop: 8 }}><Icon n="send" size={15} /> {t('ma.msg.send')}</button>
    </section>
  )
}
