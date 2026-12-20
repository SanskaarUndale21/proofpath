'use client'
// Job workspace: /r/job?id=&tab=pipeline|list|compare|insights|settings
// One place per job: the board (drag or "Move to"), the full applicant list with filters, compare, insights and the
// job's settings. Every card opens the applicant; every move goes through the state machine on the server.
import { Fragment, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Empty, Icon, SkelCard } from '@/components/ui'
import { ErrorState, PageHead, StatTile, SubTabs, useLoad } from '@/components/recruit/kit'
import { useHireMe } from '@/lib/api_hire'
import { jobsApi } from '@/lib/api_jobs'
import { JobStatus, placeText } from '@/components/recruit/jobs/JobCard'
import { FindTalentLink, useJobActions } from '@/components/recruit/jobs/CloseDialog'
import Board from '@/components/recruit/pipeline/Board'
import AppTable, { LIST_KEYS } from '@/components/recruit/pipeline/AppTable'
import BulkBar from '@/components/recruit/pipeline/BulkBar'
import { useMove } from '@/components/recruit/pipeline/MoveMenu'
import CompareView from '@/components/recruit/compare/CompareView'
import JobInsights from '@/components/recruit/insights/JobInsights'
import '@/components/recruit/pipeline/pipeline.css'
import '@/components/recruit/jobs/jobs.css'

const TABS = ['pipeline', 'list', 'compare', 'insights', 'settings']

function Settings({ job, can }) {
  const t = useT()
  const total = job.skills.reduce((a, s) => a + (s.weight || 3), 0) || 1
  return (
    <div className="pj-set">
      <div className="card">
        <h3>{t('rj.set.skills')}</h3>
        <div className="pj-sktable">
          {job.skills.map(s => <div key={s.skill_id} className="pj-skr"><span><b>{s.name}</b>{s.must && <span className="pj-must"> {t('rj.b.must')}</span>}</span>
            <span>{t('rj.set.level', { n: s.min_level })}</span><span className="pj-count">{t('rj.set.share', { n: Math.round(100 * (s.weight || 3) / total) })}</span></div>)}
        </div>
        <p className="note">{t('rj.b.mustRule')}</p>
      </div>
      <div className="card">
        <h3>{t('rj.set.scoring')}</h3>
        <dl className="pj-kv">
          {['skills', 'projects', 'certificates', 'interview'].map(k => <Fragment key={k}><dt>{t('rj.w.' + k)}</dt><dd>{job.weights[k]}%</dd></Fragment>)}
          <dt>{t('rj.pf.ai')}</dt><dd>{job.proof.ai_interview ? t('rj.pf.on') : t('rj.pf.off')} ({(job.proof.langs || []).map(l => t('rj.lang.' + l)).join(', ')})</dd>
          <dt>{t('rj.pf.project')}</dt><dd>{t('rj.pf.' + (job.proof.project || 'optional'))}</dd>
          <dt>{t('rj.pf.cert')}</dt><dd>{t('rj.pf.' + (job.proof.certificate || 'optional'))}</dd>
          <dt>{t('rj.pf.blind')}</dt><dd>{t('rj.pf.lockedOn')}</dd>
        </dl>
      </div>
      <div className="card">
        <h3>{t('rj.set.rules')}</h3>
        <dl className="pj-kv">
          <dt>{t('rj.ko.title')}</dt><dd>{job.knockouts.length ? job.knockouts.map(k => <div key={k.id}>{k.q}{k.type === 'date' && k.must ? ` (${t.date(k.must)})` : ''}</div>) : t('rj.b.none')}</dd>
          <dt>{t('rj.px.title')}</dt><dd>{job.proxies.length ? '' : t('rj.px.noneOn')}</dd>
        </dl>
        {job.proxies.map(p => <div key={p.key} className="pj-px"><b>{t('rj.px.k.' + p.key)}</b>: {Array.isArray(p.value) ? p.value.join(', ') : String(p.value)}
          <div>{t('rj.set.pxWhy', { r: p.reason })}</div>
          <div className="pj-count">{t('rj.px.kept', { who: p.ack_name || '', d: t.date(p.ack_at) })}{p.impact?.estimable ? '. ' + t('rj.px.removes', { n: p.impact.removed, m: p.impact.of }) : ''}</div></div>)}
      </div>
      <div className="card">
        <h3>{t('rj.set.team')}</h3>
        <dl className="pj-kv">
          {(job.team || []).map(m => <Fragment key={m.user_id}><dt>{m.name || '-'}</dt><dd>{t('rj.set.role.' + (m.role || 'member'))}{m.team_role ? ', ' + t('rj.set.trole.' + m.team_role) : ''}</dd></Fragment>)}
          <dt>{t('rj.set.openings')}</dt><dd>{job.openings}</dd>
          <dt>{t('rj.set.sla')}</dt><dd>{['applied', 'review', 'interview', 'shortlisted', 'panel', 'offer'].map(s => `${t('r.stage.' + s)} ${job.sla?.[s] ?? '-'}`).join(', ')}</dd>
        </dl>
        <p className="note">{t('rj.set.slaNote')}</p>
        {can && <Link className="btn ghost sm" href={`/r/jobs/edit?id=${job.id}`}>{t('rj.job.edit')}</Link>}
      </div>
    </div>
  )
}

