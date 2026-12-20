'use client'
// Public feed and shared post links (/feed?post=id). Signed in people go to their own feed with the same query.
import { useEffect } from 'react'
import { useAuth } from '@/lib/auth'
import SocialFeed from '@/components/feed/SocialFeed'
import { feedHome } from '@/components/feed/util'

export default function Page() {
  const { user, ready } = useAuth()
  useEffect(() => {
    if (ready && (user?.role === 'learner' || user?.role === 'recruiter')) window.location.replace(feedHome(user) + window.location.search)
  }, [ready, user])
  if (!ready || user?.role === 'learner' || user?.role === 'recruiter') return null
  return <SocialFeed />
}
