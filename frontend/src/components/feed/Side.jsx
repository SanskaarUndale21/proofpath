'use client'
// Side panels of the feed: profile card (left), needs your attention strip, jobs for you, leaderboard this week,
// people and companies to follow, and the feed settings sheet (name or handle, proof posts opt-in).
import { useState } from 'react'
import Link from 'next/link'
import { BadgeCheck, Bookmark, BriefcaseBusiness, CalendarClock, ChevronRight, CodeXml, Copy, FileCheck2, Inbox, MessageSquareText, Mic, RotateCcw, SlidersHorizontal, Star, Trophy, Zap } from 'lucide-react'

const ATTN_ICON = { start_interview: Mic, start_technical: CodeXml, pick_slot: CalendarClock, answer_offer: Star, open_path: MessageSquareText, prove: Zap, reapply: RotateCcw }
import { useT } from '@/lib/i18n'
import { Sheet, useUI } from '@/components/ui'
import NextAction from '@/components/learner/apps/NextAction'
import { social } from '@/lib/api_social'
import { Face, FollowBtn } from './PostCard'

export function ProfileCard({ me, onSettings, onSaved, onMine }) {
  const t = useT()
  const { toast } = useUI()
  if (!me) return <div className="sf-card sf-pcard"><div className="skel" style={{ height: 160, borderRadius: 8 }} /></div>
  const rec = me.role === 'recruiter'
  const copy = async () => { try { await navigator.clipboard.writeText(me.verify_code); toast(t('sf.copiedCode')) } catch { toast(me.verify_code) } }
  return (
    <section className="sf-card sf-pcard" aria-label={t('sf.me.label')}>
      <div className="sf-pcard-band" />
      <div className="sf-pcard-top">
        <Face who={rec && me.org ? me.org : me.author} size={64} />
        <button className="sf-pcard-name" onClick={onMine}>{rec && me.org ? me.org.label : me.author.label}
          {rec && me.org?.verified && <BadgeCheck size={16} className="sf-vb" aria-label={t('sf.verifiedOrg')} />}</button>
        <span className="sf-pcard-sub">{rec ? (me.org?.kind === 'institution' ? t('sf.kind.institutionOrg') : t('sf.kind.companyOrg')) + ' · ' + me.author.label
          : (me.target_role ? t('sf.me.target', { role: t.p(me.target_role) }) : t.p(me.author.headline))}</span>
      </div>
      {!rec ? <dl className="sf-stats">
        <div><dt>{t('sf.me.score')}</dt><dd>{t.num(me.proof_score ?? 0)}</dd></div>
        <div><dt>{t('sf.me.skills')}</dt><dd>{t.num(me.skills_proven ?? 0)}</dd></div>
        <div><dt>{t('sf.me.followers')}</dt><dd>{t.num(me.followers)}</dd></div>
      </dl> : <dl className="sf-stats">
        <div><dt>{t('sf.me.openJobs')}</dt><dd>{t.num(me.open_jobs ?? 0)}</dd></div>
        <div><dt>{t('sf.me.orgFollowers')}</dt><dd>{t.num(me.org_followers ?? 0)}</dd></div>
        <div><dt>{t('sf.me.posts')}</dt><dd>{t.num(me.posts)}</dd></div>
      </dl>}
      {!rec && me.verify_code && <div className="sf-code">
        <span><span className="muted">{t('sf.me.code')}</span><b>{me.verify_code.replace(/(\d{3})(?=\d)/g, '$1 ')}</b></span>
        <button className="sf-icon" onClick={copy} aria-label={t('sf.me.copyCode')}><Copy size={16} /></button>
        <Link className="sf-icon" href={`/verify?code=${me.verify_code}`} aria-label={t('sf.me.openVerify')}><ChevronRight size={18} /></Link>
      </div>}
      <nav className="sf-plinks">
        {rec ? <>
          <Link href="/r/jobs"><BriefcaseBusiness size={17} aria-hidden="true" /> {t('sf.me.jobs')}</Link>
          <Link href="/r/jobs/new"><Star size={17} aria-hidden="true" /> {t('sf.me.postJob')}</Link>
        </> : <>
          <Link href="/l/proof"><FileCheck2 size={17} aria-hidden="true" /> {t('sf.me.profile')}</Link>
          <Link href="/l/applications"><BriefcaseBusiness size={17} aria-hidden="true" /> {t('sf.me.apps')}</Link>
          <Link href="/l/inbox"><Inbox size={17} aria-hidden="true" /> {t('sf.me.inbox')}</Link>
        </>}
        <button onClick={onSaved}><Bookmark size={17} aria-hidden="true" /> {t('sf.me.saved')}{me.saved > 0 && <span className="sf-n">{me.saved}</span>}</button>
        <button onClick={onSettings}><SlidersHorizontal size={17} aria-hidden="true" /> {t('sf.me.settings')}</button>
      </nav>
    </section>
  )
}