function Workspace() {
  const t = useT()
  const sp = useSearchParams(), router = useRouter(), path = usePathname()
  const id = sp.get('id')
  const tab = TABS.includes(sp.get('tab')) ? sp.get('tab') : 'pipeline'
  const sort = sp.get('sort') || 'proof'
  const focus = sp.get('stage') || ''
  const me = useHireMe(true)
  const can = me ? !!me.can?.move : false
  const [stamp, setStamp] = useState(0)
  const bump = useCallback(() => setStamp(x => x + 1), [])
  const job = useLoad(() => jobsApi.get(id), [id, stamp])
  const board = useLoad(() => (tab === 'pipeline' ? jobsApi.board(id, sort) : Promise.resolve(null)), [id, sort, tab, stamp])
  const [sel, setSel] = useState(() => new Map())
  const one = useCallback((a, on) => setSel(m => { const n = new Map(m); on ? n.set(a.id, a) : n.delete(a.id); return n }), [])
  const many = useCallback((xs, on) => setSel(m => { const n = new Map(m); for (const a of xs) on ? n.set(a.id, a) : n.delete(a.id); return n }), [])
  const clear = useCallback(() => setSel(new Map()), [])
  const refreshAll = useCallback(() => { clear(); bump() }, [clear, bump])
  const mover = useMove({ onDone: refreshAll, admin: me?.can?.admin })
  const acts = useJobActions({ onChanged: refreshAll, can })

  const setQ = useCallback(p => {
    const u = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(p)) (v === '' || v == null) ? u.delete(k) : u.set(k, v)
    router.replace(path + '?' + u.toString(), { scroll: false })
  }, [sp, router, path])
  const filters = useMemo(() => Object.fromEntries(LIST_KEYS.map(k => [k, sp.get(k) || ''])), [sp])
  const setFilters = useCallback(p => setQ(p), [setQ])
  useEffect(() => { if (focus && tab === 'pipeline') document.getElementById('pj-col-' + focus)?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [focus, tab, board.data])

  if (!id) return <Empty title={t('rj.ws.noId')} action={<Link className="btn" href="/r/jobs">{t('rj.jobs')}</Link>} />
  if (job.err) return <ErrorState err={job.err} onRetry={job.reload} />
  const j = job.data
  if (!j) return <div className="rx-wide"><SkelCard /><SkelCard /><SkelCard /></div>
  const ro = j.status !== 'open'
  const st = j.stats || {}
  const ids = (sp.get('ids') || '').split(',').filter(Boolean)
  const tabs = [['pipeline', t('rj.tab.pipeline')], ['list', t('rj.tab.list'), j.applicants], ['compare', t('rj.tab.compare'), ids.length || null],
    ['insights', t('rj.tab.insights')], ['settings', t('rj.tab.settings')]]

  return (
    <div className="rx-wide">
      <Link href="/r/jobs" className="pj-back"><Icon n="back" size={16} /> {t('rj.jobs')}</Link>
      <PageHead
        title={<span className="pj-titlerow">{j.title} <JobStatus status={j.status} /></span>}
        sub={<>
          <span className="pj-needs" style={{ display: 'block' }}>{t('rj.ws.needs')} {j.skills.map((s, i) => <span key={s.skill_id}>{i > 0 && ', '}<b>{s.name} {s.min_level}+</b>{s.must && <span className="m">{t('rj.ws.mustMark')}</span>}</span>)}</span>
          <span className="pj-needs" style={{ display: 'block' }}>{[t('rj.kind.' + j.kind), placeText(t, j),
            j.deadline && t(j.deadline_passed ? 'rj.job.deadlinePast' : 'rj.job.deadline', { d: t.date(j.deadline) }), t('rj.ws.openings', { n: j.openings })].filter(Boolean).join('. ')}</span>
        </>}
        actions={<>
          {can && <Link className="btn ghost" href={`/r/jobs/edit?id=${j.id}`}><Icon n="list" size={16} /> {t('rj.job.edit')}</Link>}
          {j.status === 'open' && <button className="btn ghost" onClick={() => acts.copy(j)}><Icon n="share" size={16} /> {t('rj.ws.share')}</button>}
          {can && j.status === 'open' && <button className="btn ghost" onClick={() => acts.close(j)}><Icon n="lock" size={16} /> {t('rj.job.close')}</button>}
          {can && j.status === 'closed' && <button className="btn" onClick={() => acts.reopen(j)}><Icon n="again" size={16} /> {t('rj.job.reopen')}</button>}
          {can && j.status === 'draft' && <button className="btn" onClick={() => acts.publish(j)}><Icon n="send" size={16} /> {t('rj.job.publish')}</button>}
          {can && <button className="btn ghost" onClick={() => acts.menu(j)} aria-label={t('rj.job.menuShort')}>...</button>}
        </>} />
      <div className="pj-head-stats">
        <StatTile label={t('rj.st.applicants')} value={st.applicants ?? 0} href={`/r/job?id=${j.id}&tab=list`} />
        <StatTile label={t('rj.st.inReview')} value={st.in_review ?? 0} sub={t('rj.st.inReviewSub')} />
        <StatTile label={t('rj.st.shortlisted')} value={st.shortlisted ?? 0} />
        <StatTile label={t('rj.st.offers')} value={st.offers ?? 0} sub={st.hired ? t('rj.st.hired', { n: st.hired }) : null} />
        <StatTile label={t('rj.st.median')} value={st.median_days ?? '-'} sub={st.waiting ? t('rj.st.waiting', { n: st.waiting }) : t('rj.st.days')} tone={st.waiting ? 'bad' : undefined} />
      </div>
      {j.status === 'closed' && <div className="pj-ro" role="status"><Icon n="lock" size={16} />
        <span>{t('rj.ws.closed', { d: t.date(j.closed_at), r: j.close_reason ? t('rj.close.r.' + j.close_reason) : '' })}</span></div>}
      {j.status === 'draft' && <div className="pj-ro" role="status"><Icon n="list" size={16} /><span>{t('rj.ws.draft')}</span></div>}
      <SubTabs tabs={tabs} value={tab} onChange={k => setQ({ tab: k === 'pipeline' ? '' : k })} />

      {tab === 'pipeline' && <>
        {j.applicants === 0 ? <Empty title={t('rj.ws.noApps')} body={j.status === 'open' ? t('rj.ws.noAppsBody') : t('rj.ws.noAppsDraft')}
          action={j.status === 'open' && <span className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={() => acts.copy(j)}><Icon n="share" size={16} /> {t('rj.ws.share')}</button><FindTalentLink job={j} /></span>} />
          : <>
            <div className="pj-bar">
              <div className="pj-bar-l">
                <div className="seg" role="tablist" aria-label={t('rj.sort.label')}>
                  <button role="tab" aria-selected={sort !== 'keyword'} className={sort !== 'keyword' ? 'on' : ''} onClick={() => setQ({ sort: '' })}>{t('rj.ats.proof')}</button>
                  <button role="tab" aria-selected={sort === 'keyword'} className={sort === 'keyword' ? 'on' : ''} onClick={() => setQ({ sort: 'keyword' })}>{t('rj.ats.kw')}</button>
                </div>
                {sort !== 'keyword' && <label className="pj-sort">{t('rj.sort.label')}
                  <select value={sort} onChange={e => setQ({ sort: e.target.value === 'proof' ? '' : e.target.value })}>
                    {['proof', 'newest', 'waiting', 'trust'].map(k => <option key={k} value={k}>{t('rj.sort.' + k)}</option>)}
                  </select></label>}
              </div>
              <span className="pj-count"><Icon n="lock" size={13} /> {t('rj.ws.blind')}</span>
            </div>
            {sort === 'keyword' && <p className="pj-atsnote"><Icon n="alert" size={16} /><span>{t('rj.ats.note', { n: board.data?.flips ?? 0, m: board.data?.total ?? 0 })}</span></p>}
            {ro && <p className="pj-ro"><Icon n="lock" size={16} /> {t('rj.ws.readOnly')}</p>}
            {board.err && <ErrorState err={board.err} onRetry={board.reload} />}
            {!board.data && !board.err && <div className="pj-board" style={{ display: 'flex' }}>{[0, 1, 2, 3].map(i => <div key={i} className="pj-col"><SkelCard /></div>)}</div>}
            {board.data && <Board data={board.data} sort={sort} selected={new Set(sel.keys())} onSelect={one} onSelectMany={many} mover={mover}
              focus={focus || undefined} onFocus={s => setQ({ stage: s })} />}
          </>}
      </>}

      {tab === 'list' && <AppTable jobId={j.id} job={j} filters={filters} setFilters={setFilters} selected={new Set(sel.keys())} onSelect={one} onSelectMany={many} stamp={stamp} />}

      {tab === 'compare' && (ids.length >= 2
        ? <CompareView jobId={j.id} ids={ids} onOpen={aid => router.push(`/r/applicant?id=${aid}`)} />
        : <Empty title={t('rj.cmp.title')} body={t('rj.cmp.body')} action={<button className="btn" onClick={() => setQ({ tab: 'list' })}>{t('rj.cmp.go')}</button>} />)}

      {tab === 'insights' && <JobInsights jobId={j.id} />}

      {tab === 'settings' && <Settings job={j} can={can} />}

      {(tab === 'pipeline' || tab === 'list') && <BulkBar apps={[...sel.values()]} jobId={j.id} readOnly={ro} onClear={clear} onDone={refreshAll}
        onCompare={cids => { clear(); setQ({ tab: 'compare', ids: cids.join(',') }) }} />}
      {mover.ui}
      {acts.ui}
    </div>
  )
}

export default function Page() { return <Suspense><Workspace /></Suspense> }
