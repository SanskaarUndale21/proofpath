'use client'
// Path tab building blocks: headline, gap list, the one "Next up" card, the week by week timeline, role picker.
import Link from 'next/link'
import { Icon } from '@/components/ui'
import { canvasHref, fmtTime, KIND_ICON, STATUS } from './road'
import './path.css'

export function LevelBar({ have = 0, need = 0, ready }) {
  return (
    <span className={'pp-lvl' + (ready ? ' ready' : '')} aria-label={`level ${have} of 4, job needs ${need}`}>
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
  const req = skills.filter(x => x.required)
  const hrs = s.hours
  return (
    <div className="card pp-sum">
      <div className="big2">{s.ready} of {s.total}<small>skills ready for this job</small></div>
      <div className="pp-segs" aria-hidden="true">{req.map(x => <i key={x.skill_id} className={x.status} title={x.skill} />)}</div>
      <p>
        {s.to_go === 0 ? <b>You meet every skill this job asks for.</b>
          : <><b>{s.to_go} to go</b>, about <b>{s.weeks} {s.weeks === 1 ? 'week' : 'weeks'}</b> at your {hrs} hours a week.</>}
        {s.untested > 0 && <span className="muted"> {s.untested} not tested yet.</span>}
      </p>
    </div>
  )
}

export function GapList({ skills, onOpen }) {
  return (
    <>
      <div className="card pp-gap">
        {skills.map(x => {
          const st = STATUS[x.status]
          const lvlText = x.status === 'untested' ? `Needs level ${x.need}. No proof yet.`
            : x.status === 'ready' ? `Level ${x.have}, job needs ${x.need}`
              : `Level ${x.have} now, job needs ${x.need}`
          return (
            <button key={x.skill_id} className={'pp-row ' + x.status} onClick={() => onOpen(x.skill_id)}>
              <span className="nm">{x.skill}</span>
              <span className={'tag st ' + (st.cls || 'dash')}>{st.label}</span>
              <span className="lv"><LevelBar have={x.have} need={x.need} ready={x.status === 'ready'} /><span>{lvlText}</span>
                {x.week && x.status !== 'ready' && <span className="tag">Plan: week {x.week}</span>}</span>
              <span className="why">
                {x.why ? <><b>Why:</b> {x.why}</> : x.status === 'untested' ? 'Take a short check to find out where you stand.' : null}
                {!x.required && x.prereq_of.length > 0 && <> Needed first for {x.prereq_of.join(', ')}.</>}
                {x.asked_by && <> <span className="tag ac">Asked by {x.asked_by}</span></>}
              </span>
            </button>
          )
        })}
      </div>
      <div className="pp-legend">
        <span><i className="on" /> proven level</span>
        <span><i /> needed by the job</span>
        <span><i className="mk" /> ready</span>
      </div>
    </>
  )
}

function Badges({ r }) {
  return (
    <span className="pp-badges">
      {r.kind && <span className="tag"><Icon n={KIND_ICON[r.kind] || 'book'} size={12} />{r.kind}</span>}
      <span className="tag">{fmtTime(r.minutes)}</span>
      {r.language && <span className="tag">{r.language}</span>}
      {r.data_use && <span className={'tag' + (r.data_use === 'high' ? ' warn' : '')}>{r.data_use} data</span>}
    </span>
  )
}

export function NextUp({ n, onDone, busy }) {
  const r = n.resource
  const cv = canvasHref(n.skill_id)
  const lessonHref = `/l/lesson?ref=${r.resource_id}&skill=${n.skill_id}`
  return (
    <section className="card hot pp-next">
      <div className="kicker">Next up{n.week ? `, week ${n.week}` : ''}</div>
      <h2>{n.skill}</h2>
      <p className="reason">{n.reason}</p>
      <div className="pp-res">
        <span className="cap">Study this</span>
        <span className="t">{r.title}</span>
        <span className="d">{r.provider}{r.note ? `. ${r.note}` : ''}</span>
        <Badges r={r} />
        {n.after && <span className="d"><b style={{ color: 'var(--tx)' }}>After this:</b> you can {n.after}.</span>}
      </div>
      <div className="pp-acts">
        {r.url
          ? <a className="btn wide" href={r.url} target="_blank" rel="noopener noreferrer"><Icon n="book" size={18} /> Open lesson on {r.provider || 'the site'}</a>
          : <Link className="btn wide" href={lessonHref}><Icon n="book" size={18} /> Open practice task</Link>}
        <button className="btn ghost" disabled={busy || r.done} onClick={() => onDone(r)}><Icon n="tick" size={18} /> {r.done ? 'Done' : 'I finished it'}</button>
        <Link className="btn ghost" href={`/l/challenge?skill=${n.skill_id}`}><Icon n="bolt" size={18} /> Prove it (3 min)</Link>
        {cv && <Link className="btn ghost wide" href={cv}><Icon n="lab" size={18} /> Try it on the canvas</Link>}
      </div>
      {n.more?.length > 0 && (
        <div className="pp-more">
          <div className="cap">Other free ways to learn it</div>
          {n.more.map(m => (
            <a key={m.resource_id} href={m.url} target="_blank" rel="noopener noreferrer">
              <span>{m.title} <span className="muted">({m.provider})</span></span><span>{fmtTime(m.minutes)}</span>
            </a>
          ))}
        </div>
      )}
    </section>
  )
}

export function WeekPlan({ weeks, onDone, busy }) {
  return (
    <ol className="pp-weeks">
      {weeks.map(w => {
        const doneN = w.items.filter(i => i.done).length
        return (
          <li key={w.week} className={'pp-week ' + w.state}>
            <span className="dot">{w.state === 'done' ? <Icon n="tick" size={14} /> : w.week}</span>
            <div className="wh">
              <b>Week {w.week}{w.state === 'now' ? ', this week' : ''}</b>
              <span className="note">{doneN} of {w.items.length} done, {fmtTime(w.minutes)}</span>
            </div>
            <ul className="ws">
              {(w.after?.length ? w.after : w.skills).map(x => (
                <li key={x.skill_id}><b>{x.skill}{x.level ? ` to level ${x.level}` : ''}</b>{x.can ? `: you can ${x.can}` : ''}</li>
              ))}
            </ul>
            <div className="wbody">
              {w.items.map(i => (
                <div key={i.resource_id + i.level} className={'pp-item' + (i.done ? ' done' : '')}>
                  <button className={'pp-check' + (i.done ? ' on' : '')} disabled={busy || i.done} onClick={() => onDone(i)}
                    aria-label={i.done ? `${i.title} done` : `Mark ${i.title} done`}>{i.done && <Icon n="tick" size={16} />}</button>
                  <span className="body">
                    {i.url
                      ? <a className="t" href={i.url} target="_blank" rel="noopener noreferrer">{i.title}</a>
                      : <Link className="t" href={`/l/lesson?ref=${i.resource_id}&skill=${i.skill_id}`}>{i.title}</Link>}
                    {i.requested_by && <span className="tag ac" style={{ marginLeft: 6 }}>Asked by {i.requested_by}</span>}
                    <span className="m">{[i.provider, i.kind, fmtTime(i.minutes), i.language, `${i.data_use} data`].filter(Boolean).join(', ')}</span>
                    {i.note && <span className="m">{i.note}</span>}
                  </span>
                </div>
              ))}
              {w.checkpoints.map(c => (
                <Link key={c.skill_id} className="pp-cp" href={`/l/challenge?skill=${c.skill_id}`}>
                  <Icon n="bolt" size={18} /><span>Checkpoint: re-prove {c.skill}</span><Icon n="arrow" size={16} />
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
  if (!meta) return null
  const fields = meta.fields?.length ? meta.fields : [{ id: 'all', name: 'All jobs', role_ids: meta.roles.map(r => r.role_id) }]
  return (
    <label className="pp-role">
      <span className="cap">Target job</span>
      <select value={value} disabled={busy} onChange={e => onChange(e.target.value)}>
        {fields.map(f => (
          <optgroup key={f.id} label={f.name}>
            {f.role_ids.map(id => meta.roles.find(r => r.role_id === id)).filter(Boolean).map(r =>
              <option key={r.role_id} value={r.role_id}>{r.title}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  )
}
