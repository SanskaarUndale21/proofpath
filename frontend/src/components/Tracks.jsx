'use client'
// P3: Tracks UI. XP strip, track cards, recommendation cards, explore tiles, the Duolingo-style pathway
// and the node sheet that offers every way to learn a skill (Read, Watch, Sandbox, Checkpoint, AI interview).
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon, Sheet } from './ui'

// ---------- where each learning mode lives ----------
export function modeHref(kind, { skill, track, role, canvas } = {}) {
  const tq = track ? `&track=${track}` : ''
  switch (kind) {
    case 'read': return `/l/read?skill=${skill}${tq}`
    case 'watch': return `/l/watch?skill=${skill}${tq}`
    case 'sandbox': return canvas ? `/l/canvas?example=${canvas}&skill=${skill || ''}${tq}` : `/l/challenge?skill=${skill}&sim=1${tq}`
    case 'check': return `/l/challenge?skill=${skill}${tq}`
    case 'interview': return `/l/interview${role ? `?role=${role}` : ''}`
    case 'hub': return `/l/sandbox?track=${track}`
    default: return '/l'
  }
}
export const MODE = {
  read: { icon: 'file', key: 'm_read', sub: 'Short notes, worked examples, interview questions. Save as PDF.' },
  watch: { icon: 'video', key: 'm_watch', sub: 'A free video on the skill, in your language when there is one.' },
  sandbox: { icon: 'sandbox', key: 'm_sandbox', sub: 'Do the real job: reconcile, triage, audit. Counts as proof.' },
  check: { icon: 'target', key: 'm_check', sub: '3 quick tasks. Already know it? Test out here.' },
  interview: { icon: 'mic', key: 'm_interview', sub: 'An AI interviewer asks role questions and scores your thinking.' },
}

export function TrackIcon({ icon, on, lg }) {
  return <span className={'ticon' + (on ? ' on' : '') + (lg ? ' lg' : '')}><Icon n={icon} size={lg ? 28 : 22} /></span>
}

export function Bar({ pct, mk }) {
  return <div className={'pbar' + (mk ? ' mk' : '')} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: Math.max(0, Math.min(100, pct)) + '%' }} /></div>
}

// ---------- XP strip: rank, daily goal, streak ----------
export function XpStrip({ xp }) {
  const t = useT()
  if (!xp) return null
  return (
    <div className="xpstrip" aria-label="Your XP">
      <div>
        <div className="k"><Icon n="gem" size={14} /> {t('xp_rank')} {xp.rank_n}</div>
        <div className="v">{xp.rank}<small>{xp.total} XP</small></div>
        <Bar pct={xp.rank_pct} />
        <div className="mini" style={{ marginTop: 4 }}>{xp.to_next} XP to rank {xp.rank_n + 1}</div>
      </div>
      <div className={xp.goal_met ? 'done' : ''}>
        <div className="k"><Icon n="target" size={14} /> {t('xp_goal')}</div>
        <div className="v">{Math.min(xp.today, xp.goal)}<small>/ {xp.goal} XP</small></div>
        <Bar pct={xp.goal_pct} mk={xp.goal_met} />
        <div className="mini" style={{ marginTop: 4 }}>{xp.goal_met ? 'Goal met. Bonus earned.' : `${xp.goal - xp.today} XP to go today`}</div>
      </div>
      <div>
        <div className="k"><Icon n="flame" size={14} /> {t('xp_streak')}</div>
        <div className="v">{xp.streak}<small>{xp.streak === 1 ? 'day' : 'days'}</small></div>
        <span className="wdots">{(xp.active_days || []).map((d, i) => <i key={i} className={d ? 'on' : ''} />)}</span>
      </div>
    </div>
  )
}

export function XpBurst({ n, label = 'XP earned' }) {
  if (!n) return null
  return <div className="xpburst" role="status"><Icon n="sparkles" size={20} /> +{n} XP <span style={{ font: '700 14px var(--sans)' }}>{label}</span></div>
}

// ---------- track cards ----------
export function TrackCard({ tr }) {
  const t = useT()
  return (
    <Link href={`/l/track?id=${tr.id}`} className={'tcard lift' + (tr.active ? ' active' : '')}>
      <div className="top">
        <TrackIcon icon={tr.icon} />
        <div style={{ minWidth: 0 }}>
          <div className="nm">{tr.name}</div>
          <div className="mini clamp2">{tr.role || tr.tagline}</div>
        </div>
      </div>
      {tr.ready_pct != null && <>
        <Bar pct={tr.ready_pct} />
        <div className="foot"><span>{tr.met}/{tr.total} skills ready</span><span className="xpchip ghost">{tr.xp || 0} XP</span></div>
      </>}
      {tr.active && <span className="mini" style={{ fontWeight: 700, color: 'var(--tx)' }}>{t('trk_continue')} <Icon n="arrow" size={13} /></span>}
    </Link>
  )
}