export function Attention({ items }) {
  const t = useT()
  if (!items?.length) return null
  return (
    <section className="sf-attn" aria-label={t('sf.attn.title')}>
      <div className="sf-attn-h"><b>{t('sf.attn.title')}</b><Link href="/l/applications" className="sf-linkish">{t('sf.attn.all')}</Link></div>
      <div className="sf-attn-list">{items.map(i => { const I = ATTN_ICON[i.next_action.type] || Star; return (
        <div key={i.id} className="sf-attn-i">
          <span className="sf-attn-ic"><I size={16} aria-hidden="true" /></span>
          <div style={{ minWidth: 0, flex: 1 }}><b>{t('ma.next.' + i.next_action.type, { skill: i.next_action.skill || '' })}</b>
            <div className="muted sf-ellip"><Link href={`/l/applications?id=${i.id}`}>{i.title}</Link>, {i.org}</div></div>
          <NextAction action={i.next_action} appId={i.id} compact />
        </div>) })}</div>
    </section>
  )
}

export function JobsForYou({ jobs, inline }) {
  const t = useT()
  if (!jobs) return null
  return (
    <section className={'sf-card sf-widget' + (inline ? ' sf-inline' : '')} aria-label={t('sf.jobs.title')}>
      <h2 className="sf-wh">{t('sf.jobs.title')}</h2>
      {jobs.length === 0 && <p className="muted">{t('sf.jobs.none')}</p>}
      {jobs.map(j => (
        <Link key={j.id} href={`/l/jobs?job=${j.id}`} className="sf-jrow">
          <span className="sf-jlogo" aria-hidden="true">{(j.org || '?').slice(0, 1)}</span>
          <span style={{ minWidth: 0, flex: 1 }}>
            <b className="sf-ellip">{j.title}</b>
            <span className="muted sf-ellip">{j.org}{j.location ? ' · ' + j.location : ''}</span>
            <span className={'sf-bar sm' + (j.ready ? ' ok' : '')}><span style={{ width: Math.max(4, j.pct) + '%' }} /></span>
            <span className={'sf-jready' + (j.ready ? ' ok' : '')}>{j.ready ? t('sf.job.ready') : t('sf.job.meet', { n: j.pct })}</span>
          </span>
        </Link>))}
      <Link href="/l/jobs" className="sf-wmore">{t('sf.jobs.all')} <ChevronRight size={15} aria-hidden="true" /></Link>
    </section>
  )
}

export function Board({ lb }) {
  const t = useT()
  if (!lb) return null
  const youIn = lb.rows.some(r => r.you)
  return (
    <section className="sf-card sf-widget" aria-label={t('sf.lb.title')}>
      <h2 className="sf-wh"><Trophy size={16} aria-hidden="true" /> {t(lb.source === 'week' ? 'sf.lb.title' : 'sf.lb.titleAll')}</h2>
      {lb.too_small || lb.rows.length === 0 ? <p className="muted">{t('sf.lb.small')}</p> : <ol className="sf-lb">
        {lb.rows.map(r => <li key={r.rank + r.label} className={r.you ? 'you' : ''}><span className="sf-lb-r">{r.rank}</span><span className="sf-ellip">{r.you ? t('sf.lb.you') : r.label}</span><b>{t.num(r.score)}</b></li>)}
        {!youIn && lb.you?.rank && <li className="you sep"><span className="sf-lb-r">{lb.you.rank}</span><span>{t('sf.lb.you')}</span><b>{t.num(lb.you.score ?? 0)}</b></li>}
      </ol>}
      <Link href="/l/rank" className="sf-wmore">{t('sf.lb.all')} <ChevronRight size={15} aria-hidden="true" /></Link>
    </section>
  )
}

export function FollowSuggest({ s, user, onFollow, onAuthor, inline }) {
  const t = useT()
  const [done, setDone] = useState({})
  if (!s || (!s.people.length && !s.orgs.length)) return null
  const go = async (key, b) => { if (!user) return; await social.follow(b, !done[key]); setDone({ ...done, [key]: !done[key] }); onFollow?.(b, !done[key]) }
  const Row = ({ who, k, b, sub }) => (
    <li className="sf-srow">
      <button className="sf-who" onClick={() => onAuthor(who.type === 'org' ? 'org:' + who.org_id : who.handle)}>
        <Face who={who} size={40} />
        <span style={{ minWidth: 0 }}><span className="sf-name sf-ellip">{who.label}{who.verified && <BadgeCheck size={14} className="sf-vb" aria-label={t('sf.verifiedOrg')} />}</span>
          <span className="sf-headline sf-ellip">{sub}</span></span>
      </button>
      {user && <FollowBtn small on={!!done[k]} onClick={() => go(k, b)} />}
    </li>)
  return (
    <section className={'sf-card sf-widget' + (inline ? ' sf-inline' : '')} aria-label={t('sf.sug.title')}>
      <h2 className="sf-wh">{t('sf.sug.title')}</h2>
      <ul className="sf-sug">
        {s.people.map(p => <Row key={p.handle} who={p} k={'u' + p.handle} b={{ handle: p.handle }} sub={t.p(p.headline)} />)}
        {s.orgs.map(o => <Row key={o.org_id} who={o} k={'o' + o.org_id} b={{ org_id: o.org_id }} sub={o.kind === 'institution' ? t('sf.kind.institutionOrg') : t('sf.kind.companyOrg')} />)}
      </ul>
    </section>
  )
}

