'use client'
// Placement cell student list (its own consenting students, by name). Select rows to nudge or nominate.
// Props: { rows, sel, onSel(ids) }
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { Spark, When } from '../talent/parts'
import '../talent/talent.css'

const COLS = '30px minmax(0,1.5fr) 92px minmax(110px,1fr) minmax(0,1.2fr) 70px 104px 64px'

export default function StudentTable({ rows, sel, onSel }) {
  const t = useT()
  const all = rows.length > 0 && rows.every(r => sel.includes(r.learner_id))
  const tog = id => onSel(sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id])
  return (
    <div className="ptl-tbl">
      <div className="ptl-st h" style={{ '--cols': COLS }}>
        <span><input type="checkbox" checked={all} aria-label={t('rtl.st.selectAll')}
          onChange={e => onSel(e.target.checked ? [...new Set([...sel, ...rows.map(r => r.learner_id)])] : sel.filter(x => !rows.some(r => r.learner_id === x)))} /></span>
        <span>{t('rtl.st.student')}</span><span>{t('rtl.st.batch')}</span><span>{t('rtl.st.ready')}</span><span>{t('rtl.st.next')}</span>
        <span>{t('rtl.st.growth')}</span><span>{t('rtl.st.active')}</span><span>{t('rtl.st.apps')}</span>
      </div>
      {rows.map(r => (
        <div key={r.learner_id} className={'ptl-st' + (sel.includes(r.learner_id) ? ' sel' : '')} style={{ '--cols': COLS }}>
          <span><input type="checkbox" checked={sel.includes(r.learner_id)} onChange={() => tog(r.learner_id)} aria-label={t('rtl.st.pick', { n: r.name })} /></span>
          <span style={{ minWidth: 0 }}><Link className="nm" href={`/r/talent/profile?id=${r.learner_id}`}>{r.name}</Link>
            <span className="sub">{t.p(r.target_role)}{r.signed ? ` · ${t('rtl.card.signed')}` : ''}</span></span>
          <span className="ptl-c"><i className="ptl-lbl">{t('rtl.st.batch')}</i>{r.branch} {r.batch}</span>
          <span className="ptl-c" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><i className="ptl-lbl">{t('rtl.st.ready')}</i>
            <span className="ptl-meter mk" style={{ flex: 1, minWidth: 50 }}><i style={{ width: `${r.readiness}%` }} /></span><b>{r.readiness}%</b></span>
          <span className="ptl-c"><i className="ptl-lbl">{t('rtl.st.next')}</i>{r.ready ? <span className="ptl-tag ok"><Icon n="tick" size={12} /> {t('rtl.st.isReady')}</span>
            : <span className="sub">{t('rtl.st.needs', { s: r.missing.slice(0, 2).map(m => t.p(m)).join(', ') })}</span>}</span>
          <span className="ptl-c"><i className="ptl-lbl">{t('rtl.st.growth')}</i>{r.growth > 0 ? <b>+{r.growth}</b> : <span className="sub">0</span>} <Spark points={r.series} w={36} /></span>
          <span className="ptl-c"><i className="ptl-lbl">{t('rtl.st.active')}</i>{r.stuck ? <span className="ptl-tag" style={{ borderColor: 'var(--warn)', color: 'var(--warn)' }}>{t('rtl.st.stuck')}</span>
            : <When at={r.last_active} />}</span>
          <span className="ptl-c"><i className="ptl-lbl">{t('rtl.st.apps')}</i>{r.applications}{r.offers ? <span className="ptl-tag up">{t('rtl.st.offers', { n: r.offers })}</span> : null}</span>
        </div>))}
    </div>
  )
}
