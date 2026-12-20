'use client'
// Inbox (package C): every message from employers and the pipeline, newest first, in the learner's language.
// Tap to read (marks it read); each message has its one action and a link to the application.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { store } from '@/lib/api'
import { my } from '@/lib/api_comms'
import { Empty, Icon, SkelCard } from '@/components/ui'
import { actionHref } from '@/components/learner/apps/NextAction'
import '@/components/learner/apps/apps.css'

export default function Inbox() {
  const t = useT()
  const [d, setD] = useState(null), [err, setErr] = useState(null), [open, setOpen] = useState(null), [filter, setFilter] = useState('all')
  const load = () => my.inbox().then(x => { setD(x); setErr(null); try { store.set('inbox_' + (store.get('user')?.id || 'anon'), x) } catch { /* full */ } }, setErr)
  useEffect(() => { setD(store.get('inbox_' + (store.get('user')?.id || 'anon'))); load() }, [])
  async function toggle(m) {
    setOpen(open === m.id ? null : m.id)
    if (!m.read) {
      setD(x => ({ ...x, unread: Math.max(0, x.unread - 1), items: x.items.map(y => y.id === m.id ? { ...y, read: true } : y) }))
      my.read(m.id).catch(() => {})
    }
  }
  async function readAll() { await my.readAll(null).catch(() => {}); load() }
  if (!d) return err ? <Empty title={t('ma.loadErr')} body={t.p(err.message)} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} /> : <><SkelCard /><SkelCard /></>
  const items = d.items.filter(m => m.from !== 'learner' && (filter === 'all' || !m.read))
  return (
    <>
      <Link href="/l/applications" className="linkbtn"><Icon n="back" size={16} /> {t('ma.title')}</Link>
      <div className="spread" style={{ marginTop: 6 }}><h1>{t('ma.inbox')}</h1>{d.unread > 0 && <button className="btn ghost sm" onClick={readAll}>{t('ma.ib.readAll')}</button>}</div>
      <div className="seg">{['all', 'unread'].map(k => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
        {t('ma.ib.' + k)}{k === 'unread' && d.unread > 0 ? ` (${d.unread})` : ''}</button>)}</div>
      {items.length === 0 && <Empty title={filter === 'unread' ? t('ma.ib.allRead') : t('ma.ib.empty')} body={t('ma.ib.emptyBody')} />}
      <div className="pcl-inbox">{items.map(m => {
        const href = m.action?.type ? actionHref({ type: m.action.type, href: m.action.type === 'start_interview' ? `/l/interview?app=${m.app_id}` : null }, m.app_id) : null
        return <article key={m.id} className={'pcl-mail' + (m.read ? '' : ' unread')}>
          <button onClick={() => toggle(m)} aria-expanded={open === m.id}>
            <span className="pcl-mail-h"><span>{m.org}{m.job_title ? `, ${m.job_title}` : ''}</span><span>{t.dateTime(m.at)}</span></span>
            <span className="pcl-mail-t">{!m.read && <span className="pcl-unread" style={{ marginRight: 6 }}>{t('ma.ib.new')}</span>}{m.title}</span>
          </button>
          {open === m.id && <div className="pcl-mail-b" lang={m.lang}>
            <p>{m.body}</p>
            <div className="row">
              {href && m.action.type !== 'prove' && <Link className="btn sm" href={m.action.type === 'start_interview' ? href : href + ({ pick_slot: '#schedule', answer_offer: '#offer', open_path: '#feedback' }[m.action.type] || '')}>
                {t('ma.act.' + m.action.type, { skill: '' })}</Link>}
              {m.app_id && <Link className="btn ghost sm" href={`/l/applications?id=${m.app_id}#messages`}>{t('ma.ib.open')}</Link>}
            </div>
          </div>}
        </article>
      })}</div>
    </>
  )
}
