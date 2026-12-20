'use client'
// Recruiter Home building blocks (package D). Every sentence is built here from kind + numbers so it reads right in
// en, hi and kn (rt.today.*, rt.alert.*, rt.match.*). Data: GET /api/hire/home (lib/api_team.js).
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Empty, Icon } from '@/components/ui'
import { AliasName, StageBadge } from '@/components/recruit/kit'
import './home.css'

const TODAY_ICON = {
  interviews_today: 'cam', confirm_hire: 'check', scorecards_due: 'list', mentions: 'people', iv_done: 'mic',
  to_schedule: 'play', new_applicants: 'brief', offers_waiting: 'send', waiting: 'again',
}
const TODAY_GO = { interviews_today: 'open', confirm_hire: 'confirm', scorecards_due: 'rate', mentions: 'read', iv_done: 'review',
  to_schedule: 'schedule', new_applicants: 'review', offers_waiting: 'see', waiting: 'see' }
// pipeline columns on Home (the archive stages are shown as one total)
export const HOME_STAGES = ['applied', 'review', 'interview', 'shortlisted', 'panel', 'offer', 'hired']

export function TodayList({ items, total }) {
  const t = useT()
  if (!items?.length) return (
    <div className="pt-clear"><Icon n="check" size={22} /><div><b>{t('rt.today.clearT')}</b><p className="muted">{t('rt.today.clearB')}</p></div></div>
  )
  return (
    <ol className="pt-today">
      {items.map((x, i) => {
        const p = x.params || {}
        const time = p.time ? t.dateTime(p.time, { day: undefined, month: undefined }) : ''
        const one = p.jobs?.length === 1
        return (
          <li key={x.kind + i} className={'pt-trow k-' + x.kind}>
            <Link href={x.link || '/r'} className="pt-tmain">
              <span className="pt-tic"><Icon n={TODAY_ICON[x.kind] || 'arrow'} size={18} /></span>
              <span className="pt-ttext">
                <b>{t('rt.today.' + x.kind, { n: x.n, time, days: p.days })}</b>
                {one && <small>{p.job}</small>}
              </span>
              <span className="pt-tgo">{t('rt.go.' + (TODAY_GO[x.kind] || 'open'))}<Icon n="arrow" size={15} /></span>
            </Link>
            {!one && p.jobs?.length > 1 && (
              <div className="pt-tjobs">{p.jobs.slice(0, 4).map(j => (
                <Link key={j.id} href={jobLink(x, j.id)}><b>{t.num(j.n)}</b> {j.title}</Link>))}
                {p.jobs.length > 4 && <span className="muted">{t('rt.today.moreJobs', { n: p.jobs.length - 4 })}</span>}
              </div>
            )}
          </li>
        )
      })}
      {total > items.length && <li className="pt-more muted">{t('rt.today.more', { n: total - items.length })}</li>}
    </ol>
  )
}

function jobLink(x, jid) {
  const st = { new_applicants: 'stage=applied', iv_done: 'stage=interview', to_schedule: 'stage=shortlisted', offers_waiting: 'stage=offer', waiting: 'sort=waiting' }[x.kind]
  return `/r/job?id=${jid}` + (st ? '&' + st : '')
}

export function MatchCards({ items, hits }) {
  const t = useT()
  if (!items?.length && !hits?.length) return <Empty title={t('rt.match.noneT')} body={t('rt.match.noneB')} />
  return (
    <div className="pt-matches">
      {items.map(m => (
        <Link key={m.id} href={`/r/applicant?id=${m.id}`} className="pt-match">
          <div className="pt-mtop">
            <AliasName app={m} />
            <StageBadge stage={m.stage} />
          </div>
          <div className="pt-mjob muted">{m.job_title}</div>
          <div className="pt-mnums">
            <span><b>{m.proof ?? '-'}</b><small>{t('rt.match.proof')}</small></span>
            <span><b>{m.trust?.score ?? '-'}</b><small>{t('rt.match.trust', { a: m.trust?.coverage ?? 0, b: m.trust?.of ?? 5 })}</small></span>
            <span><b>{t.num(m.skills_met)}/{t.num(m.skills_total)}</b><small>{t('rt.match.skills')}</small></span>
          </div>
          <div className="pt-meter" aria-hidden="true"><i style={{ width: Math.max(2, Math.min(100, m.proof || 0)) + '%' }} /></div>
          {m.top_skills?.length > 0 && <div className="pt-mskills">{m.top_skills.map(s => (
            <span key={s.skill_id}>{s.name} <b>{t('rt.match.lv', { a: s.level ?? 0, b: s.need ?? 0 })}</b></span>))}</div>}
          <div className="pt-mwhy">
            {m.rank_in_job && <span>{t('rt.match.rank', { a: m.rank_in_job, b: m.new_in_job })}</span>}
            {m.reasons.map(r => <span key={r} className={r === 'keyword_miss' ? 'hl' : ''}>{t('rt.match.r.' + r)}</span>)}
          </div>
        </Link>
      ))}
      {hits?.map(h => (
        <Link key={h.alias + h.search_id} href={h.link} className="pt-match hit">
          <div className="pt-mtop"><span className="rk-alias">{t('r.blind.alias', { a: h.alias })}</span><span className="pt-src">{t('rt.match.hit')}</span></div>
          <div className="pt-mjob muted">{t('rt.match.fromSearch', { s: h.search })}</div>
          {h.why && <p className="pt-hwhy">{t.p(h.why)}</p>}
        </Link>
      ))}
    </div>
  )
}

