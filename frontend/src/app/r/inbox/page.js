'use client'
// Recruiter inbox (package D): every notification, filter by kind, mark read. Opening one marks it read.
import { Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Empty, Icon, SkelCard } from '@/components/ui'
import { ErrorState, PageHead, useLoad } from '@/components/recruit/kit'
import { bump, team } from '@/lib/api_team'
import { GROUPS, KIND_ICON, ago } from '@/components/recruit/team/notif'
import '@/components/recruit/team/team.css'

const FILTERS = ['all', 'unread', 'mention', 'scorecards', 'applicants', 'other']

function dayKey(t, iso) {
  const d = new Date(iso), now = new Date()
  const k = x => x.toDateString()
  if (k(d) === k(now)) return t('rt.inbox.today')
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (k(d) === k(y)) return t('rt.inbox.yesterday')
  return t.date(iso)
}

function Inbox() {
  const t = useT(), router = useRouter(), sp = useSearchParams()
  const f = FILTERS.includes(sp.get('kind')) ? sp.get('kind') : 'all'
  const { data: d, err, loading, reload, setData } = useLoad(() => team.notifications({ limit: 200, unread: f === 'unread' ? 1 : '' }), [f])
  const setF = k => router.replace('/r/inbox' + (k === 'all' ? '' : '?kind=' + k))
  const known = Object.values(GROUPS).flat()
  const items = (d?.items || []).filter(x => f === 'all' || f === 'unread' ? true : f === 'other' ? !known.includes(x.kind) : GROUPS[f].includes(x.kind))
  const count = k => {
    const u = d?.unread_by_kind || {}
    if (k === 'all' || k === 'unread') return d?.unread || 0
    if (k === 'other') return Object.entries(u).filter(([kk]) => !known.includes(kk)).reduce((a, [, v]) => a + v, 0)
    return GROUPS[k].reduce((a, kk) => a + (u[kk] || 0), 0)
  }
  async function open(x) {
    if (!x.read) { setData(v => ({ ...v, items: v.items.map(y => y.id === x.id ? { ...y, read: true } : y), unread: Math.max(0, v.unread - 1) })); team.read([x.id]).then(bump).catch(() => {}) }
    if (x.link) router.push(x.link)
  }
  async function markAll() {
    const ids = items.filter(x => !x.read).map(x => x.id)
    if (!ids.length) return
    await team.read(f === 'all' || f === 'unread' ? null : ids).catch(() => {})
    bump(); reload()
  }
  let last = null
  return (
    <div className="rx-wide" style={{ maxWidth: 820 }}>
      <PageHead title={t('rt.inbox.title')} sub={t('rt.inbox.sub')}
        actions={<button className="btn ghost sm" onClick={markAll} disabled={!items.some(x => !x.read)}><Icon n="tick" size={16} /> {t('rt.bell.allRead')}</button>} />
      <div className="pt-filters hscroll" role="tablist">
        {FILTERS.map(k => {
          const c = count(k)
          return <button key={k} role="tab" aria-selected={f === k} className={'rx-pill' + (f === k ? ' on' : '')} onClick={() => setF(k)}>
            {t('rt.inbox.f.' + k)}{c > 0 && k !== 'all' && <small>{t.num(c)}</small>}</button>
        })}
      </div>
      {err && !d ? <ErrorState err={err} onRetry={reload} /> : loading && !d ? <><SkelCard /><SkelCard /></> :
        !items.length ? <Empty title={t(f === 'unread' ? 'rt.inbox.noneUnread' : 'rt.inbox.none')} body={t('rt.inbox.noneB')} /> : (
          <ul className="pt-inbox">
            {items.map(x => {
              const day = dayKey(t, x.at), head = day !== last
              last = day
              return <li key={x.id}>
                {head && <div className="pt-day">{day}</div>}
                <button className={'pt-nrow big' + (x.read ? '' : ' unread')} onClick={() => open(x)}>
                  <span className="pt-nic"><Icon n={KIND_ICON[x.kind] || 'alert'} size={18} /></span>
                  <span className="pt-ntext"><span>{t.p(x.text)}</span><small>{t.has('rt.kind.' + x.kind) ? t('rt.kind.' + x.kind) + ' · ' : ''}{ago(t, x.at)}</small></span>
                  {!x.read && <i className="pt-dot" aria-label={t('rt.bell.unread')} />}
                </button>
              </li>
            })}
          </ul>
        )}
    </div>
  )
}

export default function InboxPage() {
  return <Suspense fallback={<SkelCard />}><Inbox /></Suspense>
}
