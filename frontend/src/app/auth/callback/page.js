'use client'
// Landing page after the confirm email link and email + password sign-in. supabase-js finishes the
// PKCE code exchange from the URL, then the app account is loaded: new people go to onboarding, others home.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { homeFor, useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import '@/components/account/account.css'

const safeNext = n => (n && n.startsWith('/') && !n.startsWith('//') ? n : '')

export default function AuthCallback() {
  const t = useT(), router = useRouter(), q = useSearchParams()
  const { syncSupabase } = useAuth()
  const [fail, setFail] = useState(false)
  useEffect(() => {
    if (q.get('error') || q.get('error_description')) { setFail(true); return }
    let gone = false
    ;(async () => {
      try {
        const sb = supabase()
        if (!sb) throw new Error('off')
        const code = q.get('code')
        let { data } = await sb.auth.getSession()
        if (!data?.session && code) {   // auto exchange did not run (for example a second render): do it here
          const r = await sb.auth.exchangeCodeForSession(code)
          if (r.error) throw r.error
          data = { session: r.data.session }
        }
        if (!data?.session) throw new Error('no session')
        const r = await syncSupabase()
        if (gone) return
        if (r.needsOnboarding) router.replace('/onboarding' + (safeNext(q.get('next')) ? `?next=${encodeURIComponent(q.get('next'))}` : ''))
        else if (r.user) router.replace(safeNext(q.get('next')) || homeFor(r.user.role))
        else throw new Error('no user')
      } catch { if (!gone) setFail(true) }
    })()
    return () => { gone = true }
  }, [])
  return (
    <div className="au-wrap">
      <div className="au-card au-mail" aria-live="polite">
        {fail ? <>
          <div className="au-head"><h1>{t('au.cb.fail')}</h1></div>
          <Link className="au-btn" href="/login">{t('au.cb.back')}</Link>
        </> : <>
          <div className="skel" style={{ height: 6, borderRadius: 3, marginBottom: 16 }} />
          <div className="au-head"><h1>{t('au.cb.wait')}</h1></div>
        </>}
      </div>
    </div>
  )
}
