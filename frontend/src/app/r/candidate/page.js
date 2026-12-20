'use client'
// Old route: blind profiles moved to Talent.
import { useSearchParams } from 'next/navigation'
import { Moved } from '@/components/recruit/kit'
export default function Page() {
  const q = useSearchParams()
  return <Moved to={'/r/talent/profile' + (q.get('id') ? '?id=' + encodeURIComponent(q.get('id')) : '')} />
}
