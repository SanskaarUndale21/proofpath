'use client'
// One post in the feed: author header with follow, body with mentions, link preview, proof evidence, job block,
// reactions (like, celebrate, insightful), comments with replies, share (copy link, WhatsApp), save, hide, report.
import Seal from '@/components/viz/Seal'
import { useState } from 'react'
import Link from 'next/link'
import { BadgeCheck, Bookmark, BookmarkCheck, BriefcaseBusiness, Clock, CodeXml, Ellipsis, EyeOff, Flag, Globe, Lightbulb, Link2,
  MapPin, MessageCircle, PartyPopper, Share2, ShieldCheck, Star, ThumbsUp, Trash2, Trophy, UserPlus } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { useUI } from '@/components/ui'
import { social } from '@/lib/api_social'
import { api } from '@/lib/api'
import Comments from './Comments'
import { ago, postUrl, tokens } from './util'

export const RX = { like: ThumbsUp, celebrate: PartyPopper, insightful: Lightbulb }
const KIND_ICON = { company: BriefcaseBusiness, institution: Star, tip: Lightbulb, job: BriefcaseBusiness, internship: BriefcaseBusiness }

export function Face({ who, size = 44 }) {
  const org = who?.type === 'org'
  return <span className={'sf-face' + (org ? ' org' : '') + (who?.role === 'mentor' ? ' mentor' : '')} style={{ width: size, height: size, fontSize: size * .36 }} aria-hidden="true">{who?.initials || '?'}</span>
}

export function FollowBtn({ on, onClick, small }) {
  const t = useT()
  if (on) return <button className={'sf-follow on' + (small ? ' sm' : '')} onClick={onClick} aria-pressed="true">{t('sf.following')}</button>
  return <button className={'sf-follow' + (small ? ' sm' : '')} onClick={onClick} aria-pressed="false"><UserPlus size={15} aria-hidden="true" /> {t('sf.follow')}</button>
}

