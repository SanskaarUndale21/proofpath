'use client'
// Path tab building blocks: headline, gap list, the one "Next up" card, the week by week timeline, role picker.
import Link from 'next/link'
import { Icon } from '@/components/ui'
import { useT } from '@/lib/i18n'
import { canvasHref, fmtTime, KIND_ICON, STATUS } from './road'
import './path.css'

export function LevelBar({ have = 0, need = 0, ready }) {
  const t = useT()
  return (
    <span className={'pp-lvl' + (ready ? ' ready' : '')} aria-label={t('path.lvlAria', { have, need })}>
      {[1, 2, 3, 4].map(i => <i key={i} className={(i <= have ? 'on' : '') + (i <= need ? ' need' : '')} />)}
    </span>
  )
}

export function Step({ n, title, sub, right }) {
  return (
    <div className="pp-step">
      <span className="n">{n}</span>
      <h2 style={{ flex: 1 }}>{title}<span className="sub">{sub}</span></h2>
      {right}
    </div>
  )
}

export function Summary({ s, skills }) {
  const t = useT()
  const req = skills.filter(x => x.required)
  const hrs = s.hours
  return (
    <div className="card pp-sum">
      <div className="big2">{t('c.of', { a: s.ready, b: s.total })}<small>{t('path.readySmall')}</small></div>
      <div className="pp-segs" aria-hidden="true">{req.map(x => <i key={x.skill_id} className={x.status} title={x.skill} />)}</div>
      <p>
        {s.to_go === 0 ? <b>{t('home.allMet')}</b>
          : <><b>{t('path.toGoB', { n: s.to_go })}</b>{t('path.sumRest', { w: t('c.weeks', { n: s.weeks }), h: hrs })}</>}
        {s.untested > 0 && <span className="muted"> {t('path.untestedN', { n: s.untested })}</span>}
      </p>
    </div>
  )
}

export function GapList({ skills, onOpen }) {
  const t = useT()
  return (
    <>
      <div className="card pp-gap">
        {skills.map(x => {
          const st = STATUS[x.status]
          const lvlText = x.status === 'untested' ? t('path.lvUntested', { need: x.need })
            : x.status === 'ready' ? t('path.lvReady', { have: x.have, need: x.need })
              : t('path.lvGap', { have: x.have, need: x.need })
          return (
            <button key={x.skill_id} className={'pp-row ' + x.status} onClick={() => onOpen(x.skill_id)}>
              <span className="nm">{x.skill}</span>
              <span className={'tag st ' + (st.cls || 'dash')}>{t(st.label)}</span>
              <span className="lv"><LevelBar have={x.have} need={x.need} ready={x.status === 'ready'} /><span>{lvlText}</span>
                {x.week && x.status !== 'ready' && <span className="tag">{t('path.planWeek', { w: x.week })}</span>}</span>
              <span className="why">
                {x.why ? <><b>{t('path.why')}</b> {t.p(x.why)}</> : x.status === 'untested' ? t('path.takeShort') : null}
                {!x.required && x.prereq_of.length > 0 && <> {t('path.neededFirst', { list: t.list(x.prereq_of) })}</>}
                {x.asked_by && <> <span className="tag ac">{t('askedBy', { org: x.asked_by })}</span></>}
              </span>
            </button>
          )
        })}
      </div>
      <div className="pp-legend">
        <span><i className="on" /> {t('path.lgProven')}</span>
        <span><i /> {t('path.lgNeeded')}</span>
        <span><i className="mk" /> {t('path.lgReady')}</span>
      </div>
    </>
  )
}

function Badges({ r }) {
  const t = useT()
  return (
    <span className="pp-badges">
      {r.kind && <span className="tag"><Icon n={KIND_ICON[r.kind] || 'book'} size={12} />{t.p(r.kind)}</span>}
      <span className="tag">{fmtTime(r.minutes, t)}</span>
      {r.language && <span className="tag">{t.p(r.language)}</span>}
      {r.data_use && <span className={'tag' + (r.data_use === 'high' ? ' warn' : '')}>{t.has('path.data.' + r.data_use) ? t('path.data.' + r.data_use) : `${r.data_use} data`}</span>}
    </span>
  )
}

