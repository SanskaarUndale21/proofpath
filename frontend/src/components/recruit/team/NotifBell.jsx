'use client'
// Notification bell for the recruiter app bar (package D). Mounted by Shell. Unread count badge; opens a short list
// of the latest notifications; "See all" goes to /r/inbox. Refreshes every minute, on route change and when any
// page marks something read (bump() in lib/api_team.js).
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Bell } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { bump, onNotif, team } from '@/lib/api_team'
import { KIND_ICON, ago } from './notif'
import './team.css'

export default function NotifBell() {
  const t = useT(), path = usePathname(), router = useRouter()
  const [d, setD] = useState(null), [open, setOpen] = useState(false)
  const box = useRef(null)
  const load = useCallback(() => team.notifications({ limit: 8 }).then(setD).catch(() => {}), [])
  useEffect(() => { load() }, [load, path])
  useEffect(() => { const i = setInterval(load, 60000); const off = onNotif(load); return () => { clearInterval(i); off() } }, [load])
  useEffect(() => {
    if (!open) return
    const k = e => e.key === 'Escape' && setOpen(false)
    const c = e => box.current && !box.current.contains(e.target) && setOpen(false)
    document.addEventListener('keydown', k); document.addEventListener('mousedown', c)
    return () => { document.removeEventListener('keydown', k); document.removeEventListener('mousedown', c) }
  }, [open])
  const n = d?.unread || 0
  async function go(x) {
    setOpen(false)
    if (!x.read) { await team.read([x.id]).catch(() => {}); bump() }
    if (x.link) router.push(x.link)
  }
  async function all() { await team.read().catch(() => {}); bump() }
  return (
    <span className="pt-bell" ref={box}>
      <button className="iconbtn" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-haspopup="true"
        aria-label={n ? t('rt.bell.aria', { n }) : t('rt.bell.title')} title={t('rt.bell.title')}>
        <Bell size={18} strokeWidth={1.75} aria-hidden="true" />
        {n > 0 && <b className="pt-badge">{n > 99 ? '99+' : t.num(n)}</b>}
      </button>
      {open && (
        <div className="pt-pop" role="dialog" aria-label={t('rt.bell.title')}>
          <div className="pt-poph">
            <b>{t('rt.bell.title')}</b>
            {n > 0 && <button className="pt-linkbtn" onClick={all}>{t('rt.bell.allRead')}</button>}
          </div>
          {!d?.items?.length ? <p className="muted pt-popempty">{t('rt.bell.empty')}</p> : (
            <ul className="pt-plist">
              {d.items.map(x => (
                <li key={x.id}>
                  <button className={'pt-nrow' + (x.read ? '' : ' unread')} onClick={() => go(x)}>
                    <span className="pt-nic"><Icon n={KIND_ICON[x.kind] || 'alert'} size={16} /></span>
                    <span className="pt-ntext"><span>{t.p(x.text)}</span><small>{ago(t, x.at)}</small></span>
                    {!x.read && <i className="pt-dot" aria-label={t('rt.bell.unread')} />}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Link href="/r/inbox" className="pt-popall" onClick={() => setOpen(false)}>{t('rt.bell.seeAll')} <Icon n="arrow" size={15} /></Link>
        </div>
      )}
    </span>
  )
}
