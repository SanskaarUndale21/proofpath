'use client'
// Discover filters: start from a job, skills with a minimum level, language, field, proof quality (verified, identity,
// defended project, confidence), recency, growth, work preferences and sort. Controlled: { q, onChange(q), opts, meta }.
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { LevelPick } from './parts'
import { TopProvenFilter } from './Spotlight'
import './talent.css'

export default function FilterPanel({ q, onChange, opts, meta, onReset }) {
  const t = useT()
  const [add, setAdd] = useState('')
  const set = (k, v) => onChange({ ...q, [k]: v })
  const skills = q.skills || []
  const job = opts?.jobs?.find(j => j.id === q.job_id)
  const names = Object.fromEntries((meta?.skills || []).map(s => [s.id, s.name]))
  const allSkills = (meta?.skills || []).filter(s => !skills.find(x => x.skill_id === s.id)).sort((a, b) => a.name.localeCompare(b.name))
  const toggleLang = l => set('languages', (q.languages || []).includes(l) ? q.languages.filter(x => x !== l) : [...(q.languages || []), l])
  const chip = (k, v, label) => <button type="button" className={'ptl-chip' + (q[k] === v ? ' on' : '')} aria-pressed={q[k] === v}
    onClick={() => set(k, q[k] === v ? undefined : v)}>{label}</button>
  return (
    <div>
      <div className="ptl-f">
        <label htmlFor="ptl-job">{t('rtl.f.fromJob')}</label>
        <select id="ptl-job" value={q.job_id || ''} onChange={e => set('job_id', e.target.value || undefined)}>
          <option value="">{t('rtl.f.noJob')}</option>
          {(opts?.jobs || []).map(j => <option key={j.id} value={j.id}>{j.title}</option>)}
        </select>
        {job && <div className="note" style={{ marginTop: 4 }}>{t('rtl.f.jobSkills', { s: job.skills.map(s => `${t.p(s.name)} ${s.min_level}+`).join(', ') })}</div>}
      </div>

      <div className="ptl-f">
        <span className="ptl-fl">{t('rtl.f.skills')}</span>
        {skills.length === 0 && <div className="note">{t('rtl.f.noSkills')}</div>}
        {skills.map(s => (
          <div key={s.skill_id} className="ptl-skill">
            <b title={t.p(names[s.skill_id] || s.skill_id)}>{t.p(names[s.skill_id] || s.skill_id)}</b>
            <LevelPick value={s.min_level} onChange={l => set('skills', skills.map(x => x.skill_id === s.skill_id ? { ...x, min_level: l } : x))}
              label={t('rtl.f.levelFor', { s: t.p(names[s.skill_id] || '') })} />
            <button type="button" className="ptl-x" aria-label={t('rtl.f.remove', { s: t.p(names[s.skill_id] || '') })}
              onClick={() => set('skills', skills.filter(x => x.skill_id !== s.skill_id))}><Icon n="x" size={16} /></button>
          </div>))}
        <div className="ptl-add">
          <select value={add} onChange={e => setAdd(e.target.value)} aria-label={t('rtl.f.addSkill')}>
            <option value="">{t('rtl.f.addSkill')}</option>
            {allSkills.map(s => <option key={s.id} value={s.id}>{t.p(s.name)}</option>)}
          </select>
          <button type="button" className="btn sm ghost" disabled={!add} onClick={() => { set('skills', [...skills, { skill_id: add, min_level: 2 }]); setAdd('') }}>
            {t('rtl.f.add')}</button>
        </div>
        <div className="note" style={{ marginTop: 4 }}>{t('rtl.f.levelHelp')}</div>
      </div>

      <div className="ptl-f">
        <span className="ptl-fl">{t('rtl.f.lang')}</span>
        <div className="ptl-chips">{(opts?.languages || ['English', 'Hindi', 'Kannada']).map(l => (
          <button key={l} type="button" className={'ptl-chip' + ((q.languages || []).includes(l) ? ' on' : '')} aria-pressed={(q.languages || []).includes(l)}
            onClick={() => toggleLang(l)}>{t.p(l)}</button>))}</div>
      </div>

      <div className="ptl-f">
        <span className="ptl-fl">{t('rtl.f.proof')}</span>
        <label className="ptl-toggle"><input type="checkbox" checked={!!q.verified_only} onChange={e => set('verified_only', e.target.checked || undefined)} /> {t('rtl.f.verified')}</label>
        <label className="ptl-toggle"><input type="checkbox" checked={!!q.identity_checked} onChange={e => set('identity_checked', e.target.checked || undefined)} /> {t('rtl.f.identity')}</label>
        <label className="ptl-toggle"><input type="checkbox" checked={!!q.has_project} onChange={e => set('has_project', e.target.checked || undefined)} /> {t('rtl.f.project')}</label>
      </div>

      <TopProvenFilter value={q.top_skill} onChange={v => set('top_skill', v)} skills={meta?.skills || []} />

      <div className="ptl-f">
        <span className="ptl-fl">{t('rtl.f.conf')}</span>
        <div className="ptl-chips">{chip('min_confidence', 'medium', t('rtl.f.confMed'))}{chip('min_confidence', 'high', t('rtl.f.confHigh'))}</div>
      </div>

      <div className="ptl-f">
        <span className="ptl-fl">{t('rtl.f.recent')}</span>
        <div className="ptl-chips">{[30, 60, 90].map(d => <span key={d}>{chip('proved_within_days', d, t('rtl.f.days', { n: d }))}</span>)}</div>
      </div>

      <div className="ptl-f">
        <span className="ptl-fl">{t('rtl.f.growth')}</span>
        <div className="ptl-chips">{[1, 2, 3].map(g => <span key={g}>{chip('min_growth', g, t('rtl.f.grew', { n: g }))}</span>)}</div>
        <div className="note" style={{ marginTop: 4 }}>{t('rtl.f.growthHelp')}</div>
      </div>

      <div className="ptl-f">
        <label htmlFor="ptl-loc">{t('rtl.f.loc')}</label>
        <select id="ptl-loc" value={q.location || ''} onChange={e => set('location', e.target.value || undefined)}>
          <option value="">{t('rtl.f.any')}</option>
          {(opts?.locations || []).map(l => <option key={l} value={l}>{l}</option>)}
          <option value="remote">{t('rtl.loc.remote')}</option>
        </select>
        <div className="note" style={{ marginTop: 4 }}>{t('rtl.f.locHelp')}</div>
      </div>

      <div className="ptl-f">
        <span className="ptl-fl">{t('rtl.f.openTo')}</span>
        <div className="ptl-chips">{chip('open_to', 'job', t('rtl.kind.job'))}{chip('open_to', 'internship', t('rtl.kind.internship'))}</div>
      </div>

      <div className="ptl-f">
        <label htmlFor="ptl-field">{t('rtl.f.field')}</label>
        <select id="ptl-field" value={q.field || ''} onChange={e => set('field', e.target.value || undefined)}>
          <option value="">{t('rtl.f.any')}</option>
          {(opts?.fields || []).map(f => <option key={f.id} value={f.id}>{t.p(f.name)}</option>)}
        </select>
      </div>

      <div className="ptl-f">
        <label htmlFor="ptl-sort">{t('rtl.f.sort')}</label>
        <select id="ptl-sort" value={q.sort || 'match'} onChange={e => set('sort', e.target.value)}>
          <option value="match">{t('rtl.sort.match')}</option>
          <option value="growth">{t('rtl.sort.growth')}</option>
          <option value="recent">{t('rtl.sort.recent')}</option>
        </select>
      </div>
      {onReset && <button type="button" className="btn sm ghost" onClick={onReset}>{t('rtl.f.reset')}</button>}
      <p className="note" style={{ marginTop: 10 }}>{t('rtl.f.never')}</p>
    </div>
  )
}
