'use client'
// Builder step 2 parts: one skill row (level 1 to 4 with what it means, weight 1 to 5, must-have), the skill search,
// and the weight share bar.
import { useMemo, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './jobs.css'

export function Seg({ value, options, onChange, label }) {
  return <span className="pj-seg" role="radiogroup" aria-label={label}>
    {options.map(o => <button key={o} type="button" role="radio" aria-checked={value === o} className={value === o ? 'on' : ''} onClick={() => onChange(o)}>{o}</button>)}
  </span>
}

export default function SkillRow({ s, name, onChange, onRemove, locked }) {
  const t = useT()
  return (
    <div className="pj-skrow">
      <div className="pj-skrow-top">
        <b>{name}</b>
        <label className="pj-toggle"><input type="checkbox" checked={!!s.must} onChange={e => onChange({ must: e.target.checked })} /> {t('rj.b.must')}</label>
        {!locked && <button type="button" className="pj-rm" onClick={onRemove} aria-label={t('rj.b.remove', { s: name })} title={t('rj.b.remove', { s: name })}><Icon n="x" size={16} /></button>}
      </div>
      <div className="pj-skrow-ctl">
        <span>{t('rj.b.level')}</span>
        <Seg value={s.min_level} options={[1, 2, 3, 4]} onChange={v => onChange({ min_level: v })} label={t('rj.b.levelOf', { s: name })} />
        <div className="pj-lvdesc">{t('rj.lvl.' + s.min_level)}</div>
        <span>{t('rj.b.weight')}</span>
        <Seg value={s.weight} options={[1, 2, 3, 4, 5]} onChange={v => onChange({ weight: v })} label={t('rj.b.weightOf', { s: name })} />
      </div>
    </div>
  )
}

export function SkillSearch({ skills, chosen, onAdd }) {
  const t = useT()
  const [q, setQ] = useState(''), [open, setOpen] = useState(false)
  const hits = useMemo(() => {
    const x = q.trim().toLowerCase()
    if (!x) return []
    return skills.filter(s => !chosen.has(s.id) && (s.name.toLowerCase().includes(x) || (s.aliases || []).some(a => a.toLowerCase().includes(x)))).slice(0, 8)
  }, [q, skills, chosen])
  return (
    <div className="pj-addsk">
      <label className="lbl" htmlFor="pj-sks">{t('rj.b.addSkill')}</label>
      <input id="pj-sks" type="search" value={q} onChange={e => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)} placeholder={t('rj.b.addSkillPh')} autoComplete="off" />
      {open && q.trim() && <div className="pj-addsk-list" role="listbox">
        {hits.length ? hits.map(s => <button key={s.id} type="button" role="option" aria-selected="false" onMouseDown={e => e.preventDefault()}
          onClick={() => { onAdd(s.id); setQ('') }}><span>{s.name}</span><small>{s.category}</small></button>)
          : <button type="button" disabled>{t('rj.b.noSkill')}</button>}
      </div>}
    </div>
  )
}

export function ShareBar({ rows, nameOf }) {
  const t = useT()
  const total = rows.reduce((a, s) => a + (s.weight || 3), 0) || 1
  return (
    <div className="pj-share">
      <div className="cap">{t('rj.b.shares')}</div>
      <div className="pj-sharebar" aria-hidden="true">{rows.map(s => <i key={s.skill_id} className={s.must ? 'm' : ''} style={{ width: (100 * (s.weight || 3) / total) + '%' }} />)}</div>
      <div className="pj-sharelist">{rows.map(s => <span key={s.skill_id}><b>{Math.round(100 * (s.weight || 3) / total)}%</b> {nameOf(s.skill_id)}{s.must ? ' *' : ''}</span>)}</div>
    </div>
  )
}
