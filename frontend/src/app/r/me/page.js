'use client'
import { Icon } from '@/components/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'

export default function RecruiterMe() {
  const t = useT(), router = useRouter()
  const { user, signOut } = useAuth()
  return (
    <>
      <div className="kicker">@{user.handle}</div>
      <h1>{user.org}</h1>
      <div className="wlist">
      <div className="card">
        <div className="cap">How ranking works</div>
        <p className="muted">Candidates are ranked only by proven skill level against your need, then by language. Names, colleges, marks and gender are hidden. Every level opens to the evidence behind it and every credential is signature-checked.</p>
      </div>
      <div className="card" style={{ padding: '4px 16px' }}>
        <Link href="/fairness" className="linkrow" style={{ textDecoration: 'none' }}><span>{t('fairness')}</span><Icon n="arrow" size={16} /></Link>
        <button className="linkrow" onClick={() => { signOut(); router.push('/') }}><span className="bad-t">{t('logout')}</span></button>
      </div>
      </div>
    </>
  )
}
