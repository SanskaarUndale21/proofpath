'use client'
// "Top proven" spotlight for recruiters: learners who opted in, ranked by proof earned from verified evidence this
// month, or the top 10% proven in one skill. Blind codes only. A way to find people, never a gate on applications.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { talent } from '@/lib/api_talent'
import './talent.css'

export function TopProvenFilter({ value, onChange, skills }) {
  const t = useT()
  const list = [...skills].sort((a, b) => a.name.localeCompare(b.name))
  return (
    <div className="ptl-f">
      <label htmlFor="ptl-top">{t('cpr.topTitle')}</label>
      <select id="ptl-top" value={value || ''} onChange={e => onChange(e.target.value || undefined)}>
        <option value="">{t('cpr.topAny')}</option>
        {list.map(s => <option key={s.id} value={s.id}>{t('cpr.topSkill', { s: t.p(s.name) })}</option>)}
      </select>
      <div className="note" style={{ marginTop: 4 }}>{t('cpr.topHelp')}</div>
    </div>
  )
}

export default function Spotlight({ field, onSkill }) {
  const t = useT()
  const [d, setD] = useState(null)
  useEffect(() => { talent.spotlight({ field }).then(setD).catch(() => setD({ items: [] })) }, [field])
  if (!d) return null
  return (
    <section className="ptl-panel" style={{ marginBottom: 12 }} aria-label={t('cpr.title')}>
      <div className="spread" style={{ gap: 8, flexWrap: 'wrap' }}>
        <b><Icon n="trophy" size={16} /> {t('cpr.title')}</b>
        <span className="note">{t('cpr.lede')}</span>
      </div>
      {d.items.length === 0 ? <p className="muted" style={{ margin: '8px 0 0' }}>{t('cpr.none')}</p> :
        <div className="ptl-spot">
          {d.items.slice(0, 8).map((c, i) => (
            <div key={c.alias} className="ptl-spot-card">
              <span className="ptl-spot-n">{i + 1}</span>
              <span style={{ minWidth: 0 }}>
                {c.can_open ? <Link href={`/r/talent/profile?id=${c.alias}`} className="ptl-name">{t('r.blind.alias', { a: c.alias })}</Link>
                  : <b>{t('r.blind.alias', { a: c.alias })}</b>}
                <small>{t('cpr.month', { n: c.spot.month })} · {t.p(c.target_role || '')}</small>
                <span className="ptl-spot-sk">{(c.top || []).slice(0, 3).map(s => (
                  <button key={s.skill_id} type="button" className="ptl-tag" onClick={() => onSkill(s.skill_id)} title={t('cpr.topSkill', { s: t.p(s.name) })}>
                    {t.p(s.name)} {s.level}</button>))}</span>
              </span>
            </div>))}
        </div>}
      <details style={{ marginTop: 8 }}><summary className="note" style={{ cursor: 'pointer' }}>{t('cpr.howT')}</summary><p className="note">{t('cpr.how')}</p></details>
    </section>
  )
}
