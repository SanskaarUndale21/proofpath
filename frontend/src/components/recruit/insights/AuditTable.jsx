'use client'
// Audit log viewer: every logged action of the org, newest first. Filters by kind (stage moves, reveals, overrides,
// data, team, job), person, job, applicant alias and free text; CSV export with the same filters. Read only.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon, Empty } from '@/components/ui'
import { useLoad, ErrorState, FilterBar } from '@/components/recruit/kit'
import { insights, downloadAuditCsv } from '@/lib/api_insights'
import { Loading } from './parts'

const KINDS = ['all', 'stage', 'reveal', 'override', 'data', 'team', 'job']

export function actionText(t, it) {
  const d = it.detail || {}
  const st = s => (s ? t('r.stage.' + s) : '-')
  const rs = r => (r ? (t.has('r.reason.' + r) ? t('r.reason.' + r) : r) : '')
  switch (it.action) {
    case 'app.stage': return t(d.reason_code ? 'ri.a.stageR' : 'ri.a.stage', { f: st(d.from), to: st(d.to), r: rs(d.reason_code) }) + (d.by === 'system' ? ' ' + t('ri.a.bySys') : '')
    case 'app.reveal': return t('ri.a.reveal', { r: rs(d.reason_code) })
    case 'app.override': return t('ri.a.override', { tg: d.target || '', f: d.from ?? '-', to: d.to ?? '-' })
    case 'data.delete': return d.scope === 'closed_job' ? t('ri.a.purgeJob', { n: d.apps ?? 0, m: d.messages ?? 0 }) : t('ri.a.erase')
    case 'data.access': return t('ri.a.access')
    case 'data.request': return t('ri.a.request')
    default: return t.has('ri.a.' + it.action) ? t('ri.a.' + it.action) : it.action
  }
}

export default function AuditTable({ jobId, from, to }) {
  const t = useT()
  const [kind, setKind] = useState('all'), [actor, setActor] = useState(''), [app, setApp] = useState(''), [q, setQ] = useState('')
  const [page, setPage] = useState(1), [items, setItems] = useState([]), [busy, setBusy] = useState(false), [err2, setErr2] = useState('')
  const [qd, setQd] = useState({ app: '', q: '' })
  useEffect(() => { const h = setTimeout(() => setQd({ app: app.trim(), q: q.trim() }), 350); return () => clearTimeout(h) }, [app, q])
  const f = { job_id: jobId, from, to, kind: kind === 'all' ? '' : kind, actor, app: qd.app, q: qd.q }
  const key = JSON.stringify(f)
  const { data, err, loading, reload } = useLoad(() => insights.audit({ ...f, page: 1, size: 50 }), [key])
  useEffect(() => { if (data) { setItems(data.items); setPage(1) } }, [data])

  async function more() {
    setBusy(true)
    try { const r = await insights.audit({ ...f, page: page + 1, size: 50 }); setItems(x => [...x, ...r.items]); setPage(page + 1) }
    catch (e) { setErr2(e.message) } finally { setBusy(false) }
  }
  async function csv() {
    setErr2('')
    try { await downloadAuditCsv(f) } catch (e) { setErr2(e.message) }
  }
  if (err) return <ErrorState err={err} onRetry={reload} />
  const fc = data?.facets
  return (
    <>
      <div className="pi-dims" role="tablist" aria-label={t('ri.au.kinds')}>
        {KINDS.map(k => <button key={k} role="tab" aria-selected={kind === k} className={'rx-pill' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>{t('ri.au.k.' + k)}</button>)}
      </div>
      <FilterBar>
        <select value={actor} onChange={e => setActor(e.target.value)} aria-label={t('ri.au.who')}>
          <option value="">{t('ri.au.anyone')}</option>
          {(fc?.actors || []).map(a => <option key={a.id} value={a.id}>{a.id === 'system' ? t('ri.au.system') : a.name}</option>)}
        </select>
        <input value={app} onChange={e => setApp(e.target.value)} placeholder={t('ri.au.alias')} aria-label={t('ri.au.alias')} style={{ maxWidth: 150 }} />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('ri.au.search')} aria-label={t('ri.au.search')} style={{ maxWidth: 200 }} />
        <button className="btn ghost sm" onClick={csv}><Icon n="download" size={16} /> {t('ri.au.csv')}</button>
      </FilterBar>
      {err2 && <div className="note bad-t">{err2}</div>}
      {loading && !data ? <Loading /> : !items.length ? <Empty title={t('ri.au.empty')} body={t('ri.au.emptyBody')} /> : <>
        <p className="pi-sub" role="status">{t('ri.au.count', { n: data.total })}</p>
        <ol className="pi-audit">
          {items.map(it => (
            <li key={it.id} className={'pi-au' + (it.override ? ' ov' : '') + (it.action === 'app.reveal' ? ' rv' : '')}>
              <time className="pi-au-t" dateTime={it.at}>{t.dateTime(it.at)}</time>
              <div className="pi-au-b">
                <div><b>{it.detail?.by === 'learner' ? t('ri.au.candidate') : it.actor_id === 'system' ? t('ri.au.system') : it.actor}</b> <span>{actionText(t, it)}</span>
                  {it.override && <span className="pi-st bad">{t('ri.au.override')}</span>}
                  {it.action === 'app.reveal' && <span className="pi-st mk">{t('ri.au.reveal')}</span>}</div>
                <div className="pi-sub">
                  {it.subject && (it.app_id ? <Link href={`/r/applicant?id=${it.app_id}`}>{it.subject}</Link> : <span>{it.subject}</span>)}
                  {it.job_title && <span> · {it.job_title}</span>}
                  {it.detail?.note ? <span> · {t('ri.au.note', { n: it.detail.note })}</span> : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
        {items.length < data.total && <button className="btn ghost" disabled={busy} onClick={more}>{t('ri.au.more', { n: data.total - items.length })}</button>}
      </>}
      <p className="pi-sub" style={{ marginTop: 10 }}>{t('ri.au.readOnly')}</p>
    </>
  )
}