export function PipelineTable({ jobs }) {
  const t = useT()
  if (!jobs?.length) return <Empty title={t('rt.pipe.noneT')} body={t('rt.pipe.noneB')} action={<Link className="btn" href="/r/jobs/new">{t('rt.postJob')}</Link>} />
  return (
    <div className="pt-pipe" role="table" aria-label={t('rt.pipe.title')}>
      <div className="pt-prow pt-phead" role="row">
        <span role="columnheader">{t('rt.pipe.job')}</span>
        {HOME_STAGES.map(s => <span key={s} role="columnheader">{t('r.stage.' + s)}</span>)}
        <span role="columnheader">{t('rt.pipe.closed')}</span>
      </div>
      {jobs.map(j => (
        <div key={j.id} className="pt-prow" role="row">
          <span className="pt-pjob" role="cell">
            <Link href={j.link}>{j.title}</Link>
            <small className="muted">
              {t('rt.pipe.active', { n: j.active })}
              {j.waiting > 0 && <> · <span className="pt-warn">{t('rt.pipe.waiting', { n: j.waiting })}</span></>}
              {j.days_left != null && j.days_left >= 0 && j.days_left <= 7 && <> · <span className="pt-warn">{t('rt.pipe.closes', { n: j.days_left })}</span></>}
            </small>
          </span>
          {HOME_STAGES.map(s => {
            const n = j.counts[s] || 0
            return <span key={s} role="cell" className={'pt-pn' + (n ? '' : ' zero') + (s === 'applied' && n ? ' hot' : '')}>
              <i className="rk-lbl">{t('r.stage.' + s)}</i>
              {n ? <Link href={`/r/job?id=${j.id}&stage=${s}`} aria-label={t('rt.pipe.cellAria', { n, s: t('r.stage.' + s), j: j.title })}>{t.num(n)}</Link> : <span>0</span>}
            </span>
          })}
          <span role="cell" className={'pt-pn dim' + ((j.counts.not_now || 0) + (j.counts.withdrawn || 0) ? '' : ' zero')}>
            <i className="rk-lbl">{t('rt.pipe.closed')}</i>
            {(j.counts.not_now || 0) + (j.counts.withdrawn || 0) ? <Link href={`/r/job?id=${j.id}&stage=not_now`}>{t.num((j.counts.not_now || 0) + (j.counts.withdrawn || 0))}</Link> : <span>0</span>}
          </span>
        </div>
      ))}
    </div>
  )
}