function Body({ text, mentions, onAuthor }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  if (!text) return null
  const long = text.length > 320 || text.split('\n').length > 5
  return (
    <div className={'sf-body' + (long && !open ? ' clamp' : '')}>
      {tokens(text, mentions).map((x, i) => x.t === 'mention'
        ? <button key={i} className="sf-mention" onClick={() => onAuthor(x.h)}>{x.v}</button>
        : x.t === 'link' ? <a key={i} href={x.v} target="_blank" rel="noopener noreferrer nofollow">{x.v.replace(/^https?:\/\//, '').slice(0, 48)}</a>
          : <span key={i}>{x.v}</span>)}
      {long && !open && <button className="sf-more" onClick={() => setOpen(true)}>{t('sf.seeMore')}</button>}
    </div>
  )
}

function LinkCard({ l, verify, onVerify, busy }) {
  const t = useT()
  const I = l.kind === 'github' ? CodeXml : l.kind === 'demo' ? Globe : Link2
  return (
    <div className="sf-link">
      <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="sf-link-main">
        <span className="sf-link-ic"><I size={22} aria-hidden="true" /></span>
        <span style={{ minWidth: 0 }}>
          <b>{l.title}</b>
          {l.desc && <span className="sf-link-d">{l.desc}</span>}
          <span className="sf-link-h">{l.kind === 'github' ? t('sf.link.github') : l.kind === 'demo' ? t('sf.link.demo') : l.host}
            {l.language && <> · {l.language}</>}{l.stars != null && <> · {t('sf.link.stars', { n: l.stars })}</>}</span>
        </span>
      </a>
      {verify && <div className="sf-link-v">
        {verify.state ? <span className="sf-ok"><ShieldCheck size={15} aria-hidden="true" /> {t('sf.verify.state.' + verify.state, {})}</span>
          : <><span className="muted">{t('sf.verify.ask')}</span><button className="btn sm" disabled={busy} onClick={onVerify}>{busy ? t('sf.verify.busy') : t('sf.verify.do')}</button></>}
      </div>}
    </div>
  )
}

function ProofBlock({ p }) {
  const t = useT()
  const ev = p.event
  const head = ev === 'skill' ? t('sf.proof.skill', { skill: t.p(p.skill), n: p.level })
    : ev === 'technical' ? t('sf.proof.technical', { skill: t.p(p.skill) })
      : ev === 'credential' ? t('sf.proof.credential')
        : ev === 'project' ? t(p.state === 'defended' ? 'sf.proof.projectDefended' : 'sf.proof.projectVerified', { repo: p.repo })
          : ev === 'league' ? t('sf.proof.league', { div: t.p(p.division) }) : ''
  const I = ev === 'league' ? Trophy : ev === 'project' ? CodeXml : ShieldCheck
  return (
    <div className="sf-proof">
      <div className="sf-proof-top"><span className="sf-proof-ic"><I size={20} aria-hidden="true" /></span>
        <div style={{ minWidth: 0 }}><b>{head}{ev !== 'league' && <Seal size={16} />}</b>
          <div className="sf-proof-src">{t('sf.src.' + (p.source || 'items'))}{p.level ? <> · {t('sf.level', { n: p.level })}</> : null}{p.score ? <> · {t('sf.score', { n: p.score })}</> : null}</div>
        </div>
      </div>
      {p.level ? <div className="sf-lvl" aria-label={t('sf.level', { n: p.level })}>{[1, 2, 3, 4].map(i => <span key={i} className={i <= p.level ? 'on' : ''} />)}</div> : null}
      <div className="sf-proof-foot">
        <span className="muted">{t('sf.proof.note')}</span>
        {p.code && <Link href={`/verify?code=${p.code}`} className="sf-verify"><BadgeCheck size={15} aria-hidden="true" /> {t('sf.proof.verify', { code: p.code.replace(/(\d{3})(?=\d)/g, '$1 ') })}</Link>}
        {p.url && <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="sf-verify">{t('sf.proof.repo')}</a>}
      </div>
    </div>
  )
}

function JobBlock({ p, user, onApply }) {
  const t = useT()
  const j = p.job
  if (!j) return null
  const rd = j.readiness
  return (
    <div className="sf-job">
      <div className="sf-facts">
        {j.location && <span><MapPin size={15} aria-hidden="true" /> {j.location}</span>}
        {j.pay && <span><BriefcaseBusiness size={15} aria-hidden="true" /> {j.pay}</span>}
        {j.deadline && <span><Clock size={15} aria-hidden="true" /> {t('sf.job.by', { d: t.date(j.deadline) })}</span>}
      </div>
      <div className="sf-skills">{j.skills.map(s => <span key={s.skill_id} className="sf-tag">{t.p(s.name)} {s.min_level}+</span>)}</div>
      {rd && <div className="sf-ready">
        <div className="sf-ready-row"><b>{rd.ready ? t('sf.job.ready') : t('sf.job.meet', { n: rd.pct })}</b>
          {!rd.ready && rd.missing.length > 0 && <span className="muted">{t('sf.job.missing', { s: t.list(rd.missing.map(m => t.p(m.name))) })}</span>}</div>
        <div className={'sf-bar' + (rd.ready ? ' ok' : '')}><span style={{ width: Math.max(4, rd.pct) + '%' }} /></div>
      </div>}
      <div className="sf-job-act">
        <span className="muted">{t('sf.job.applicants', { n: j.applicants })}</span>
        <span style={{ flex: 1 }} />
        {user?.role === 'learner' && (j.application
          ? <Link className="btn sm ghost" href={`/l/applications?id=${j.application.id}`}>{t('sf.job.applied')}: {t('ma.stage.' + j.application.stage)}</Link>
          : <button className="btn sm" onClick={() => onApply(p)}>{t('sf.job.apply')}</button>)}
        {j.own && <Link className="btn sm ghost" href={`/r/job?id=${j.id}`}>{t('sf.job.applicantsBtn')}</Link>}
        {!user && <Link className="btn sm" href="/login">{t('sf.job.login')}</Link>}
      </div>
    </div>
  )
}

export default function PostCard({ p, user, onChange, onRemove, onAuthor, onApply, onReport, pinned }) {
  const t = useT()
  const { toast } = useUI()
  const [menu, setMenu] = useState(false), [share, setShare] = useState(false), [cOpen, setCOpen] = useState(false), [busy, setBusy] = useState(false)
  const who = p.org || p.author
  const set = patch => onChange({ ...p, ...patch })
  const need = fn => async (...a) => { if (!user) { toast(t('sf.loginFirst')); return } try { await fn(...a) } catch (e) { toast(e.message) } }
  const react = need(async kind => { const r = await social.react(p.id, kind); set({ reactions: r.reactions, reacted: r.reacted, reaction_total: r.reaction_total }) })
  const follow = need(async () => {
    const b = p.org ? { org_id: p.org.org_id } : { handle: p.author.handle }
    await social.follow(b, !p.following); onChange({ ...p, following: !p.following }, { follow: b, on: !p.following })
    toast(!p.following ? t('sf.followedT', { who: who.label }) : t('sf.unfollowedT', { who: who.label }))
  })
  const save = need(async () => { const r = await social.save(p.id); set({ saved: r.saved }); toast(r.saved ? t('sf.savedT') : t('sf.unsavedT')); setMenu(false) })
  const hide = need(async () => { await social.hide(p.id); onRemove(p.id, t('sf.hiddenT')); setMenu(false) })
  const del = need(async () => { if (!confirm(t('sf.delAsk'))) return; await social.del(p.id); onRemove(p.id, t('sf.deletedT')); setMenu(false) })
  const copy = async () => { try { await navigator.clipboard.writeText(postUrl(p.id)); toast(t('sf.copiedT')) } catch { toast(postUrl(p.id)) } setShare(false) }
  const wa = () => { window.open('https://wa.me/?text=' + encodeURIComponent((p.title || p.body || who.label).slice(0, 120) + ' ' + postUrl(p.id)), '_blank', 'noopener'); setShare(false) }
  const verify = need(async () => {
    setBusy(true)
    try { const r = await api.addProject(user.learner_id, { url: p.link.url }); set({ verify_project: { state: r.status || r.report?.band || 'unverified' } }); toast(t('sf.verify.doneT')) }
    finally { setBusy(false) }
  })
  const KI = KIND_ICON[p.kind]
  const total = p.reaction_total || 0
  const top = Object.entries(p.reactions || {}).sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 3)
  const mine = p.reacted, MI = RX[mine || 'like']
  const canFollow = user && !p.mine && who && (p.org ? !(p.job?.own) : !!p.author?.handle)
  return (
    <article className={'sf-card sf-post' + (pinned ? ' pinned' : '') + (p.kind === 'proof' ? ' is-proof' : '')} aria-labelledby={'h-' + p.id}>
      {pinned && <div className="sf-pin">{t('sf.shared')}</div>}
      {p.held && <div className="sf-held">{t('sf.held')}</div>}
      <header className="sf-head">
        <button className="sf-who" onClick={() => onAuthor(p.org ? 'org:' + p.org.org_id : p.author?.handle)}>
          <Face who={who} />
          <span style={{ minWidth: 0 }}>
            <span className="sf-name" id={'h-' + p.id}>{who?.label}{p.org?.verified && <BadgeCheck size={16} className="sf-vb" aria-label={t('sf.verifiedOrg')} />}</span>
            <span className="sf-headline">{p.org ? (p.org.kind === 'institution' ? t('sf.kind.institutionOrg') : t('sf.kind.companyOrg')) + (p.author?.label && p.kind !== 'job' && p.kind !== 'internship' ? ' · ' + p.author.label : '') : t.p(p.author?.headline)}</span>
            <span className="sf-meta">{ago(t, p.created_at)}{p.kind !== 'post' && <> · {KI && <KI size={12} aria-hidden="true" />} {t('sf.kind.' + p.kind)}</>}</span>
          </span>
        </button>
        {canFollow && !p.following && <FollowBtn on={false} onClick={follow} small />}
        <div className="sf-menu-w">
          <button className="sf-icon" aria-label={t('sf.more')} aria-expanded={menu} onClick={() => setMenu(!menu)}><Ellipsis size={20} aria-hidden="true" /></button>
          {menu && <div className="sf-menu" role="menu" onMouseLeave={() => setMenu(false)}>
            <button role="menuitem" onClick={save}>{p.saved ? <BookmarkCheck size={17} /> : <Bookmark size={17} />} {p.saved ? t('sf.unsave') : t('sf.save')}</button>
            <button role="menuitem" onClick={() => { copy(); setMenu(false) }}><Link2 size={17} /> {t('sf.copy')}</button>
            {canFollow && p.following && <button role="menuitem" onClick={() => { follow(); setMenu(false) }}><UserPlus size={17} /> {t('sf.unfollow', { who: who.label })}</button>}
            {!p.mine && <button role="menuitem" onClick={hide}><EyeOff size={17} /> {t('sf.hide')}</button>}
            {!p.mine && <button role="menuitem" onClick={() => { setMenu(false); user ? onReport(p) : toast(t('sf.loginFirst')) }}><Flag size={17} /> {t('sf.report')}</button>}
            {p.mine && p.kind !== 'job' && p.kind !== 'internship' && <button role="menuitem" className="bad" onClick={del}><Trash2 size={17} /> {t('sf.delete')}</button>}
          </div>}
        </div>
      </header>

      {p.title && <h3 className="sf-title">{p.title}</h3>}
      {p.kind === 'proof' && <ProofBlock p={p.proof} />}
      <Body text={p.body && p.body.trim() !== (p.title || '').trim() ? p.body : ''} mentions={p.mentions} onAuthor={onAuthor} />
      {p.event && (p.event.location || p.event.deadline) && <div className="sf-facts">
        {p.event.location && <span><MapPin size={15} aria-hidden="true" /> {p.event.location}</span>}
        {p.event.deadline && <span><Clock size={15} aria-hidden="true" /> {t.date(p.event.deadline)}</span>}</div>}
      {p.link && <LinkCard l={p.link} verify={p.verify_project} onVerify={verify} busy={busy} />}
      {(p.kind === 'job' || p.kind === 'internship') && <JobBlock p={p} user={user} onApply={onApply} />}
      {p.tags?.length > 0 && p.kind !== 'proof' && <div className="sf-skills">{p.tags.map(s => <span key={s.skill_id} className="sf-tag">{t.p(s.name)}</span>)}</div>}

      {(total > 0 || p.comments > 0) && <div className="sf-counts">
        {total > 0 && <span className="sf-rx-sum">{top.map(k => { const I = RX[k]; return <span key={k} className={'sf-rx-dot ' + k}><I size={11} aria-hidden="true" /></span> })} {t.num(total)}</span>}
        <span style={{ flex: 1 }} />
        {p.comments > 0 && <button className="sf-linkish" onClick={() => setCOpen(true)}>{t('sf.commentsN', { n: p.comments })}</button>}
      </div>}

      <div className="sf-actions">
        <div className="sf-rx-w">
          <button className={'sf-act' + (mine ? ' on ' + mine : '')} onClick={() => react(mine || 'like')} aria-pressed={!!mine}>
            <MI size={18} aria-hidden="true" /> {mine ? t('sf.rx.' + mine) : t('sf.rx.like')}</button>
          <div className="sf-tray" role="group" aria-label={t('sf.rx.pick')}>
            {Object.entries(RX).map(([k, I]) => <button key={k} className={'sf-tray-b ' + k + (mine === k ? ' on' : '')} title={t('sf.rx.' + k)} aria-label={t('sf.rx.' + k)} onClick={() => react(k)}><I size={20} aria-hidden="true" /></button>)}
          </div>
        </div>
        <button className="sf-act" onClick={() => setCOpen(!cOpen)} aria-expanded={cOpen}><MessageCircle size={18} aria-hidden="true" /> {t('sf.comment')}</button>
        <div className="sf-share-w">
          <button className="sf-act" onClick={() => setShare(!share)} aria-expanded={share}><Share2 size={18} aria-hidden="true" /> {t('sf.share')}</button>
          {share && <div className="sf-menu up" role="menu" onMouseLeave={() => setShare(false)}>
            <button role="menuitem" onClick={copy}><Link2 size={17} /> {t('sf.copy')}</button>
            <button role="menuitem" onClick={wa}><MessageCircle size={17} /> {t('sf.whatsapp')}</button>
          </div>}
        </div>
        <button className={'sf-act' + (p.saved ? ' on' : '')} onClick={save} aria-pressed={p.saved}>{p.saved ? <BookmarkCheck size={18} aria-hidden="true" /> : <Bookmark size={18} aria-hidden="true" />} <span className="hide-xs">{p.saved ? t('sf.saved') : t('sf.save')}</span></button>
      </div>
      {cOpen && <Comments post={p} user={user} onCount={n => set({ comments: n })} onAuthor={onAuthor} onReport={c => onReport(p, c)} />}
    </article>
  )
}
