'use client'
// Applicants tab: every applicant of a job in one table, ranked by proof. Filters live in the URL so a filtered view
// can be shared and survives a reload. Keywords are shown in grey for contrast only; they never change the order.
// Props: { jobId, job (skills), filters, setFilters(patch), selected:Set, onSelect(app,on), onSelectMany(apps,on), onItems(items), stamp }
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { SkelCard } from '@/components/ui'
import { DataTable, ErrorState, StageBadge, useLoad } from '@/components/recruit/kit'
import { jobsApi, ORDER } from '@/lib/api_jobs'
import { DaysChip, ProofMeter, TrustPill, WhoName } from './AppCard'
import './pipeline.css'

export const LIST_KEYS = ['stage', 'rec', 'skill', 'trust_min', 'iv', 'flags', 'source', 'q', 'sort', 'page']

export default function AppTable({ jobId, job, filters, setFilters, selected, onSelect, onSelectMany, onItems, stamp }) {
  const t = useT(), router = useRouter()
  const f = filters
  const { data, err, loading, reload } = useLoad(() => jobsApi.apps(jobId, { ...f, size: 50 }), [jobId, JSON.stringify(f), stamp])
  useEffect(() => { if (data) onItems?.(data.items) }, [data, onItems])
  const items = data?.items || []
  const [sid, slv] = (f.skill || '').split(':')
  const anyFilter = LIST_KEYS.some(k => k !== 'sort' && k !== 'page' && f[k])
  const allSel = items.length > 0 && items.every(a => selected.has(a.id))
  const pages = data ? Math.max(1, Math.ceil(data.total / 50)) : 1
  const page = Number(f.page || 1)

  const cols = [
    { key: 'sel', label: <input type="checkbox" className="pj-check" checked={allSel} onChange={e => onSelectMany(items, e.target.checked)} aria-label={t('rj.list.selectAll')} />,
      width: '30px', render: a => <input type="checkbox" className="pj-check" checked={selected.has(a.id)} onClick={e => e.stopPropagation()}
        onChange={e => onSelect(a, e.target.checked)} aria-label={t('rj.card.select', { who: a.alias })} /> },
    { key: 'rank', label: '#', width: '44px', render: a => <span className="pj-rank">{f.sort === 'keyword' ? a.keyword_rank : a.proof_rank}
      <small>{f.sort === 'keyword' ? t('rj.list.proofN', { n: a.proof_rank }) : t('rj.list.kwN', { n: a.keyword_rank })}</small></span> },
    { key: 'who', label: t('rj.list.candidate'), width: 'minmax(130px,1.4fr)', render: a => <span style={{ display: 'grid', minWidth: 0 }}>
      <WhoName app={a} /><span className={'pj-rec ' + (a.recommendation || '')}>{t('rj.rec.' + (a.recommendation || 'not_yet'))}</span></span> },
    { key: 'stage', label: t('rj.list.stage'), width: '108px', render: a => <StageBadge stage={a.stage} /> },
    { key: 'proof', label: t('rj.list.proof'), width: '76px', render: a => <span className="pj-cellnum" style={{ display: 'grid', gap: 3 }}><span><b>{a.proof ?? '-'}</b><small>/100</small></span><ProofMeter v={a.proof} /></span> },
    { key: 'trust', label: t('rj.list.trust'), width: '84px', render: a => <TrustPill trust={a.trust} /> },
    { key: 'skills', label: t('rj.list.skills'), width: '62px', render: a => <span className="pj-cellnum"><b>{a.skills_met}</b><small>/{a.skills_total}</small></span> },
    { key: 'must', label: t('rj.list.must'), width: '62px', render: a => a.must_total ? <span className={'pj-must' + (a.must_met === a.must_total ? ' ok' : '')}>{a.must_met}/{a.must_total}</span> : <span className="pj-grey">-</span> },
    { key: 'proj', label: t('rj.list.project'), width: '86px', render: a => a.project_band ? <span className={'pj-band ' + a.project_band}>{t('rj.band.' + a.project_band)}</span> : <span className="pj-grey">{t('rj.list.none')}</span> },
    { key: 'iv', label: t('rj.list.interview'), width: '80px', render: a => a.interview?.done ? <span className="pj-cellnum"><b>{a.interview.score}</b><small>/100</small>
      {a.interview.risk !== 'clear' && <span className="pj-must" style={{ display: 'block' }}>{t('rj.risk.' + a.interview.risk)}</span>}</span>
      : <span className="pj-grey">{a.interview?.invited ? t('rj.card.ivWaitShort') : t('rj.list.notTaken')}</span> },
    { key: 'kw', label: <span title={t('rj.list.kwTip')}>{t('rj.list.keywords')}</span>, width: '72px', render: a => <span className="pj-grey" title={t('rj.list.kwTip')}>{a.keyword ?? 0}%</span> },
    { key: 'at', label: t('rj.list.applied'), width: '86px', render: a => <span style={{ fontSize: 13 }}>{t.date(a.applied_at, { year: undefined })}</span> },
    { key: 'days', label: t('rj.list.days'), width: '70px', render: a => <DaysChip d={a.days_in_stage} stage={a.stage} /> },
    { key: 'src', label: t('rj.list.source'), width: '64px', render: a => <span style={{ fontSize: 12.5 }}>{t('rj.src.' + (a.source || 'feed').split(':')[0])}</span> },
  ]

  return (
    <>
      <div className="pj-filters" role="search">
        <input type="search" value={f.q || ''} onChange={e => setFilters({ q: e.target.value, page: '' })} placeholder={t('rj.list.searchPh')} aria-label={t('rj.list.searchPh')} />
        <select value={f.stage || ''} onChange={e => setFilters({ stage: e.target.value, page: '' })} aria-label={t('rj.list.stage')}>
          <option value="">{t('rj.list.allStages')}</option>
          {ORDER.map(s => <option key={s} value={s}>{t('r.stage.' + s)}</option>)}
        </select>
        <select value={f.rec || ''} onChange={e => setFilters({ rec: e.target.value, page: '' })} aria-label={t('rj.list.rec')}>
          <option value="">{t('rj.list.anyRec')}</option>
          {['shortlist', 'review', 'not_yet'].map(r => <option key={r} value={r}>{t('rj.rec.' + r)}</option>)}
        </select>
        <select value={sid || ''} onChange={e => setFilters({ skill: e.target.value ? `${e.target.value}:${slv || 2}` : '', page: '' })} aria-label={t('rj.list.skill')}>
          <option value="">{t('rj.list.anySkill')}</option>
          {(job?.skills || []).map(s => <option key={s.skill_id} value={s.skill_id}>{s.name}</option>)}
        </select>
        {sid && <select value={slv || '2'} onChange={e => setFilters({ skill: `${sid}:${e.target.value}`, page: '' })} aria-label={t('rj.list.level')}>
          {[1, 2, 3, 4].map(l => <option key={l} value={l}>{t('rj.list.levelUp', { n: l })}</option>)}
        </select>}
        <select value={f.trust_min || ''} onChange={e => setFilters({ trust_min: e.target.value, page: '' })} aria-label={t('rj.list.trust')}>
          <option value="">{t('rj.list.anyTrust')}</option>
          {[50, 75, 90].map(n => <option key={n} value={n}>{t('rj.list.trustUp', { n })}</option>)}
        </select>
        <select value={f.iv || ''} onChange={e => setFilters({ iv: e.target.value, page: '' })} aria-label={t('rj.list.interview')}>
          <option value="">{t('rj.list.anyIv')}</option>
          <option value="done">{t('rj.list.ivDone')}</option><option value="not_done">{t('rj.list.ivNot')}</option>
        </select>
        <select value={f.flags || ''} onChange={e => setFilters({ flags: e.target.value, page: '' })} aria-label={t('rj.list.flags')}>
          <option value="">{t('rj.list.anyFlags')}</option>
          <option value="open">{t('rj.list.flagsOpen')}</option><option value="none">{t('rj.list.flagsNone')}</option>
        </select>
        <select value={f.source || ''} onChange={e => setFilters({ source: e.target.value, page: '' })} aria-label={t('rj.list.source')}>
          <option value="">{t('rj.list.anySource')}</option>
          {['feed', 'invite', 'pool', 'drive'].map(s => <option key={s} value={s}>{t('rj.src.' + s)}</option>)}
        </select>
        {anyFilter && <button className="btn ghost sm pj-clear" onClick={() => setFilters(Object.fromEntries(LIST_KEYS.filter(k => k !== 'sort').map(k => [k, ''])))}>{t('rj.list.clear')}</button>}
      </div>
      {loading && !data && <><SkelCard /><SkelCard /></>}
      {err && <ErrorState err={err} onRetry={reload} />}
      {data && <>
        <p className="pj-count" aria-live="polite">{t('rj.list.count', { n: data.total })}{f.sort === 'keyword' ? ' ' + t('rj.list.kwOrder') : ''}</p>
        <div className="pj-tablewrap">
          <DataTable cols={cols} rows={items} onRow={a => router.push(`/r/applicant?id=${a.id}`)}
            empty={anyFilter ? t('rj.list.noMatch') : t('rj.list.empty')} />
        </div>
        {pages > 1 && <div className="pj-pager">
          <button className="btn ghost sm" disabled={page <= 1} onClick={() => setFilters({ page: String(page - 1) })}>{t('rj.list.prev')}</button>
          <span>{t('rj.list.page', { p: page, n: pages })}</span>
          <button className="btn ghost sm" disabled={page >= pages} onClick={() => setFilters({ page: String(page + 1) })}>{t('rj.list.next')}</button>
        </div>}
      </>}
    </>
  )
}
