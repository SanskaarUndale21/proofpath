'use client'
// Admin side navigation with live counts for the two queues.
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon } from '@/components/ui'
import { useLoad } from '@/components/recruit/kit'
import { admin } from '@/lib/api_ops'
import '../ops.css'

const NAV = [['/admin', 'cols', 'op.a.nav.overview'], ['/admin/content', 'book', 'op.a.nav.content'], ['/admin/reports', 'alert', 'op.a.nav.reports', 'open_reports'],
  ['/admin/orgs', 'shield', 'op.a.nav.orgs', 'pending_orgs'], ['/admin/users', 'people', 'op.a.nav.users'], ['/admin/audit', 'list', 'op.a.nav.audit']]

export default function AdminFrame({ children }) {
  const t = useT()
  const path = usePathname()
  const { user, signOut } = useAuth()
  const { data: o } = useLoad(() => admin.overview(), [path])
  return (
    <div className="op-admin">
      <nav className="op-anav" aria-label={t('op.a.nav.label')}>
        <div className="who"><b>{t('op.a.console')}</b>@{user?.handle} {o?.admin?.demo && <span className="op-tag warn">{t('op.demoTag')}</span>}</div>
        {NAV.map(([href, icon, key, count]) => (
          <Link key={href} href={href} className={path === href ? 'on' : ''} aria-current={path === href ? 'page' : undefined}>
            <Icon n={icon} size={17} /> {t(key)}{count && o?.[count] ? <span className="count">{o[count]}</span> : null}
          </Link>))}
        <Link href="/impact"><Icon n="up" size={17} /> {t('op.a.nav.impact')}</Link>
        <button className="op-linkbtn" style={{ marginTop: 10, justifyContent: 'flex-start', padding: '8px 10px' }} onClick={() => { signOut(); location.href = '/' }}>
          {t('op.a.signout')}</button>
      </nav>
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  )
}
