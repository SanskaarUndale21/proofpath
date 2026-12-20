'use client'
// My scorecard (package D): one row per focus skill from the interview kit. Rating 1 to 4 with the rubric anchor,
// an evidence note (15+ characters, checked again by the server), overall recommendation, private notes.
// Save draft keeps it editable; Submit locks it and unlocks the other scorecards for me.
import { useEffect, useMemo, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon, useUI } from '@/components/ui'
import { team } from '@/lib/api_team'

export function RecTag({ rec }) {
  const t = useT()
  if (!rec) return <span className="pt-rec none">{t('rt.sc.noRec')}</span>
  return <span className={'pt-rec r-' + rec}>{t('rt.rec.' + rec)}</span>
}

export function Ratings({ card, kit }) {
  const t = useT()
  const name = sid => kit?.focus?.find(f => f.skill_id === sid)?.name || sid
  return (
    <div className="pt-rates">
      {card.ratings.filter(r => r.rating).map(r => (
        <div key={r.skill_id} className="pt-rate">
          <span className="pt-rname">{r.name || name(r.skill_id)}</span>
          <span className={'pt-rnum v' + r.rating} title={t('rt.kit.a' + r.rating)}>{r.rating}<small>/4</small></span>
          {r.note && <p>{r.note}</p>}
        </div>
      ))}
      {card.notes && <p className="pt-cnotes"><b>{t('rt.sc.notes')}:</b> {card.notes}</p>}
    </div>
  )
}

export default function ScorecardForm({ appId, kit, mine, recs, noteMin = 15, onSaved }) {
  const t = useT(), { toast } = useUI()
  const focus = kit?.focus || []
  const init = useMemo(() => {
    const by = Object.fromEntries((mine?.ratings || []).map(r => [r.skill_id, r]))
    return focus.map(f => ({ skill_id: f.skill_id, rating: by[f.skill_id]?.rating || null, note: by[f.skill_id]?.note || '' }))
  }, [mine, focus])
  const [rows, setRows] = useState(init), [rec, setRec] = useState(mine?.recommendation || null), [notes, setNotes] = useState(mine?.notes || '')
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [confirm, setConfirm] = useState(false), [touched, setTouched] = useState(false)
  useEffect(() => { setRows(init); setRec(mine?.recommendation || null); setNotes(mine?.notes || '') }, [init, mine])
  const set = (i, k, v) => setRows(rs => rs.map((r, j) => j === i ? { ...r, [k]: v } : r))
  const rated = rows.filter(r => r.rating)
  const short = rated.filter(r => r.note.trim().length < noteMin)
  const ready = rated.length > 0 && !short.length && rec
  async function save(submit) {
    setBusy(true); setErr('')
    try {
      const r = await team.saveMine(appId, { ratings: rows.filter(r => r.rating || r.note.trim()), recommendation: rec, notes, submit })
      toast(t(submit ? 'rt.sc.submitted' : 'rt.sc.saved')); setConfirm(false); onSaved?.(r)
    } catch (e) { setErr(t.p(e.message)) } finally { setBusy(false) }
  }
  if (!focus.length) return <p className="muted">{t('rt.sc.noSkills')}</p>
  return (
    <div className="pt-form">
      {focus.map((f, i) => {
        const r = rows[i] || {}
        const len = (r.note || '').trim().length
        const bad = touched && r.rating && len < noteMin
        return (
          <fieldset key={f.skill_id} className="pt-skill">
            <legend>
              <b>{f.name}</b>
              <span className={'pt-why w-' + f.why}>{t('rt.kit.why.' + f.why)}</span>
              <small className="muted">{t('rt.kit.lv', { a: f.level, b: f.need })}</small>
            </legend>
            <details className="pt-qs">
              <summary>{t('rt.kit.ask')}</summary>
              <ul>{f.question_keys.map(k => <li key={k}>{t('rt.kit.' + k, { skill: f.name, need: f.need })}</li>)}</ul>
            </details>
            <div className="pt-scale" role="radiogroup" aria-label={t('rt.sc.rateAria', { s: f.name })}>
              {[1, 2, 3, 4].map(v => (
                <button key={v} type="button" role="radio" aria-checked={r.rating === v} className={r.rating === v ? 'on' : ''}
                  onClick={() => set(i, 'rating', r.rating === v ? null : v)} title={t('rt.kit.a' + v)}>
                  <b>{v}</b><small>{t('rt.kit.s' + v)}</small>
                </button>
              ))}
            </div>
            {r.rating && <p className="pt-anchor">{t('rt.kit.a' + r.rating)}</p>}
            <label className="pt-evl" htmlFor={'ev-' + f.skill_id}>{t('rt.sc.evidence')}</label>
            <textarea id={'ev-' + f.skill_id} value={r.note} maxLength={600} rows={2} onBlur={() => setTouched(true)}
              placeholder={t('rt.sc.evidenceHint')} onChange={e => set(i, 'note', e.target.value)} className={bad ? 'bad' : ''} />
            <small className={'pt-count' + (bad ? ' bad-t' : '')}>{r.rating ? (len < noteMin ? t('rt.sc.needMore', { n: noteMin - len }) : t('rt.sc.ok')) : t('rt.sc.optional')}</small>
          </fieldset>
        )
      })}
      <div className="pt-overall">
        <div className="cap">{t('rt.sc.overall')}</div>
        <div className="pt-recs" role="radiogroup" aria-label={t('rt.sc.overall')}>
          {recs.map(k => <button key={k} type="button" role="radio" aria-checked={rec === k} className={'r-' + k + (rec === k ? ' on' : '')} onClick={() => setRec(k)}>{t('rt.rec.' + k)}</button>)}
        </div>
        <label className="pt-evl" htmlFor="pt-notes">{t('rt.sc.notesL')}</label>
        <textarea id="pt-notes" rows={2} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} placeholder={t('rt.sc.notesHint')} />
      </div>
      {err && <p className="note bad-t">{err}</p>}
      {!confirm ? (
        <div className="pt-formbar">
          <button className="btn ghost" disabled={busy} onClick={() => save(false)}>{t('rt.sc.draft')}</button>
          <button className="btn" disabled={busy || !ready} onClick={() => { setTouched(true); setConfirm(true) }}>{t('rt.sc.submit')}</button>
          {!ready && <small className="muted">{!rated.length ? t('rt.sc.needRate') : short.length ? t('rt.sc.needNotes', { n: short.length }) : t('rt.sc.needRec')}</small>}
        </div>
      ) : (
        <div className="pt-confirm" role="alertdialog" aria-label={t('rt.sc.lockT')}>
          <Icon n="lock" size={18} />
          <div><b>{t('rt.sc.lockT')}</b><p className="muted">{t('rt.sc.lockB')}</p></div>
          <div className="pt-formbar">
            <button className="btn ghost" onClick={() => setConfirm(false)}>{t('r.kit.cancel')}</button>
            <button className="btn" disabled={busy} onClick={() => save(true)}>{t('rt.sc.submitNow')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
