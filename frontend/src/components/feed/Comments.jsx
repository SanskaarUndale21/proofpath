'use client'
// Comments under a post: newest thread last, one level of replies, delete your own, report others.
import { useEffect, useState } from 'react'
import { Flag, Trash2 } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { useUI } from '@/components/ui'
import { social } from '@/lib/api_social'
import { Face } from './PostCard'
import { ago, tokens } from './util'

function Box({ onSend, ph, autoFocus, user }) {
  const t = useT()
  const [v, setV] = useState(''), [busy, setBusy] = useState(false)
  if (!user) return null
  const send = async () => { if (!v.trim()) return; setBusy(true); try { await onSend(v.trim()); setV('') } finally { setBusy(false) } }
  return (
    <div className="sf-cbox">
      <textarea rows={1} value={v} autoFocus={autoFocus} maxLength={1200} placeholder={ph} aria-label={ph}
        onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send() }} />
      <button className="btn sm" disabled={busy || !v.trim()} onClick={send}>{t('sf.c.post')}</button>
    </div>
  )
}

function One({ c, user, onReply, onDel, onReport, onAuthor, reply }) {
  const t = useT()
  return (
    <div className={'sf-c' + (reply ? ' reply' : '')}>
      <Face who={c.author} size={reply ? 28 : 34} />
      <div className="sf-c-main">
        <div className="sf-c-bubble">
          <button className="sf-c-who" onClick={() => onAuthor(c.author.handle)}>{c.author.label}</button>
          <span className="sf-c-head">{t.p(c.author.headline)}</span>
          <p>{tokens(c.body, c.mentions).map((x, i) => x.t === 'mention'
            ? <button key={i} className="sf-mention" onClick={() => onAuthor(x.h)}>{x.v}</button> : <span key={i}>{x.v}</span>)}</p>
        </div>
        <div className="sf-c-bar">
          <span className="muted">{ago(t, c.created_at)}</span>
          {user && onReply && <button className="sf-linkish" onClick={onReply}>{t('sf.c.reply')}</button>}
          {c.mine ? <button className="sf-linkish" onClick={() => onDel(c.id)} aria-label={t('sf.delete')}><Trash2 size={13} aria-hidden="true" /></button>
            : user && <button className="sf-linkish" onClick={() => onReport(c)} aria-label={t('sf.report')}><Flag size={13} aria-hidden="true" /></button>}
        </div>
      </div>
    </div>
  )
}

export default function Comments({ post, user, onCount, onAuthor, onReport }) {
  const t = useT()
  const { toast } = useUI()
  const [d, setD] = useState(null), [replyTo, setReplyTo] = useState(null)
  useEffect(() => { social.comments(post.id).then(setD).catch(() => setD({ items: [], total: 0 })) }, [post.id])
  const done = r => { setD(r); onCount(r.total) }
  const add = (body, parent) => social.comment(post.id, body, parent).then(r => { done(r); setReplyTo(null) }).catch(e => toast(e.message))
  const del = id => { if (confirm(t('sf.c.delAsk'))) social.delComment(id).then(done).catch(e => toast(e.message)) }
  return (
    <div className="sf-comments">
      <Box user={user} onSend={b => add(b)} ph={t('sf.c.ph')} />
      {!d && <div className="skel" style={{ height: 40, borderRadius: 8 }} />}
      {d?.items.map(c => (
        <div key={c.id}>
          <One c={c} user={user} onAuthor={onAuthor} onReport={onReport} onDel={del} onReply={() => setReplyTo(replyTo === c.id ? null : c.id)} />
          <div className="sf-replies">
            {c.replies.map(r => <One key={r.id} c={r} reply user={user} onAuthor={onAuthor} onReport={onReport} onDel={del} onReply={() => setReplyTo(c.id)} />)}
            {replyTo === c.id && <Box user={user} autoFocus onSend={b => add(b, c.id)} ph={t('sf.c.replyPh', { who: c.author.label })} />}
          </div>
        </div>))}
      {d && !user && <p className="muted">{t('sf.c.login')}</p>}
    </div>
  )
}