const REC_ICON = { asked: 'brief', sim: 'sandbox', check: 'target', interview: 'mic', read: 'file', track: 'compass' }
const REC_LABEL = { asked: 'Recruiter ask', sim: 'Job simulation', check: 'Test out', interview: 'Interview', read: 'Quick read', track: 'New track' }
export function recHref(r, track) {
  switch (r.kind) {
    case 'asked': return modeHref('check', { skill: r.skill_id, track })
    case 'sim': return modeHref('sandbox', { skill: r.skill_id, track })
    case 'check': return modeHref('check', { skill: r.skill_id, track })
    case 'interview': return modeHref('interview', { role: r.role_id })
    case 'read': return modeHref('read', { skill: r.skill_id, track })
    case 'track': return `/l/track?id=${r.track_id}`
    default: return '/l'
  }
}
export function RecCard({ r, track }) {
  return (
    <Link href={recHref(r, track)} className="rec lift">
      <span className="ty"><Icon n={r.icon || REC_ICON[r.kind]} size={13} /> {REC_LABEL[r.kind]}</span>
      <b className="clamp2">{r.title}</b>
      <span className="sub clamp2">{r.sub}</span>
      <span className="go"><span>{r.cta} <Icon n="arrow" size={14} /></span>{r.minutes ? <span className="mini">{r.minutes} min</span> : null}</span>
    </Link>
  )
}

export function ExploreTile({ tr }) {
  return (
    <Link href={`/l/track?id=${tr.id}`} className="tile2 lift">
      {tr.joined ? <span className="flag tag ok"><Icon n="tick" size={12} /> joined</span> : tr.new ? <span className="flag tag ac">new</span> : null}
      <TrackIcon icon={tr.icon} />
      <b>{tr.name}</b>
      <span className="mini clamp2">{tr.tagline}</span>
      <span className="mini">{tr.skill_count} skills, {tr.roles.length} {tr.roles.length === 1 ? 'role' : 'roles'}</span>
    </Link>
  )
}

export function Badges({ list }) {
  if (!list?.length) return null
  return (
    <div className="badges">
      {list.map(b => (
        <div key={b.id} className={'badge' + (b.earned ? ' on' : '')} title={b.hint}>
          <span className="ticon"><Icon n={b.earned ? 'award' : 'lock'} size={18} /></span>
          <span><b>{b.name}</b><span className="mini">{b.hint}</span></span>
        </div>
      ))}
    </div>
  )
}

// ---------- pathway ----------
const ZIG = [0, 46, 70, 46, 0, -46, -70, -46]
const NODE_ICON = { read: 'file', watch: 'video', sandbox: 'sandbox', check: 'target' }

function nodeState(u, n) {
  if (n.kind === 'check') return u.status === 'met' ? 'proven' : n.done ? 'done' : ''
  if (n.done) return 'done'
  return u.open ? '' : 'locked'
}