const PK = ['skill', 'credential', 'project', 'league', 'technical']
export function FeedSettings({ open, onClose, me, onSaved }) {
  const t = useT()
  const { toast } = useUI()
  const [f, setF] = useState(null), [busy, setBusy] = useState(false)
  const s = f || me?.settings
  if (!s) return null
  const set = patch => setF({ ...s, ...patch })
  const learner = me.role === 'learner'
  async function save() {
    setBusy(true)
    try { await social.saveMe(s); toast(t('sf.set.savedT')); setF(null); onSaved() } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('sf.set.title')}>
      <h2 style={{ marginTop: 0 }}>{t('sf.set.title')}</h2>
      {learner && <fieldset className="sf-fs"><legend>{t('sf.set.show')}</legend>
        <label className="sf-radio"><input type="radio" checked={!s.show_name} onChange={() => set({ show_name: false })} /> <span><b>{t('sf.set.handle', { h: me.author.handle })}</b><small>{t('sf.set.handleD')}</small></span></label>
        <label className="sf-radio"><input type="radio" checked={s.show_name} onChange={() => set({ show_name: true })} /> <span><b>{t('sf.set.name', { n: me.name || '' })}</b><small>{t('sf.set.nameD')}</small></span></label>
      </fieldset>}
      <label className="lbl" htmlFor="sf-head">{t('sf.set.headline')}</label>
      <input id="sf-head" value={s.headline} maxLength={120} onChange={e => set({ headline: e.target.value })} placeholder={t('sf.set.headlinePh')} />
      {learner && <>
        <fieldset className="sf-fs"><legend>{t('sf.set.proof')}</legend>
          <label className="sf-check"><input type="checkbox" checked={s.auto_proof} onChange={e => set({ auto_proof: e.target.checked })} /> <span><b>{t('sf.set.proofOn')}</b><small>{t('sf.set.proofD')}</small></span></label>
          {s.auto_proof && <div className="sf-kinds">{PK.map(k => <label key={k} className="sf-check sm"><input type="checkbox" checked={s.auto_kinds[k]} onChange={e => set({ auto_kinds: { ...s.auto_kinds, [k]: e.target.checked } })} /> {t('sf.set.k.' + k)}</label>)}</div>}
        </fieldset>
        <label className="sf-check"><input type="checkbox" checked={s.show_institution} onChange={e => set({ show_institution: e.target.checked })} /> <span><b>{t('sf.set.inst')}</b><small>{t('sf.set.instD')}</small></span></label>
        <p className="note">{t('sf.set.never')}</p>
      </>}
      <div className="sheet-actions"><button className="btn" disabled={busy} onClick={save}>{t('sf.set.save')}</button></div>
    </Sheet>
  )
}

const REASONS = ['spam', 'abuse', 'fake', 'private', 'other']
export function ReportSheet({ target, onClose, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const [r, setR] = useState('spam'), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  if (!target) return <Sheet open={false} onClose={onClose} />
  async function send() {
    setBusy(true)
    try {
      await social.report({ post_id: target.post.id, comment_id: target.comment?.id || null, reason: r, note })
      toast(t('sf.rep.thanks')); onDone(target); setNote('')
    } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={!!target} onClose={onClose} title={t('sf.rep.title')}>
      <h2 style={{ marginTop: 0 }}>{target.comment ? t('sf.rep.titleC') : t('sf.rep.title')}</h2>
      <p className="muted">{t('sf.rep.lede')}</p>
      <fieldset className="sf-fs">{REASONS.map(k => <label key={k} className="sf-radio"><input type="radio" name="rep" checked={r === k} onChange={() => setR(k)} /> <span><b>{t('sf.rep.r.' + k)}</b></span></label>)}</fieldset>
      <textarea value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder={t('sf.rep.notePh')} aria-label={t('sf.rep.notePh')} />
      <div className="sheet-actions"><button className="btn" disabled={busy} onClick={send}>{t('sf.rep.send')}</button></div>
    </Sheet>
  )
}
