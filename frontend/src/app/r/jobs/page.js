'use client'
// Jobs: every job of the organisation (Open, Draft, Closed) with counts per stage, or one board across all open jobs
// (?view=pipeline). Start here: post a job, open its workspace, then an applicant, then decide.
import { Suspense, useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Empty, Icon, SkelCard } from '@/components/ui'
import { ErrorState, PageHead, useLoad } from '@/components/recruit/kit'
import { useHireMe } from '@/lib/api_hire'
import { jobsApi } from '@/lib/api_jobs'
import JobCard from '@/components/recruit/jobs/JobCard'
import { useJobActions } from '@/components/recruit/jobs/CloseDialog'
import UpdateSheet from '@/components/recruit/jobs/UpdateSheet'
import Board from '@/components/recruit/pipeline/Board'
import BulkBar from '@/components/recruit/pipeline/BulkBar'
import { useMove } from '@/components/recruit/pipeline/MoveMenu'
import '@/components/recruit/pipeline/pipeline.css'
import '@/components/recruit/jobs/jobs.css'

const STATUSES = ['open', 'draft', 'closed']

function useSelection() {
  const [sel, setSel] = useState(() => new Map())
  const one = useCallback((a, on) => setSel(m => { const n = new Map(m); on ? n.set(a.id, a) : n.delete(a.id); return n }), [])
  const many = useCallback((xs, on) => setSel(m => { const n = new Map(m); for (const a of xs) on ? n.set(a.id, a) : n.delete(a.id); return n }), [])
  const clear = useCallback(() => setSel(new Map()), [])
  return { sel, ids: useMemo(() => new Set(sel.keys()), [sel]), one, many, clear }
}

function AllBoard({ me }) {
  const t = useT()
  const sp = useSearchParams(), router = useRouter(), path = usePathname()
  const job = sp.get('job') || '', sort = sp.get('sort') || 'proof'
  const s = useSelection()
  const { data, err, reload } = useLoad(() => jobsApi.allBoard({ job_id: job, sort }), [job, sort])
  const mover = useMove({ onDone: () => { s.clear(); reload() }, admin: me?.can?.admin })
  const setQ = p => { const u = new URLSearchParams(sp.toString()); for (const [k, v] of Object.entries(p)) v ? u.set(k, v) : u.delete(k); router.replace(path + '?' + u.toString(), { scroll: false }) }
  if (err) return <ErrorState err={err} onRetry={reload} />
  if (!data) return <><SkelCard /><SkelCard /></>
  return <>
    <div className="pj-bar">
      <div className="pj-bar-l">
        <label className="pj-sort">{t('rj.all.job')}
          <select value={job} onChange={e => setQ({ job: e.target.value })}>
            <option value="">{t('rj.all.every', { n: data.jobs.length })}</option>
            {data.jobs.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}
          </select></label>
        <label className="pj-sort">{t('rj.sort.label')}
          <select value={sort} onChange={e => setQ({ sort: e.target.value === 'proof' ? '' : e.target.value })}>
            {['proof', 'newest', 'waiting', 'trust'].map(k => <option key={k} value={k}>{t('rj.sort.' + k)}</option>)}
          </select></label>
      </div>
      <span className="pj-count">{t('rj.all.total', { n: data.total })}</span>
    </div>
    {data.total === 0 ? <Empty title={t('rj.all.empty')} body={t('rj.all.emptyBody')} action={<Link className="btn" href="/r/jobs/new">{t('rj.postJob')}</Link>} />
      : <Board data={data} sort={sort} selected={s.ids} onSelect={s.one} onSelectMany={s.many} mover={mover} showJob />}
    <BulkBar apps={[...s.sel.values()]} onClear={s.clear} onDone={() => { s.clear(); reload() }} />
    {mover.ui}
  </>
}

function Jobs() {
  const t = useT()
  const sp = useSearchParams(), router = useRouter(), path = usePathname()
  const me = useHireMe(true)
  const view = sp.get('view') === 'pipeline' ? 'pipeline' : 'list'
  const status = STATUSES.includes(sp.get('status')) ? sp.get('status') : 'open'
  const [upd, setUpd] = useState(false)
  const can = me ? me.can?.move : true
  const { data, err, reload } = useLoad(() => jobsApi.list(status), [status])
  const acts = useJobActions({ onChanged: reload, can })
  const setQ = p => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ view: view === 'list' ? '' : view, status: status === 'open' ? '' : status, ...p })) if (v) u.set(k, v); router.replace(path + (u.toString() ? '?' + u : ''), { scroll: false }) }
  const tally = data?.tally || {}

  return (
    <div className="rx-wide">
      <PageHead title={t('rj.jobs')} sub={me?.org_kind === 'institution' ? t('rj.subCell') : t('rj.sub')} actions={<>
        <button className="btn ghost" onClick={() => setUpd(true)}><Icon n="send" size={16} /> {t('rj.postUpdate')}</button>
        {can && <Link className="btn" href="/r/jobs/new"><Icon n="brief" size={16} /> {t('rj.postJob')}</Link>}
      </>} />
      <div className="pj-jobtools">
        <div className="seg" role="tablist" aria-label={t('rj.view')}>
          <button role="tab" aria-selected={view === 'list'} className={view === 'list' ? 'on' : ''} onClick={() => setQ({ view: '' })}>{t('rj.viewList')}</button>
          <button role="tab" aria-selected={view === 'pipeline'} className={view === 'pipeline' ? 'on' : ''} onClick={() => setQ({ view: 'pipeline' })}>{t('rj.viewBoard')}</button>
        </div>
        {view === 'list' && <div className="seg" role="tablist" aria-label={t('rj.statusPick')}>
          {STATUSES.map(s => <button key={s} role="tab" aria-selected={status === s} className={status === s ? 'on' : ''} onClick={() => setQ({ status: s === 'open' ? '' : s })}>
            {t('rj.status.' + s)}{tally[s] != null ? ` ${tally[s]}` : ''}</button>)}
        </div>}
      </div>

      {view === 'pipeline' ? <AllBoard me={me} /> : <>
        {err && <ErrorState err={err} onRetry={reload} />}
        {!data && !err && <><SkelCard /><SkelCard /><SkelCard /></>}
        {data && data.items.length === 0 && (status === 'open'
          ? <Empty title={t('rj.empty.open')} body={t('rj.empty.openBody')} action={can && <Link className="btn" href="/r/jobs/new">{t('rj.postFirst')}</Link>} />
          : <Empty title={t('rj.empty.' + status)} body={t('rj.empty.' + status + 'Body')} />)}
        {data && data.items.length > 0 && <div className="pj-jobs">{data.items.map(j => <JobCard key={j.id} job={j} onMenu={acts.menu} />)}</div>}
      </>}
      <UpdateSheet open={upd} onClose={() => setUpd(false)} onDone={() => setUpd(false)} />
      {acts.ui}
    </div>
  )
}

export default function Page() { return <Suspense><Jobs /></Suspense> }
