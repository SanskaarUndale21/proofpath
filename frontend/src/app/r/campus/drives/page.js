'use client'
// Campus drives (package E). Without ?id: the drives this org runs (employer) or is part of (placement cell).
// With ?id: the drive board (timeline, funnel, slots, students; nominate for cells, invite and plan slots for employers).
import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { useHireMe } from '@/lib/api_hire'
import { SkelCard } from '@/components/ui'
import { PageHead } from '@/components/recruit/kit'
import DriveList from '@/components/recruit/campus/DriveList'
import DriveBoard from '@/components/recruit/campus/DriveBoard'
import '@/components/recruit/talent/talent.css'

function Drives() {
  const t = useT(), q = useSearchParams()
  const me = useHireMe(true)
  const id = q.get('id')
  return (
    <div className="rx-wide" style={{ paddingBottom: 80 }}>
      {id ? <DriveBoard id={id} /> : <>
        <PageHead kicker={me?.org_name} title={t('rtl.tab.drives')} sub={me?.org_kind === 'institution' ? t('rtl.drv.pageCell') : t('rtl.drv.pageEmp')} />
        <DriveList title={t('rtl.drv.all')} />
      </>}
    </div>
  )
}

export default function DrivesPage() {
  return <Suspense fallback={<SkelCard />}><Drives /></Suspense>
}
