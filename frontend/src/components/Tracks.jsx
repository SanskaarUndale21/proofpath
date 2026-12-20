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
// key: mode name, sub: one line on what it is (translation keys)
export const MODE = {
  read: { icon: 'file', key: 'm_read', sub: 'trk.m.read' },
  watch: { icon: 'video', key: 'm_watch', sub: 'trk.m.watch' },
  sandbox: { icon: 'sandbox', key: 'm_sandbox', sub: 'trk.m.sandbox' },
  check: { icon: 'target', key: 'm_check', sub: 'trk.m.check' },
  interview: { icon: 'mic', key: 'm_interview', sub: 'trk.m.interview' },
}
// backend names (fields.json, xp.py) shown through the phrase map; ranks and badges by key
export const trackName = (t, tr) => t.p(tr?.name || '')
export const trackTag = (t, tr) => t.has('trk.tag.' + tr?.id) ? t('trk.tag.' + tr.id) : (tr?.tagline || '')
const rankName = (t, r) => t.has('xp.rank.' + r) ? t('xp.rank.' + r) : r

// each track gets one of 8 theme colours (marker.css --tk-1..8), picked from its icon so it stays the same everywhere
export const tkOf = key => { let h = 0; for (const ch of String(key || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `var(--tk-${(h % 8) + 1})` }

export function TrackIcon({ icon, on, lg }) {
  return <span className={'ticon' + (on ? ' on' : '') + (lg ? ' lg' : '')} style={{ '--tk': tkOf(icon) }}><Icon n={icon} size={lg ? 28 : 22} /></span>
}

export function Bar({ pct, mk }) {
  return <div className={'pbar' + (mk ? ' mk' : '')} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: Math.max(0, Math.min(100, pct)) + '%' }} /></div>
}

// ---------- XP strip: rank, daily goal, streak ----------
export function XpStrip({ xp }) {
  const t = useT()
  if (!xp) return null
  return (
    <div className="xpstrip" aria-label={t('xp.aria')} title={t('xp.note')}>
      <div>
        <div className="k"><Icon n="gem" size={14} /> {t('xp_rank')} {t.num(xp.rank_n)}</div>
        <div className="v">{rankName(t, xp.rank)}<small>{t('xp.n', { n: xp.total })}</small></div>
        <Bar pct={xp.rank_pct} />
        <div className="mini" style={{ marginTop: 4 }}>{t('xp.toRank', { n: xp.to_next, r: xp.rank_n + 1 })}</div>
      </div>
      <div className={xp.goal_met ? 'done' : ''}>
        <div className="k"><Icon n="target" size={14} /> {t('xp_goal')}</div>
        <div className="v">{t.num(Math.min(xp.today, xp.goal))}<small>{t('xp.ofGoal', { n: xp.goal })}</small></div>
        <Bar pct={xp.goal_pct} mk={xp.goal_met} />
        <div className="mini" style={{ marginTop: 4 }}>{xp.goal_met ? t('xp.goalMet') : t('xp.toGo', { n: xp.goal - xp.today })}</div>
      </div>
      <div>
        <div className="k"><Icon n="flame" size={14} /> {t('xp_streak')}</div>
        <div className="v">{t.num(xp.streak)}<small>{t('xp.days', { n: xp.streak })}</small></div>
        <span className="wdots">{(xp.active_days || []).map((d, i) => <i key={i} className={d ? 'on' : ''} />)}</span>
      </div>
    </div>
  )
}

// Quiet progress ledger for the Home side panel: numbers in a list, badges folded away.
export function Ledger({ xp }) {
  const t = useT()
  if (!xp) return null
  const badges = xp.badges || []
  const earned = badges.filter(b => b.earned).length
  const nm = b => t.has('xp.b.' + b.id) ? t('xp.b.' + b.id) : b.name
  return (
    <section className="ledger" aria-label={t('xp.aria')}>
      <h3>{t('led.title')}</h3>
      <dl>
        <div><dt>{t('led.rank')}</dt><dd>{t('led.rankV', { name: rankName(t, xp.rank), n: xp.rank_n })}</dd></div>
        <div><dt>{t('led.total')}</dt><dd className="num">{t.num(xp.total)}</dd></div>
        <div><dt>{t('led.next')}</dt><dd>{t('led.nextV', { n: xp.to_next })}</dd></div>
        <div><dt>{t('led.today')}</dt><dd>{t('led.todayV', { a: Math.min(xp.today, xp.goal), b: xp.goal })}</dd></div>
        <div><dt>{t('led.days')}</dt><dd className="num">{t.num(xp.streak)}</dd></div>
        {badges.length > 0 && <div><dt>{t('led.badges')}</dt><dd>{t('led.badgesV', { a: earned, b: badges.length })}</dd></div>}
      </dl>
      {badges.length > 0 && (
        <details className="ledger-b">
          <summary>{t('led.list')}</summary>
          <ul>{badges.map(b => <li key={b.id} className={b.earned ? 'on' : ''}><i aria-hidden="true" />{nm(b)}</li>)}</ul>
        </details>
      )}
      <p className="mini">{t('led.note')}</p>
    </section>
  )
}

