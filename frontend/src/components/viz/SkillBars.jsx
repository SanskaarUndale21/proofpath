'use client'
// Skill levels as segmented bars (4 levels). Segments fill one after another when the list scrolls into view.
// The level the job needs is a dashed outline; met or proven skills get the proof seal.
// SkillBars: { items: [{ id, name, level, need, verified }], title, onPick(id) }
// Segs: one bar on its own. MiniSkills: a compact row for lists (recruiter applicants).
import { useT } from '@/lib/i18n'
import Seal from './Seal'
import { useInView } from './motion'
import './viz.css'

export function Segs({ level = 0, need, max = 4, on = true, size }) {
  const t = useT()
  return (
    <span className={'vz-segs' + (size ? ' ' + size : '')} role="img"
      aria-label={need ? t('vz.lvlNeed', { n: level, m: need }) : t('vz.lvl', { n: level })}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={(i < level ? 'f' : '') + (need && i < need && i >= level ? ' need' : '')}>
          <b style={{ transitionDelay: on ? `${i * 70}ms` : '0ms', transform: on && i < level ? 'scaleX(1)' : 'scaleX(0)' }} />
        </i>
      ))}
    </span>
  )
}

export default function SkillBars({ items = [], onPick }) {
  const t = useT()
  const [ref, seen] = useInView(0.2)
  return (
    <ul ref={ref} className="vz-bars">
      {items.map(s => {
        const Row = onPick ? 'button' : 'div'
        return (
          <li key={s.id}>
            <Row className="vz-bar" {...(onPick ? { type: 'button', onClick: () => onPick(s.id) } : {})}>
              <span className="vz-bar-n">{t.p(s.name)}{s.verified && <Seal size={14} />}</span>
              <Segs level={s.level} need={s.need} on={seen} />
              <span className="vz-bar-l">{t('vz.lShort', { n: s.level })}</span>
            </Row>
          </li>
        )
      })}
    </ul>
  )
}

export function MiniSkills({ items = [], label }) {
  const t = useT()
  const [ref, seen] = useInView(0.1)
  if (!items.length) return null
  return (
    <span ref={ref} className="vz-mini" aria-label={label}>
      {items.map(s => (
        <span key={s.id || s.name} className={'vz-mini-s' + (s.need && s.level >= s.need ? ' met' : '')}>
          <span className="vz-mini-n">{t.p(s.name)}</span>
          <Segs level={s.level} need={s.need} on={seen} size="sm" />
          {s.need && s.level >= s.need ? <Seal size={12} /> : null}
        </span>
      ))}
    </span>
  )
}
