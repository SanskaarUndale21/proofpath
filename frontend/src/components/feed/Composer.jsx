'use client'
// "Share a project, a win or a question": text, an optional link (GitHub or live demo gets a preview card) and up to
// five skill tags. Recruiters post as their company or placement cell; jobs still come from the job builder.
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Hash, Link2, X } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { useUI } from '@/components/ui'
import { getMeta } from '@/lib/api'
import { social } from '@/lib/api_social'
import { Face } from './PostCard'

export default function Composer({ me, user, onPosted }) {
  const t = useT()
  const { toast } = useUI()
  const [open, setOpen] = useState(false), [body, setBody] = useState(''), [link, setLink] = useState(''), [showLink, setShowLink] = useState(false)
  const [card, setCard] = useState(null), [tags, setTags] = useState([]), [q, setQ] = useState(''), [showTags, setShowTags] = useState(false)
  const [skills, setSkills] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const ta = useRef(null)
  useEffect(() => { if (open) { ta.current?.focus(); getMeta().then(m => setSkills(m.skills || [])).catch(() => {}) } }, [open])
  useEffect(() => {
    if (!link.trim()) { setCard(null); return }
    const id = setTimeout(() => social.preview(link.trim()).then(c => { setCard(c); setErr('') }).catch(e => { setCard(null); setErr(e.message) }), 600)
    return () => clearTimeout(id)
  }, [link])
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (s ? skills.filter(k => k.name.toLowerCase().includes(s)) : skills).filter(k => !tags.some(x => x.id === (k.skill_id || k.id))).slice(0, 8)
  }, [q, skills, tags])
  if (!user) return null
  const who = me?.org && user.role === 'recruiter' ? me.org : me?.author
  const reset = () => { setBody(''); setLink(''); setCard(null); setTags([]); setQ(''); setShowLink(false); setShowTags(false); setErr(''); setOpen(false) }
  async function post() {
    setBusy(true); setErr('')
    try {
      const p = await social.post({ body, link: link.trim() || null, tags: tags.map(x => x.id) })
      toast(t('sf.cmp.posted')); reset(); onPosted(p)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const ph = user.role === 'recruiter' ? (me?.org?.kind === 'institution' ? t('sf.cmp.phCell') : t('sf.cmp.phOrg')) : t('sf.cmp.ph')
  return (
    <section className="sf-card sf-compose" aria-label={t('sf.cmp.label')}>
      <div className="sf-compose-row">
        <Face who={who} size={44} />
        {!open ? <button className="sf-compose-fake" onClick={() => setOpen(true)}>{ph}</button>
          : <textarea ref={ta} className="sf-compose-ta" value={body} maxLength={3000} placeholder={ph} aria-label={ph} rows={4} onChange={e => setBody(e.target.value)} />}
      </div>
      {open && <>
        {user.role === 'recruiter' && <p className="sf-hint">{t('sf.cmp.asOrg', { org: me?.org?.label || '' })} <Link href="/r/jobs/new">{t('sf.cmp.jobBuilder')}</Link></p>}
        {showLink && <div className="sf-field"><Link2 size={16} aria-hidden="true" />
          <input value={link} onChange={e => setLink(e.target.value)} placeholder={t('sf.cmp.linkPh')} aria-label={t('sf.cmp.link')} inputMode="url" />
          <button className="sf-icon" aria-label={t('sf.cmp.removeLink')} onClick={() => { setLink(''); setShowLink(false) }}><X size={16} /></button></div>}
        {card && <div className="sf-link mini"><div className="sf-link-main"><span style={{ minWidth: 0 }}><b>{card.title}</b>
          {card.desc && <span className="sf-link-d">{card.desc}</span>}
          <span className="sf-link-h">{card.kind === 'github' ? t('sf.link.github') : card.kind === 'demo' ? t('sf.link.demo') : card.host}</span></span></div>
          {card.kind === 'github' && user.role === 'learner' && <div className="sf-link-v"><span className="muted">{t('sf.cmp.verifyAfter')}</span></div>}</div>}
        {tags.length > 0 && <div className="sf-skills">{tags.map(x => <button key={x.id} className="sf-tag rm" onClick={() => setTags(tags.filter(y => y.id !== x.id))} aria-label={t('sf.cmp.untag', { s: x.name })}>{t.p(x.name)} <X size={12} aria-hidden="true" /></button>)}</div>}
        {showTags && tags.length < 5 && <div className="sf-tagpick">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('sf.cmp.tagPh')} aria-label={t('sf.cmp.tags')} />
          <div className="sf-tagopts">{hits.map(k => <button key={k.skill_id || k.id} className="sf-tag" onClick={() => { setTags([...tags, { id: k.skill_id || k.id, name: k.name }]); setQ('') }}>{t.p(k.name)}</button>)}</div>
        </div>}
        {err && <p className="bad-t">{t.p(err)}</p>}
        <div className="sf-compose-bar">
          <button className={'sf-tool' + (showLink ? ' on' : '')} onClick={() => setShowLink(true)}><Link2 size={17} aria-hidden="true" /> {t('sf.cmp.link')}</button>
          <button className={'sf-tool' + (showTags ? ' on' : '')} onClick={() => setShowTags(!showTags)}><Hash size={17} aria-hidden="true" /> {t('sf.cmp.tags')}</button>
          <span style={{ flex: 1 }} />
          <span className="muted sf-count">{body.length > 2600 ? 3000 - body.length : ''}</span>
          <button className="btn ghost sm" onClick={reset}>{t('c.cancel')}</button>
          <button className="btn sm" disabled={busy || (!body.trim() && !link.trim())} onClick={post}>{busy ? t('sf.cmp.posting') : t('sf.cmp.post')}</button>
        </div>
      </>}
      {!open && <div className="sf-compose-bar quick">
        <button className="sf-tool" onClick={() => { setOpen(true); setShowLink(true) }}><Link2 size={17} aria-hidden="true" /> {user.role === 'learner' ? t('sf.cmp.project') : t('sf.cmp.link')}</button>
        <button className="sf-tool" onClick={() => { setOpen(true); setShowTags(true) }}><Hash size={17} aria-hidden="true" /> {t('sf.cmp.tags')}</button>
      </div>}
    </section>
  )
}