// label: a translation key. XP is effort only, so the burst says so in its title.
export function XpBurst({ n, label = 'xp.earned' }) {
  const t = useT()
  if (!n) return null
  return <div className="xpburst" role="status" title={t('xp.note')}><Icon n="sparkles" size={20} /> {t('xp.plus', { n })} <span style={{ font: '700 14px var(--sans)' }}>{t(label)}</span></div>
}

// ---------- track cards ----------
export function TrackCard({ tr }) {
  const t = useT()
  return (
    <Link href={`/l/track?id=${tr.id}`} className={'tcard lift' + (tr.active ? ' active' : '')} style={{ '--tk': tkOf(tr.icon) }}>
      <div className="top">
        <TrackIcon icon={tr.icon} />
        <div style={{ minWidth: 0 }}>
          <div className="nm">{trackName(t, tr)}</div>
          <div className="mini clamp2">{tr.role ? t.p(tr.role) : trackTag(t, tr)}</div>
        </div>
      </div>
      {tr.ready_pct != null && <>
        <Bar pct={tr.ready_pct} />
        <div className="foot"><span>{t('trk.skillsReady', { a: tr.met, b: tr.total })}</span><span className="xpchip ghost" title={t('xp.note')}>{t('xp.n', { n: tr.xp || 0 })}</span></div>
      </>}
      {tr.active && <span className="mini" style={{ fontWeight: 700, color: 'var(--tx)' }}>{t('trk_continue')} <Icon n="arrow" size={13} /></span>}
    </Link>
  )
}

const REC_ICON = { asked: 'brief', sim: 'sandbox', check: 'target', interview: 'mic', read: 'file', track: 'compass' }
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
// Card text is built here from the card kind, so it follows the chosen language (the API also sends English text).
function recText(t, r) {
  const k = r.kind === 'check' ? (r.variant === 'confirm' ? 'confirm' : 'testOut') : r.kind
  const p = { skill: t.p(r.skill || ''), org: r.org || '', sim: r.sim || '', role: t.p(r.role || ''), track: t.p(r.track || '') }
  if (!t.has('trk.rec.' + k + '.title')) return { title: r.title, sub: r.sub, cta: r.cta }
  return { title: t('trk.rec.' + k + '.title', p), sub: r.kind === 'track' ? trackTag(t, { id: r.track_id, tagline: r.sub }) : t('trk.rec.' + k + '.sub', p), cta: t('trk.rec.' + k + '.cta') }
}
export function RecCard({ r, track }) {
  const t = useT()
  const x = recText(t, r)
  const k = r.kind === 'check' ? (r.variant === 'confirm' ? 'confirm' : 'testOut') : r.kind
  return (
    <Link href={recHref(r, track)} className="rec lift">
      <span className="ty"><Icon n={r.icon || REC_ICON[r.kind]} size={13} /> {t('trk.rec.' + k + '.label')}</span>
      <b className="clamp2">{x.title}</b>
      <span className="sub clamp2">{x.sub}</span>
      <span className="go"><span>{x.cta} <Icon n="arrow" size={14} /></span>{r.minutes ? <span className="mini">{t('c.minutes', { n: r.minutes })}</span> : null}</span>
    </Link>
  )
}

export function ExploreTile({ tr }) {
  const t = useT()
  return (
    <Link href={`/l/track?id=${tr.id}`} className="tile2 lift">
      {tr.joined ? <span className="flag tag ok"><Icon n="tick" size={12} /> {t('trk.joined')}</span> : tr.new ? <span className="flag tag ac">{t('trk.new')}</span> : null}
      <TrackIcon icon={tr.icon} />
      <b>{trackName(t, tr)}</b>
      <span className="mini clamp2">{trackTag(t, tr)}</span>
      <span className="mini">{t('trk.counts', { s: tr.skill_count, r: t('trk.roles', { n: tr.roles.length }) })}</span>
    </Link>
  )
}