export function Pathway({ path, track }) {
  const [pick, setPick] = useState(null)
  let k = 0, unitNo = 0
  return (
    <div className="pathway">
      {path.units.map((u, ui) => {
        if (u.kind === 'interview') {
          const cls = u.done ? ' done' : u.open ? '' : ' locked'
          return (
            <Link key={'iv' + ui} href={modeHref('interview', { role: u.role_id })} className={'ivnode lift' + cls}>
              <TrackIcon icon="mic" on={u.done} />
              <span style={{ flex: 1 }}><b style={{ font: '800 16px var(--display)' }}>AI interview</b>
                <span className="mini" style={{ display: 'block', color: 'inherit', opacity: .8 }}>{u.done ? 'Done. Practice again any time.' : `${u.minutes} min mock interview for ${path.role}`}</span></span>
              <Icon n={u.open || u.done ? 'arrow' : 'lock'} size={18} />
            </Link>
          )
        }
        unitNo++
        const firstOpen = u.current ? u.nodes.findIndex(n => !n.done && n.available !== false) : -1
        return (
          <section key={u.skill_id} className={'unit' + (u.status === 'met' ? ' met' : '') + (!u.open && u.status !== 'met' ? ' locked' : '')}>
            <div className="unithead">
              <div style={{ minWidth: 0 }}>
                <div className="n">Unit {unitNo}{u.prereq_of?.length ? ', foundation' : ''}</div>
                <h3>{u.skill}</h3>
              </div>
              <div className="lv"><b>{u.have}/{u.need}</b>{u.status === 'met' ? 'proven' : u.status === 'unassessed' ? 'not checked' : u.provisional ? 'provisional' : 'level'}</div>
            </div>
            <div className="nodes">
              {u.nodes.map((n, ni) => {
                const x = ZIG[k++ % ZIG.length]
                const st = nodeState(u, n)
                const na = n.available === false
                return (
                  <button key={n.kind} className={'pnode ' + st + (n.kind === 'check' ? ' check' : '') + (na ? ' na' : '') + (ni === firstOpen ? ' current' : '') + (x < 0 ? ' left' : '')}
                    style={{ '--x': x + 'px' }} onClick={() => setPick({ u, n, st })}
                    aria-label={`${n.title}, ${u.skill}${st ? ', ' + st : ''}`}>
                    {ni === firstOpen && <span className="start">START</span>}
                    <Icon n={st === 'locked' ? 'lock' : st === 'done' || st === 'proven' ? (n.kind === 'check' ? 'trophy' : 'tick') : NODE_ICON[n.kind]} size={n.kind === 'check' ? 32 : 26} />
                    <span className="lbl">{n.title}<small>{n.minutes} min, {typeof n.xp === 'number' ? `+${n.xp}` : n.xp} XP</small></span>
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}
      <div className="pathend">
        <TrackIcon icon="shield" lg on={path.met === path.total && path.total > 0} />
        <p className="muted" style={{ marginTop: 8 }}>{path.met === path.total && path.total > 0 ? 'Every skill proven. Get your signed credential.' : `Prove all ${path.total} skills to earn a signed credential for ${path.role}.`}</p>
        {path.met === path.total && path.total > 0 && <Link className="btn" href="/l/proof?issue=1"><Icon n="shield" size={18} /> Get credential</Link>}
      </div>
      <NodeSheet pick={pick} track={track} path={path} onClose={() => setPick(null)} />
    </div>
  )
}

function NodeSheet({ pick, track, path, onClose }) {
  const t = useT()
  const u = pick?.u, n = pick?.n
  const kinds = ['read', 'watch', 'sandbox', 'check']
  const sandboxNode = u?.nodes.find(x => x.kind === 'sandbox')
  const canvas = sandboxNode && !sandboxNode.sims && u?.canvas?.[0]
  const href = k => modeHref(k, { skill: u.skill_id, track, canvas: k === 'sandbox' ? canvas : null })
  const avail = k => (u.nodes.find(x => x.kind === k)?.available !== false)
  return (
    <Sheet open={!!pick} onClose={onClose} title={u ? u.skill : ''}>
      {u && <>
        <div className="kicker">{u.status === 'met' ? 'Proven' : pick.st === 'locked' ? 'Coming up' : 'Up next'}</div>
        <h2 style={{ margin: '2px 0 4px' }}>{u.skill}</h2>
        <p className="muted" style={{ margin: 0 }}>
          {pick.st === 'locked' ? 'Finish the unit above first, or test out now if you already know this.'
            : u.status === 'met' ? `You are at level ${u.have}. ${path.role} needs ${u.need}. Practice any time.`
              : u.status === 'unassessed' ? `Not checked yet. ${path.role} needs level ${u.need}.` : `You are at level ${u.have}, ${path.role} needs ${u.need}.`}
        </p>
        <div className="modelist">
          {(pick.st === 'locked' ? ['check', ...kinds.filter(k => k !== 'check')] : [n.kind, ...kinds.filter(k => k !== n.kind)]).map((k, i) => {
            const node = u.nodes.find(x => x.kind === k)
            const off = !avail(k) || (pick.st === 'locked' && k !== 'check')
            return (
              <Link key={k} href={href(k)} className={'moderow' + (i === 0 ? ' primary' : '') + (off ? ' off' : '')} aria-disabled={off} tabIndex={off ? -1 : 0}>
                <span className={'ticon' + (node?.done ? ' on' : '')}><Icon n={node?.done ? 'tick' : MODE[k].icon} size={20} /></span>
                <span className="t"><b>{k === 'sandbox' && node?.title ? `${t('m_sandbox')}: ${node.title}` : t(MODE[k].key)}</b><span className="mini">{MODE[k].sub}</span></span>
                <span className="mini" style={{ textAlign: 'right' }}>{node?.minutes} min<br />{typeof node?.xp === 'number' ? `+${node.xp}` : node?.xp} XP</span>
              </Link>
            )
          })}
          <Link href={modeHref('interview', { role: path.role_id })} className="moderow">
            <span className="ticon"><Icon n="mic" size={20} /></span>
            <span className="t"><b>{t('m_interview')}</b><span className="mini">{MODE.interview.sub}</span></span>
            <span className="mini">10 min</span>
          </Link>
        </div>
      </>}
    </Sheet>
  )
}