export function NextUp({ n, onDone, busy }) {
  const t = useT()
  const r = n.resource
  const cv = canvasHref(n.skill_id)
  const lessonHref = `/l/lesson?ref=${r.resource_id}&skill=${n.skill_id}`
  return (
    <section className="card hot pp-next">
      <div className="kicker">{n.week ? t('path.nextUpWeek', { w: n.week }) : t('path.nextUp')}</div>
      <h2>{n.skill}</h2>
      <p className="reason">{t.p(n.reason)}</p>
      <div className="pp-res">
        <span className="cap">{t('path.studyThis')}</span>
        <span className="t">{r.title}</span>
        <span className="d">{r.provider}{r.note ? `. ${r.note}` : ''}</span>
        <Badges r={r} />
        {n.after && <span className="d"><b style={{ color: 'var(--tx)' }}>{t('path.afterThis')}</b> {t('path.youCan', { x: t.p(n.after) })}</span>}
      </div>
      <div className="pp-acts">
        {r.url
          ? <a className="btn wide" href={r.url} target="_blank" rel="noopener noreferrer"><Icon n="book" size={18} /> {t('path.openOn', { p: r.provider || t('path.theSite') })}</a>
          : <Link className="btn wide" href={lessonHref}><Icon n="book" size={18} /> {t('path.openPractice')}</Link>}
        <button className="btn ghost" disabled={busy || r.done} onClick={() => onDone(r)}><Icon n="tick" size={18} /> {r.done ? t('done') : t('path.finished')}</button>
        <Link className="btn ghost" href={`/l/challenge?skill=${n.skill_id}`}><Icon n="bolt" size={18} /> {t('path.prove3')}</Link>
        {cv && <Link className="btn ghost wide" href={cv}><Icon n="lab" size={18} /> {t('path.tryCanvas')}</Link>}
      </div>
      {n.more?.length > 0 && (
        <div className="pp-more">
          <div className="cap">{t('path.otherWays')}</div>
          {n.more.map(m => (
            <a key={m.resource_id} href={m.url} target="_blank" rel="noopener noreferrer">
              <span>{m.title} <span className="muted">({m.provider})</span></span><span>{fmtTime(m.minutes, t)}</span>
            </a>
          ))}
        </div>
      )}
    </section>
  )
}

export function WeekPlan({ weeks, onDone, busy }) {
  const t = useT()
  return (
    <ol className="pp-weeks">
      {weeks.map(w => {
        const doneN = w.items.filter(i => i.done).length
        return (
          <li key={w.week} className={'pp-week ' + w.state}>
            <span className="dot">{w.state === 'done' ? <Icon n="tick" size={14} /> : w.week}</span>
            <div className="wh">
              <b>{w.state === 'now' ? t('path.weekNow', { w: w.week }) : t('path.weekN', { w: w.week })}</b>
              <span className="note">{t('path.weekDone', { a: doneN, b: w.items.length, time: fmtTime(w.minutes, t) })}</span>
            </div>
            <ul className="ws">
              {(w.after?.length ? w.after : w.skills).map(x => (
                <li key={x.skill_id}><b>{x.level ? t('path.toLevel', { skill: x.skill, l: x.level }) : x.skill}</b>{x.can ? t('path.youCanC', { x: t.p(x.can) }) : ''}</li>
              ))}
            </ul>
            <div className="wbody">
              {w.items.map(i => (
                <div key={i.resource_id + i.level} className={'pp-item' + (i.done ? ' done' : '')}>
                  <button className={'pp-check' + (i.done ? ' on' : '')} disabled={busy || i.done} onClick={() => onDone(i)}
                    aria-label={i.done ? t('path.doneAria', { x: i.title }) : t('path.markAria', { x: i.title })}>{i.done && <Icon n="tick" size={16} />}</button>
                  <span className="body">
                    {i.url
                      ? <a className="t" href={i.url} target="_blank" rel="noopener noreferrer">{i.title}</a>
                      : <Link className="t" href={`/l/lesson?ref=${i.resource_id}&skill=${i.skill_id}`}>{i.title}</Link>}
                    {i.requested_by && <span className="tag ac" style={{ marginLeft: 6 }}>{t('askedBy', { org: i.requested_by })}</span>}
                    <span className="m">{[i.provider, i.kind && t.p(i.kind), fmtTime(i.minutes, t), i.language && t.p(i.language), t.has('path.data.' + i.data_use) ? t('path.data.' + i.data_use) : `${i.data_use} data`].filter(Boolean).join(', ')}</span>
                    {i.note && <span className="m">{i.note}</span>}
                  </span>
                </div>
              ))}
              {w.checkpoints.map(c => (
                <Link key={c.skill_id} className="pp-cp" href={`/l/challenge?skill=${c.skill_id}`}>
                  <Icon n="bolt" size={18} /><span>{t('path.cp', { skill: c.skill })}</span><Icon n="arrow" size={16} />
                </Link>
              ))}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export function RolePicker({ meta, value, onChange, busy }) {
  const t = useT()
  if (!meta) return null
  const fields = meta.fields?.length ? meta.fields : [{ id: 'all', name: t('path.allJobs'), role_ids: meta.roles.map(r => r.role_id) }]
  return (
    <label className="pp-role">
      <span className="cap">{t('path.target')}</span>
      <select value={value} disabled={busy} onChange={e => onChange(e.target.value)}>
        {fields.map(f => (
          <optgroup key={f.id} label={t.p(f.name)}>
            {f.role_ids.map(id => meta.roles.find(r => r.role_id === id)).filter(Boolean).map(r =>
              <option key={r.role_id} value={r.role_id}>{r.title}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  )
}