export function Badges({ list }) {
  const t = useT()
  if (!list?.length) return null
  const nm = b => t.has('xp.b.' + b.id) ? t('xp.b.' + b.id) : b.name
  const hint = b => t.has('xp.bh.' + b.id) ? t('xp.bh.' + b.id) : b.hint
  return (
    <div className="badges">
      {list.map(b => (
        <div key={b.id} className={'badge' + (b.earned ? ' on' : '')} title={hint(b)}>
          <span className="ticon"><Icon n={b.earned ? 'award' : 'lock'} size={18} /></span>
          <span><b>{nm(b)}</b><span className="mini">{hint(b)}</span></span>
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

const nodeTitle = (t, n) => n.kind === 'sandbox' && n.variant === 'sim' ? n.title : t('trk.node.' + (n.kind === 'sandbox' ? n.variant || 'sim' : n.kind))
const xpLabel = (t, x) => typeof x === 'number' ? t('xp.plus', { n: x }) : t('xp.upTo', { n: parseInt(String(x).replace(/\D+/g, ''), 10) || 0 })

export function Pathway({ path, track, onFocus }) {
  const t = useT()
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
              <span style={{ flex: 1 }}><b style={{ font: '600 16px var(--display)' }}>{t('m_interview')}</b>
                <span className="mini" style={{ display: 'block', color: 'inherit', opacity: .8 }}>{u.done ? t('trk.ivDone') : t('trk.ivFor', { n: u.minutes, role: t.p(path.role) })}</span></span>
              <Icon n={u.open || u.done ? 'arrow' : 'lock'} size={18} />
            </Link>
          )
        }
        unitNo++
        const firstOpen = u.current ? u.nodes.findIndex(n => !n.done && n.available !== false) : -1
        return (
          <section key={u.skill_id} className={'unit' + (u.status === 'met' ? ' met' : '') + (!u.open && u.status !== 'met' ? ' locked' : '') + (u.focus ? ' focus' : '')}>
            <div className="unithead">
              <div style={{ minWidth: 0 }}>
                <div className="n">{t('trk.unit', { n: unitNo })}{u.prereq_of?.length ? t('trk.foundation') : ''}</div>
                <h3>{t.p(u.skill)}</h3>
                {u.focus && <span className="focusbadge"><Icon n="target" size={12} /> {t('trk.focus.badge')}</span>}
              </div>
              <div className="lv"><b>{u.have}/{u.need}</b>{t(u.status === 'met' ? 'trk.st.proven' : u.status === 'unassessed' ? 'trk.st.unchecked' : u.provisional ? 'trk.st.provisional' : 'trk.st.level')}</div>
            </div>
            <div className="nodes">
              {u.nodes.map((n, ni) => {
                const x = ZIG[k++ % ZIG.length]
                const st = nodeState(u, n)
                const na = n.available === false
                return (
                  <button key={n.kind} className={'pnode ' + st + (n.kind === 'check' ? ' check' : '') + (na ? ' na' : '') + (ni === firstOpen ? ' current' : '') + (x < 0 ? ' left' : '')}
                    style={{ '--x': x + 'px' }} onClick={() => setPick({ u, n, st })}
                    aria-label={`${nodeTitle(t, n)}, ${t.p(u.skill)}${st ? ', ' + t('trk.ns.' + st) : ''}`}>
                    {ni === firstOpen && <span className="start">{t('trk.start')}</span>}
                    <Icon n={st === 'locked' ? 'lock' : st === 'done' || st === 'proven' ? (n.kind === 'check' ? 'trophy' : 'tick') : NODE_ICON[n.kind]} size={n.kind === 'check' ? 32 : 26} />
                    <span className="lbl">{nodeTitle(t, n)}<small>{t('c.minutes', { n: n.minutes })}, {xpLabel(t, n.xp)}</small></span>
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}
      <div className="pathend">
        <TrackIcon icon="shield" lg on={path.met === path.total && path.total > 0} />
        <p className="muted" style={{ marginTop: 8 }}>{path.met === path.total && path.total > 0 ? t('trk.allProven') : t('trk.proveAll', { n: path.total, role: t.p(path.role) })}</p>
        {path.met === path.total && path.total > 0 && <Link className="btn" href="/l/proof?issue=1"><Icon n="shield" size={18} /> {t('trk.getCred')}</Link>}
      </div>
      <NodeSheet pick={pick} track={track} path={path} onClose={() => setPick(null)} onFocus={onFocus && path.active ? (sid => { setPick(null); onFocus(sid) }) : null} />
    </div>
  )
}

function NodeSheet({ pick, track, path, onClose, onFocus }) {
  const t = useT()
  const u = pick?.u, n = pick?.n
  const kinds = ['read', 'watch', 'sandbox', 'check']
  const sandboxNode = u?.nodes.find(x => x.kind === 'sandbox')
  const canvas = sandboxNode && !sandboxNode.sims && u?.canvas?.[0]
  const href = k => modeHref(k, { skill: u.skill_id, track, canvas: k === 'sandbox' ? canvas : null })
  const avail = k => (u.nodes.find(x => x.kind === k)?.available !== false)
  return (
    <Sheet open={!!pick} onClose={onClose} title={u ? t.p(u.skill) : ''}>
      {u && <>
        <div className="kicker">{t(u.status === 'met' ? 'trk.sh.proven' : pick.st === 'locked' ? 'trk.sh.coming' : 'trk.sh.next')}</div>
        <h2 style={{ margin: '2px 0 4px' }}>{t.p(u.skill)}</h2>
        <p className="muted" style={{ margin: 0 }}>
          {pick.st === 'locked' ? t('trk.sh.locked')
            : u.status === 'met' ? t('trk.sh.met', { have: u.have, role: t.p(path.role), need: u.need })
              : u.status === 'unassessed' ? t('trk.sh.unchecked', { role: t.p(path.role), need: u.need }) : t('trk.sh.gap', { have: u.have, role: t.p(path.role), need: u.need })}
        </p>
        {onFocus && <button className="btn ghost sm focusbtn" onClick={() => onFocus(u.focus ? null : u.skill_id)}>
          <Icon n="target" size={16} /> {t(u.focus ? 'trk.focus.unset' : 'trk.focus.make')}
        </button>}
        <div className="modelist">
          {(pick.st === 'locked' ? ['check', ...kinds.filter(k => k !== 'check')] : [n.kind, ...kinds.filter(k => k !== n.kind)]).map((k, i) => {
            const node = u.nodes.find(x => x.kind === k)
            const off = !avail(k) || (pick.st === 'locked' && k !== 'check')
            return (
              <Link key={k} href={href(k)} className={'moderow' + (i === 0 ? ' primary' : '') + (off ? ' off' : '')} aria-disabled={off} tabIndex={off ? -1 : 0}>
                <span className={'ticon' + (node?.done ? ' on' : '')}><Icon n={node?.done ? 'tick' : MODE[k].icon} size={20} /></span>
                <span className="t"><b>{k === 'sandbox' && node?.title ? `${t('m_sandbox')}: ${nodeTitle(t, node)}` : t(MODE[k].key)}</b><span className="mini">{t(MODE[k].sub)}</span></span>
                <span className="mini" style={{ textAlign: 'right' }}>{t('c.minutes', { n: node?.minutes })}<br />{xpLabel(t, node?.xp)}</span>
              </Link>
            )
          })}
          <Link href={modeHref('interview', { role: path.role_id })} className="moderow">
            <span className="ticon"><Icon n="mic" size={20} /></span>
            <span className="t"><b>{t('m_interview')}</b><span className="mini">{t(MODE.interview.sub)}</span></span>
            <span className="mini">{t('c.minutes', { n: 10 })}</span>
          </Link>
        </div>
      </>}
    </Sheet>
  )
}

// ---------- focus skill: choose what to learn inside the active track (null = automatic, the next gap) ----------
export const levelTag = (t, s) => s.status === 'met' ? t('trk.st.proven') : s.status === 'unassessed' ? t('trk.st.unchecked') : s.provisional ? t('trk.st.provisional') : t('trk.focus.lv', { a: s.have, b: s.need })
export function FocusSheet({ open, onClose, skills = [], focus, track, role, onPick, busy }) {
  const t = useT()
  return (
    <Sheet open={open} onClose={onClose} title={t('trk.focus.title')}>
      <div className="kicker">{t('trk.focus.label')}</div>
      <h2 style={{ margin: '2px 0 4px' }}>{t('trk.focus.title')}</h2>
      <p className="muted" style={{ margin: 0 }}>{t('trk.focus.lede', { track: track || '' })}</p>
      <div className="modelist focuslist" role="radiogroup" aria-label={t('trk.focus.label')}>
        <button role="radio" aria-checked={!focus} disabled={busy} className={'moderow' + (!focus ? ' primary' : '')} onClick={() => onPick(null)}>
          <span className={'ticon' + (!focus ? ' on' : '')}><Icon n={!focus ? 'tick' : 'sparkles'} size={20} /></span>
          <span className="t"><b>{t('trk.focus.auto')}</b><span className="mini">{t('trk.focus.autoSub', { role: role || '' })}</span></span>
        </button>
        {skills.map(s => {
          const on = focus === s.skill_id
          return (
            <button key={s.skill_id} role="radio" aria-checked={on} disabled={busy} className={'moderow' + (on ? ' primary' : '')} onClick={() => onPick(s.skill_id)}>
              <span className={'ticon' + (on ? ' on' : '')}><Icon n={on ? 'tick' : s.status === 'met' ? 'trophy' : 'target'} size={20} /></span>
              <span className="t"><b>{t.p(s.skill)}</b><span className="mini">{s.foundation ? t('trk.foundation').replace(/^,\s*/, '') : ''}</span></span>
              <span className={'tag' + (s.status === 'met' ? ' ok' : s.status === 'unassessed' ? '' : ' ac')}>{levelTag(t, s)}</span>
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}
