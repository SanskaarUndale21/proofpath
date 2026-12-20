'use client'
// Message composer (package C). Props: { open, onClose, apps: [lite], defaultTemplate?, onSent } or the pool variant
// { open, onClose, aliases: ['K-XXXXX'], defaultTemplate?, onSent }.
// In-app is always sent, in the candidate's own language. WhatsApp and SMS are mock deep links, only for one revealed
// candidate who opted in. Preview in en / hi / kn before sending.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '@/lib/i18n'
import { comms } from '@/lib/api_comms'
import { AliasName } from '@/components/recruit/kit'
import { Icon, Sheet, useUI } from '@/components/ui'
import TemplatePicker from './TemplatePicker'
import './comms.css'

const VARS = ['first_name_or_alias', 'job_title', 'org', 'link']

const SAME = { interview_reminder: 'reminder', ai_interview: 'ai_interview_invite', reject: 'reject_with_feedback' }   // names other packages pass

export default function ComposeSheet({ open, onClose, apps, aliases, defaultTemplate: dt0 = 'note', onSent }) {
  const defaultTemplate = SAME[dt0] || dt0
  const t = useT()
  const { toast } = useUI()
  const list = useMemo(() => apps || [], [apps])
  const people = list.length ? list : (aliases || []).map(a => ({ id: a, alias: a, revealed: false }))
  const one = list.length === 1 ? list[0] : null
  const [tpls, setTpls] = useState(null), [key, setKey] = useState(defaultTemplate), [body, setBody] = useState(''), [lang, setLang] = useState(t.lang)
  const [prev, setPrev] = useState(null), [channel, setChannel] = useState('in_app'), [wa, setWa] = useState(false)
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [res, setRes] = useState(null)
  const area = useRef(null)
  useEffect(() => {
    if (!open) return
    setKey(defaultTemplate); setBody(''); setChannel('in_app'); setRes(null); setErr(''); setLang(t.lang)
    comms.templates().then(setTpls).catch(() => setTpls({ items: [] }))
    if (one) comms.thread(one.id).then(r => setWa(!!r.whatsapp_ok)).catch(() => setWa(false))
    else setWa(false)
  }, [open, one?.id, defaultTemplate])
  useEffect(() => {
    if (!open) return
    const id = setTimeout(() => {
      comms.preview({ template_key: key, lang, app_id: one?.id || list[0]?.id || null, body }).then(setPrev).catch(e => setPrev({ title: '', body: e.message }))
    }, 250)
    return () => clearTimeout(id)
  }, [open, key, lang, body, one?.id])

  function insertVar(v) {
    const el = area.current, tok = '{' + v + '}'
    if (!el) { setBody(b => b + tok); return }
    const s = el.selectionStart ?? body.length, e = el.selectionEnd ?? body.length
    setBody(body.slice(0, s) + tok + body.slice(e))
    setTimeout(() => { el.focus(); el.selectionStart = el.selectionEnd = s + tok.length }, 0)
  }
  async function send() {
    setBusy(true); setErr('')
    try {
      const b = { template_key: key, body, channel }
      if (list.length) b.app_ids = list.map(a => a.id); else b.learner_aliases = aliases || []
      const r = await comms.send(b)
      setRes(r)
      toast(t('rc.cmp.sent', { n: r.sent }))
      onSent?.(r)
      if (channel === 'in_app' && r.results.every(x => x.ok)) onClose()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const needsBody = key === 'note'
  const failed = res?.results?.filter(r => !r.ok) || []
  const links = res?.results?.filter(r => r.deeplink) || []

  return (
    <Sheet open={open} onClose={onClose} title={t('rc.cmp.title')}>
      <h2 style={{ marginTop: 0 }}>{t('rc.cmp.title')}</h2>
      <div className="cap">{t('rc.cmp.to', { n: people.length })}</div>
      <div className="pc-chips">{people.slice(0, 8).map(a => <span key={a.id} className="pc-person"><AliasName app={a} /></span>)}
        {people.length > 8 && <span className="tag">+{people.length - 8}</span>}</div>

      <label className="lbl">{t('rc.cmp.template')}</label>
      <TemplatePicker value={key} onChange={setKey} items={tpls?.items} />

      <label className="lbl">{needsBody ? t('rc.cmp.message') : t('rc.cmp.addNote')}</label>
      <textarea ref={area} value={body} maxLength={2000} onChange={e => setBody(e.target.value)} placeholder={needsBody ? t('rc.cmp.messagePh') : t('rc.cmp.notePh')} style={{ minHeight: 90 }} />
      {needsBody && <div className="pc-vars" aria-label={t('rc.cmp.vars')}>{VARS.map(v => <button key={v} type="button" className="chip" onClick={() => insertVar(v)}>{'{' + v + '}'}</button>)}</div>}

      <div className="spread" style={{ marginTop: 14 }}>
        <div className="cap">{t('rc.cmp.preview')}</div>
        <div className="seg" role="group" aria-label={t('rc.cmp.previewLang')}>{['en', 'hi', 'kn'].map(l => <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>{t('rc.lang.' + l)}</button>)}</div>
      </div>
      <div className="pc-preview" lang={lang}>
        {prev ? <><b>{prev.title}</b><p>{prev.body}</p></> : <p className="muted">{t('r.kit.loading')}</p>}
      </div>
      <p className="note">{t('rc.cmp.langNote')}</p>

      <div className="cap" style={{ marginTop: 12 }}>{t('rc.cmp.channel')}</div>
      <div className="pc-chips">
        {['in_app', 'whatsapp', 'sms'].map(c => {
          const off = c !== 'in_app' && (!one || !one.revealed || !wa)
          return <button key={c} type="button" className={'chip' + (channel === c ? ' on' : '')} disabled={off} aria-pressed={channel === c}
            title={off ? t('rc.cmp.blindChannel') : undefined} onClick={() => setChannel(c)}>{t('rc.ch.' + c)}</button>
        })}
      </div>
      {(!one || !one.revealed || !wa) && <p className="note">{one && one.revealed ? t('rc.cmp.noOptIn') : t('rc.cmp.blindChannel')}</p>}

      {err && <p className="note bad-t" role="alert">{t.p(err)}</p>}
      {failed.length > 0 && <div className="pc-fails">{failed.map(f => <p key={f.ref} className="note bad-t">{f.ref}: {t.p(f.detail)}</p>)}</div>}
      {links.map(l => <a key={l.ref} className="btn block" href={l.deeplink} target="_blank" rel="noreferrer" style={{ marginTop: 8 }}>
        <Icon n="send" size={16} /> {channel === 'sms' ? t('rc.cmp.openSms') : t('rc.cmp.openWa')}</a>)}

      <p className="note pc-legal">{t('rc.cmp.legal')}</p>
      <div className="sheet-actions">
        <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
        <button className="btn" disabled={busy || !people.length || (needsBody && body.trim().length < 2)} onClick={send}>
          <Icon n="send" size={16} /> {busy ? t('rc.cmp.sending') : t('rc.cmp.send')}</button>
      </div>
    </Sheet>
  )
}
