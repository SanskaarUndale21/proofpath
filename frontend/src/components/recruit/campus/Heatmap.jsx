'use client'
// Skill heatmap for a placement cell: rows are skills the students' target roles need, columns are proven levels 0 to 4,
// each cell counts students. A row adds up to the number of students. Props: { rows: [{skill_id, skill, levels:[n0..n4], needed_by}], size }
import { useT } from '@/lib/i18n'
import '../talent/talent.css'

export default function Heatmap({ rows, size }) {
  const t = useT()
  if (!rows?.length) return <p className="muted">{t('rtl.cam.noHeat')}</p>
  const max = Math.max(1, ...rows.flatMap(r => r.levels))
  const bg = n => n ? `color-mix(in srgb, var(--mk) ${Math.round(18 + 82 * n / max)}%, var(--s1))` : 'var(--s1)'
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="ptl-heat" aria-label={t('rtl.cam.heat')}>
        <thead><tr><th>{t('rtl.cam.skill')}</th>{[0, 1, 2, 3, 4].map(l => <th key={l} title={t('rtl.lvl', { n: l })}>{l === 0 ? t('rtl.cam.l0') : 'L' + l}</th>)}
          <th>{t('rtl.cam.neededBy')}</th></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.skill_id}>
            <td title={t.p(r.skill)}>{t.p(r.skill)}</td>
            {r.levels.map((n, l) => <td key={l} className={'c' + (n ? '' : ' z')} style={{ background: bg(n), color: n / max > .55 ? 'var(--onmk)' : undefined }}
              title={t('rtl.cam.cell', { n, l, s: t.p(r.skill) })}>{n}</td>)}
            <td className="need">{t('rtl.cam.of', { n: r.needed_by, m: size })}</td>
          </tr>))}</tbody>
      </table>
      <div className="ptl-scale"><span>{t('rtl.cam.fewer')}</span>{[0, .25, .5, .75, 1].map(x => <i key={x} style={{ background: bg(x * max) }} />)}<span>{t('rtl.cam.more')}</span></div>
    </div>
  )
}
