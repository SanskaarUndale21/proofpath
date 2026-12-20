'use client'
// Apply to a job from the feed: resume (saved, PDF or pasted text), then the verification pipeline runs and the
// learner sees their proof report right away. Same flow as the old opportunity feed.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { Icon, Sheet } from '@/components/ui'
import Screening from '@/components/Screening'

const toB64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f) })

export default function Apply({ post, user, onClose, onDone }) {
  const t = useT()
  const [step, setStep] = useState('resume'), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [text, setText] = useState(''), [res, setRes] = useState(null), [has, setHas] = useState(false)
  useEffect(() => {
    if (!post || !user?.learner_id) return
    setStep('resume'); setRes(null); setErr('')
    api.claims(user.learner_id).then(c => setHas(!!c.resume)).catch(() => setHas(false))
  }, [post?.id])
  async function upload(body) {
    setBusy(true); setErr('')
    try { await api.resume(user.learner_id, body); setHas(true); await go() } catch (e) { setErr(e.message); setBusy(false) }
  }
  async function go() {
    setBusy(true); setStep('checking'); setErr('')
    try { const a = await api.apply(post.job?.id || post.job_id); setRes(a); setStep('done'); onDone() } catch (e) { setErr(e.message); setStep('resume') } finally { setBusy(false) }
  }
  return (
    <Sheet open={!!post} onClose={onClose} title={t('feed.apply')}>
      {post && <h2 style={{ marginTop: 0 }}>{post.job?.title || post.title}</h2>}
      {step === 'resume' && <>
        {has && <button className="btn block" disabled={busy} onClick={go}>{t('feed.applySaved')}</button>}
        <p className="muted" style={{ textAlign: 'center' }}>{has ? t('feed.orUpload') : t('feed.uploadToApply')}</p>
        <label className="btn ghost block" style={{ cursor: 'pointer' }}><Icon n="download" size={18} /> {t('feed.uploadPdf')}
          <input type="file" accept=".pdf,application/pdf" hidden onChange={async e => { const f = e.target.files[0]; if (f) upload({ pdf_b64: await toB64(f) }) }} /></label>
        <textarea style={{ marginTop: 10 }} value={text} onChange={e => setText(e.target.value)} placeholder={t('feed.phPaste')} />
        <button className="btn block" disabled={busy || text.trim().length < 30} onClick={() => upload({ text })}>{t('feed.applyText')}</button>
        {err && <p className="bad-t">{err}</p>}
      </>}
      {step === 'checking' && <div className="checking">
        {['feed.chk1', 'feed.chk2', 'feed.chk3', 'feed.chk4', 'feed.chk5'].map((s, i) =>
          <div key={s} className="checkline" style={{ animationDelay: `${i * .5}s` }}><span className="spin" /> {t(s)}</div>)}
      </div>}
      {step === 'done' && res && <>
        <div className="banner ok"><Icon n="check" /> {t('feed.appliedBanner')}</div>
        <Screening r={res.report} learner />
        <div className="sheet-actions"><Link className="btn ghost" href={`/l/applications?id=${res.id}`}>{t('ma.seeApp')}</Link><button className="btn" onClick={onClose}>{t('done')}</button></div>
      </>}
    </Sheet>
  )
}
