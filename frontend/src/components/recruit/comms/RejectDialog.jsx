'use client'
// Reject with feedback (package C). Props: { open, onClose, apps: [lite], onDone }.
// 1 reason (required) -> 2 drafted feedback from the proof report: strengths, each unmet skill with proven and needed
// level, a learning path for exactly those gaps, the re-apply rule -> 3 preview in the candidate's language -> send.
// Integrity is a reason only after a flag was reviewed and Confirmed. Bulk: same reason, feedback drafted per person.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { comms, REJECT_CODES } from '@/lib/api_comms'
import { AliasName } from '@/components/recruit/kit'
import { Icon, Sheet, useUI } from '@/components/ui'
import './comms.css'

export default function RejectDialog({ open, onClose, apps, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const list = apps || []
  const one = list.length === 1 ? list[0] : null
  const [reason, setReason] = useState(''), [note, setNote] = useState(''), [reapply, setReapply] = useState(true)
  const [draft, setDraft] = useState(null), [skip, setSkip] = useState([]), [lang, setLang] = useState('en'), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [res, setRes] = useState(null)
  useEffect(() => { if (open) { setReason(''); setNote(''); setReapply(true); setDraft(null); setSkip([]); setErr(''); setRes(null) } }, [open])
  useEffect(() => {
    if (!open || !one) return
    comms.rejectDraft(one.id, { reason_code: reason || 'skill_level' }).then(d => { setDraft(d); setLang(d.lang || 'en') }).catch(e => setErr(e.message))
  }, [open, one?.id, reason])

  const integrityOff = one ? draft && !draft.integrity_ok : true
  async function send() {
    setBusy(true); setErr('')
    try {
      if (one) {
        const gaps = draft?.gaps?.filter(g => !skip.includes(g.skill_id)).map(g => g.skill_id)
        await comms.reject(one.id, { reason_code: reason, note, reapply, gaps: gaps?.length ? gaps : null })
        toast(t('rc.rej.done')); onDone?.()
      } else {
        const r = await comms.rejectMany({ app_ids: list.map(a => a.id), reason_code: reason, note, reapply })
        setRes(r); toast(t('rc.rej.doneN', { n: r.done, m: list.length }))
        if (r.done === list.length) onDone?.()
      }
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const toggle = id => setSkip(skip.includes(id) ? skip.filter(x => x !== id) : [...skip, id])
  const st = draft?.strengths

  return (
    <Sheet open={open} onClose={onClose} title={t('rc.rej.title')}>
      <h2 style={{ marginTop: 0 }}>{t('rc.rej.title')}</h2>
      <p className="muted" style={{ marginTop: -6 }}>{one ? <AliasName app={one} /> : t('rc.rej.bulk', { n: list.length })}</p>
      <p className="note">{t('rc.rej.lede')}</p>

      <div className="cap">{t('rc.rej.step1')}</div>
      <div className="rk-reasons">{REJECT_CODES.map(r => {
        const off = r === 'integrity' && integrityOff
        return <label key={r} className={'rk-reason' + (reason === r ? ' on' : '') + (off ? ' off' : '')} title={off ? t('rc.rej.integrityOff') : undefined}>
          <input type="radio" name="pc-reason" disabled={off} checked={reason === r} onChange={() => setReason(r)} /> {t('r.reason.' + r)}</label>
      })}</div>
      {integrityOff && <p className="note">{t('rc.rej.integrityOff')}</p>}

      {one && reason && <>
        <div className="cap" style={{ marginTop: 14 }}>{t('rc.rej.step2')}</div>
        {!draft ? <p className="muted">{t('r.kit.loading')}</p> : <div className="pc-box">
          {(st?.skills?.length > 0 || st?.interview != null || st?.project) && <>
            <b>{t('rc.rej.strengths')}</b>
            <ul className="pc-list">
              {st.skills.map(s => <li key={s.skill_id}><Icon n="check" size={14} /> {t('rc.rej.met', { skill: s.name, level: s.level })}</li>)}
              {st.interview != null && <li><Icon n="mic" size={14} /> {t('rc.rej.iv', { n: st.interview })}</li>}
              {st.project && <li><Icon n="star" size={14} /> {t('rc.rej.project', { n: st.project.score })}</li>}
            </ul></>}
          <b>{t('rc.rej.gaps')}</b>
          {draft.gaps.length === 0 ? <p className="note">{t('rc.rej.noGaps')}</p> : <ul className="pc-list">
            {draft.gaps.map(g => <li key={g.skill_id}><label className="pc-check">
              <input type="checkbox" checked={!skip.includes(g.skill_id)} onChange={() => toggle(g.skill_id)} />
              <span>{g.proven ? t('rc.rej.gap', { skill: g.name, have: g.have, need: g.need }) : t('rc.rej.gapNone', { skill: g.name, need: g.need })}
                {g.must && <span className="tag bad">{t('rc.rej.must')}</span>}</span></label></li>)}
          </ul>}
          {draft.path.length > 0 && <><b>{t('rc.rej.path', { n: draft.path.length })}</b>
            <ol className="pc-path">{draft.path.filter(p => !skip.includes(p.skill_id)).slice(0, 6).map(p => <li key={p.resource_id + p.week}>
              <span>{p.title}</span> <small className="muted">{p.skill}, {t('rc.rej.mins', { n: p.minutes })}</small></li>)}</ol></>}
          <label className="pc-check" style={{ marginTop: 8 }}><input type="checkbox" checked={reapply} onChange={e => setReapply(e.target.checked)} />
            <span>{draft.reapply_when.length ? t('rc.rej.reapply', { skills: draft.reapply_when.map(r => `${r.name} ${r.level}`).join(', ') }) : t('rc.rej.reapplyAny')}</span></label>
        </div>}
        <div className="spread" style={{ marginTop: 12 }}>
          <div className="cap">{t('rc.rej.step3')}</div>
          <div className="seg">{['en', 'hi', 'kn'].map(l => <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>{t('rc.lang.' + l)}</button>)}</div>
        </div>
        {draft && <div className="pc-preview" lang={lang}><p>{draft.body[lang]}{note.trim() ? '\n\n' + note.trim() : ''}</p></div>}
        {draft && draft.lang && <p className="note">{t('rc.rej.langNote', { lang: t('rc.lang.' + draft.lang) })}</p>}
      </>}

      {!one && reason && <p className="note" style={{ marginTop: 10 }}>{t('rc.rej.bulkNote')}</p>}
      <label className="lbl">{t('rc.rej.note')}</label>
      <textarea value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder={t('rc.rej.notePh')} style={{ minHeight: 60 }} />
      <p className="note">{t('rc.rej.never')}</p>
      {err && <p className="note bad-t" role="alert">{t.p(err)}</p>}
      {res?.results?.filter(r => !r.ok).map(r => { const a = list.find(x => x.id === r.id); return <p key={r.id} className="note bad-t">{a ? <AliasName app={a} /> : r.id}: {t.p(r.detail)}</p> })}
      <div className="sheet-actions">
        <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
        <button className="btn" disabled={busy || !reason || (reason === 'other' && note.trim().length < 5)} onClick={send}>
          {busy ? t('rc.cmp.sending') : one ? t('rc.rej.send') : t('rc.rej.sendN', { n: list.length })}</button>
      </div>
    </Sheet>
  )
}
