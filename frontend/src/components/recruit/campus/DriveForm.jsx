'use client'
// Employer: create a campus drive. Jobs, placement cells, eligibility (defaults to the jobs' skills), an optional marks
// cut-off that needs a written reason (it is a proxy for background), timeline and interview slots per day.
// Props: { open, onClose, institutions: [{id,name}], onMade(drive) }
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Sheet, useUI } from '@/components/ui'
import { campus, talent } from '@/lib/api_talent'
import '../talent/talent.css'

const plus = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10) }

export default function DriveForm({ open, onClose, institutions = [], onMade }) {
  const t = useT()
  const { toast } = useUI()
  const [jobs, setJobs] = useState(null)
  const [f, setF] = useState({})
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => {
    if (!open) return
    setErr('')
    setF({ title: '', job_ids: [], institution_ids: institutions.map(i => i.id).slice(0, 1), register_by: plus(14), challenge_from: plus(15),
      challenge_to: plus(19), day1: plus(23), day2: plus(24), capacity: 10, cgpa: false, cgpa_value: 6, cgpa_reason: '' })
    talent.options().then(o => setJobs(o.jobs)).catch(e => setErr(e.message))
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const tog = (k, id) => setF(x => ({ ...x, [k]: x[k].includes(id) ? x[k].filter(y => y !== id) : [...x[k], id] }))
  const picked = (jobs || []).filter(j => f.job_ids?.includes(j.id))
  const skills = Object.values(Object.fromEntries(picked.flatMap(j => j.skills).map(s => [s.skill_id, s])))
  async function go() {
    setBusy(true); setErr('')
    try {
      const d = await campus.newDrive({
        title: f.title.trim(), job_ids: f.job_ids, institution_ids: f.institution_ids, capacity: +f.capacity || 10,
        proxies: f.cgpa ? [{ key: 'min_cgpa', value: +f.cgpa_value, reason: f.cgpa_reason }] : [],
        timeline: { register_by: f.register_by, challenge_from: f.challenge_from, challenge_to: f.challenge_to, interview_days: [f.day1, f.day2].filter(Boolean) },
      })
      toast(t('rtl.df.made')); onMade?.(d); onClose()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const ok = f.title?.trim().length >= 3 && f.job_ids?.length && f.institution_ids?.length && (!f.cgpa || f.cgpa_reason.trim().length >= 10)
  return (
    <Sheet open={open} onClose={onClose} title={t('rtl.df.title')}>
      <div className="ptl-sheet">
        <h2>{t('rtl.df.title')}</h2>
        <p className="muted">{t('rtl.df.body')}</p>
        <label className="l" htmlFor="ptl-df-t">{t('rtl.df.name')}</label>
        <input id="ptl-df-t" type="text" maxLength={120} value={f.title || ''} onChange={e => set('title', e.target.value)} placeholder={t('rtl.df.namePh')} />
        <div className="cap">{t('rtl.df.jobs')}</div>
        {(jobs || []).map(j => <label key={j.id} className={'ptl-opt' + (f.job_ids?.includes(j.id) ? ' on' : '')}>
          <input type="checkbox" checked={!!f.job_ids?.includes(j.id)} onChange={() => tog('job_ids', j.id)} /> {j.title}</label>)}
        <div className="cap" style={{ marginTop: 8 }}>{t('rtl.df.cells')}</div>
        {institutions.map(i => <label key={i.id} className={'ptl-opt' + (f.institution_ids?.includes(i.id) ? ' on' : '')}>
          <input type="checkbox" checked={!!f.institution_ids?.includes(i.id)} onChange={() => tog('institution_ids', i.id)} /> {i.name}</label>)}
        <div className="cap" style={{ marginTop: 8 }}>{t('rtl.df.elig')}</div>
        <div className="ptl-tags" style={{ margin: '4px 0 6px' }}>{skills.length ? skills.map(s => <span key={s.skill_id} className="ptl-tag">{t.p(s.name)} {s.min_level}+</span>)
          : <span className="note">{t('rtl.df.eligNone')}</span>}</div>
        <label className="ptl-toggle"><input type="checkbox" checked={!!f.cgpa} onChange={e => set('cgpa', e.target.checked)} /> {t('rtl.df.cgpa')}</label>
        {f.cgpa && <div className="ptl-warn"><b>{t('rtl.df.cgpaWarnT')}</b>{t('rtl.df.cgpaWarn')}
          <div className="ptl-form-grid" style={{ marginTop: 8 }}>
            <div><label htmlFor="ptl-df-cv">{t('rtl.df.cgpaMin')}</label><input id="ptl-df-cv" type="number" min="0" max="10" step="0.1" value={f.cgpa_value} onChange={e => set('cgpa_value', e.target.value)} /></div>
            <div><label htmlFor="ptl-df-cr">{t('rtl.df.cgpaWhy')}</label><input id="ptl-df-cr" type="text" maxLength={300} value={f.cgpa_reason} onChange={e => set('cgpa_reason', e.target.value)} /></div>
          </div></div>}
        <div className="cap" style={{ marginTop: 8 }}>{t('rtl.df.when')}</div>
        <div className="ptl-form-grid">
          <div><label htmlFor="ptl-df-r">{t('rtl.tl.register')}</label><input id="ptl-df-r" type="date" value={f.register_by || ''} onChange={e => set('register_by', e.target.value)} /></div>
          <div><label htmlFor="ptl-df-cap">{t('rtl.df.capacity')}</label><input id="ptl-df-cap" type="number" min="1" max="200" value={f.capacity || ''} onChange={e => set('capacity', e.target.value)} /></div>
          <div><label htmlFor="ptl-df-cf">{t('rtl.tl.chFrom')}</label><input id="ptl-df-cf" type="date" value={f.challenge_from || ''} onChange={e => set('challenge_from', e.target.value)} /></div>
          <div><label htmlFor="ptl-df-ct">{t('rtl.tl.chTo')}</label><input id="ptl-df-ct" type="date" value={f.challenge_to || ''} onChange={e => set('challenge_to', e.target.value)} /></div>
          <div><label htmlFor="ptl-df-d1">{t('rtl.df.day1')}</label><input id="ptl-df-d1" type="date" value={f.day1 || ''} onChange={e => set('day1', e.target.value)} /></div>
          <div><label htmlFor="ptl-df-d2">{t('rtl.df.day2')}</label><input id="ptl-df-d2" type="date" value={f.day2 || ''} onChange={e => set('day2', e.target.value)} /></div>
        </div>
        {err && <div className="note bad-t" role="alert">{t.p(err)}</div>}
        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
          <button className="btn" disabled={busy || !ok} onClick={go}>{t('rtl.df.create')}</button>
        </div>
      </div>
    </Sheet>
  )
}