const ALERT_ICON = { flags: 'shield', deadline: 'flame', retention: 'lock', drafts: 'brief', mixed: 'scale', fairness: 'scale' }
export function AlertList({ items }) {
  const t = useT()
  if (!items?.length) return <p className="muted pt-none">{t('rt.alert.none')}</p>
  return (
    <ul className="pt-alerts">
      {items.map((a, i) => (
        <li key={a.kind + i} className={'lv-' + (a.level || 'info')}>
          <Link href={a.link || '/r'}>
            <Icon n={ALERT_ICON[a.kind] || 'alert'} size={18} />
            <span>
              <b>{t('rt.alert.' + a.kind + '.t', { n: a.n, ...(a.params || {}) })}</b>
              <small>{t('rt.alert.' + a.kind + '.b', { n: a.n, ...(a.params || {}) })}</small>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function Starter({ steps }) {
  const t = useT()
  return (
    <ol className="pt-steps">
      {(steps || []).map((s, i) => (
        <li key={s.key} className={s.done ? 'done' : ''}>
          <span className="pt-snum">{s.done ? <Icon n="tick" size={16} /> : i + 1}</span>
          <span><b>{t('rt.start.' + s.key + 'T')}</b><small className="muted">{t('rt.start.' + s.key + 'B')}</small></span>
          {!s.done && <Link className="btn sm" href={s.link}>{t('rt.start.' + s.key + 'Go')}</Link>}
        </li>
      ))}
    </ol>
  )
}

export function CampusPanel({ c }) {
  const t = useT()
  if (!c) return null
  return (
    <section className="pt-campus">
      <div className="rk-stats">
        <Tile href="/r/campus" label={t('rt.campus.students')} value={c.students} sub={c.not_shared > 0 ? t('rt.campus.notShared', { n: c.not_shared }) : t('rt.campus.allShared')} tone="ac" />
        <Tile href="/r/campus" label={t('rt.campus.ready')} value={c.ready} sub={c.near ? t('rt.campus.near', { n: c.near }) : null} />
        <Tile href="/r/campus" label={t('rt.campus.stuck')} value={c.stuck} sub={t('rt.campus.stuckSub', { n: c.stuck_days })} tone={c.stuck ? 'bad' : undefined} />
        <Tile href="/r/campus/drives" label={t('rt.campus.offers')} value={c.offers_30d} sub={t('rt.campus.hired', { n: c.hired_30d })} tone="ok" />
      </div>
      <div className="pt-cgrid">
        <div className="card pt-box">
          <div className="pt-boxh"><h3>{t('rt.campus.drivesT')}</h3><Link href="/r/campus/drives">{t('rt.seeAll')}</Link></div>
          {c.drives?.length ? <ul className="pt-list">{c.drives.map(d => (
            <li key={d.id}><Link href={d.link}><b>{d.title}</b>
              <small className="muted">{d.next ? t('rt.campus.next', { d: t.date(d.next) }) : t('rt.campus.noDate')} · {t('rt.campus.nominated', { n: d.nominated })}</small></Link>
              {d.this_week && <span className="pt-wk">{t('rt.campus.thisWeek')}</span>}</li>))}</ul>
            : <p className="muted">{t('rt.campus.noDrives')}</p>}
        </div>
        <div className="card pt-box">
          <div className="pt-boxh"><h3>{t('rt.campus.stuckT')}</h3><Link href="/r/campus">{t('rt.seeAll')}</Link></div>
          {c.stuck_list?.length ? <ul className="pt-list">{c.stuck_list.map(s => (
            <li key={s.learner_id}><span><b>{s.name}</b><small className="muted">{s.days == null ? t('rt.campus.never') : t('rt.campus.idle', { n: s.days })}</small></span></li>))}</ul>
            : <p className="muted">{t('rt.campus.noneStuck')}</p>}
          <p className="note">{t('rt.campus.stuckNote')}</p>
        </div>
        <div className="card pt-box">
          <div className="pt-boxh"><h3>{t('rt.campus.jobsT')}</h3><Link href="/r/campus">{t('rt.seeAll')}</Link></div>
          {c.jobs_ready?.length ? <ul className="pt-list">{c.jobs_ready.map(j => (
            <li key={j.id}><span><b>{j.title}</b><small className="muted">{j.org}</small></span>
              <span className="pt-rn"><b>{t.num(j.ready)}</b> {t('rt.campus.readyShort')}{j.near > 0 && <small> +{t.num(j.near)} {t('rt.campus.nearShort')}</small>}</span></li>))}</ul>
            : <p className="muted">{t('rt.campus.noReady')}</p>}
        </div>
      </div>
    </section>
  )
}

function Tile({ label, value, sub, tone, href }) {
  const t = useT()
  const body = <><span className="rk-stat-l">{label}</span><b>{t.num(value ?? 0)}</b>{sub && <small>{sub}</small>}</>
  return href ? <Link href={href} className={'rk-stat' + (tone ? ' ' + tone : '')}>{body}</Link> : <div className={'rk-stat' + (tone ? ' ' + tone : '')}>{body}</div>
}
export { Tile }
