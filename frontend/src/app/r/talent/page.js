'use client'
// Talent (package E): people who have not applied yet. Discover by proven ability, talent pools, saved searches with
// match alerts, and campus drives (employer side). Everyone is shown by alias; names stay hidden.
import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { useHireMe } from '@/lib/api_hire'
import { PageHead, SubTabs } from '@/components/recruit/kit'
import { SkelCard } from '@/components/ui'
import { talent } from '@/lib/api_talent'
import DiscoverView from '@/components/recruit/talent/DiscoverView'
import PoolList from '@/components/recruit/talent/PoolList'
import SearchList from '@/components/recruit/talent/SearchList'
import DriveList from '@/components/recruit/campus/DriveList'
import '@/components/recruit/talent/talent.css'

const TABS = ['discover', 'pools', 'searches', 'drives']

function Talent() {
  const t = useT(), router = useRouter(), params = useSearchParams()
  const me = useHireMe(true)
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'discover'
  const [counts, setCounts] = useState({})
  useEffect(() => {
    Promise.all([talent.pools().catch(() => null), talent.searches().catch(() => null)]).then(([p, s]) =>
      setCounts({ pools: p?.items.length, searches: s ? s.items.reduce((a, x) => a + x.new_hits, 0) : null }))
  }, [tab])
  const go = k => router.replace('/r/talent?tab=' + k, { scroll: false })
  return (
    <div className="rx-wide">
      <PageHead kicker={me?.org_name} title={t('rtl.title')} sub={t('rtl.sub')} />
      <SubTabs value={tab} onChange={go} tabs={[['discover', t('rtl.tab.discover')], ['pools', t('rtl.tab.pools'), counts.pools],
        ['searches', t('rtl.tab.searches'), counts.searches || null], ['drives', t('rtl.tab.drives')]]} />
      {tab === 'discover' && <DiscoverView />}
      {tab === 'pools' && <PoolList />}
      {tab === 'searches' && <SearchList />}
      {tab === 'drives' && <DriveList />}
    </div>
  )
}

export default function TalentPage() {
  return <Suspense fallback={<SkelCard />}><Talent /></Suspense>
}
