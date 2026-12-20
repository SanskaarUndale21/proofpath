'use client'
// Edit a job (draft or published). Loads the job, then the same builder. Once people applied, a change to what the job
// screens for needs a reason and re-screens everyone (the server enforces it).
import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { SkelCard } from '@/components/ui'
import { ErrorState, useLoad } from '@/components/recruit/kit'
import { jobsApi } from '@/lib/api_jobs'
import Builder from '@/components/recruit/jobs/Builder'

function Edit() {
  const id = useSearchParams().get('id')
  const t = useT()
  const { data, err, reload } = useLoad(() => (id ? jobsApi.get(id) : Promise.reject(new Error(t('rj.ws.noId')))), [id])
  if (err) return <ErrorState err={err} onRetry={reload} />
  if (!data) return <><SkelCard /><SkelCard /></>
  return <Builder key={data.id} job={data} />
}
export default function Page() { return <Suspense><Edit /></Suspense> }
