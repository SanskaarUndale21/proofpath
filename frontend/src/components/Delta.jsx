'use client'
// "What changed": level deltas + ready % before/after + the next step. Ends every challenge and interview.
import { useT } from '@/lib/i18n'
import NextStep from './NextStep'
import { Icon, useUI } from './ui'
import { XpBurst } from './Tracks'

export default function Delta({ d }) {
  const t = useT()
  const { openSkill } = useUI()
  if (!d) return null
  const up = d.ready_pct.to - d.ready_pct.from
  return (
    <div>
      <div className="kicker">{t('whatChanged')}</div>
      <h1 style={{ marginBottom: 6 }}>{t('ready')} {d.ready_pct.to}%
        {up !== 0 && <span className={up > 0 ? 'ok-t' : 'muted'} style={{ fontSize: 20, marginLeft: 8 }}>{up > 0 ? '+' : ''}{up}</span>}</h1>
      <XpBurst n={d.xp} label={d.changed.some(c => c.to > c.from) ? 'including level-up bonus' : 'for this session'} />
      {d.changed.length === 0 && <p className="muted">{t('noChange')}</p>}
      {d.changed.map(c => (
        <button key={c.skill_id} className={'delta levelup' + (c.to < c.from ? ' down' : '')} onClick={() => openSkill(c.skill_id)}>
          <span style={{ flex: 1, textAlign: 'left' }}>{c.skill}</span>
          <span className="from">{c.from}</span><Icon n="arrow" size={16} /><span className="to">{c.to}</span>
        </button>
      ))}
      <div style={{ marginTop: 16 }}><NextStep n={d.next} compact /></div>
    </div>
  )
}
