'use client'
// Saved searches tab: each search with its alert frequency, new match count, run now, open in Discover, delete.
// "See new matches" lists the alert hits as blind cards and marks them seen.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { ErrorState, useLoad } from '@/components/recruit/kit'
import { queryToParams, talent } from '@/lib/api_talent'
import InviteSheet from './InviteSheet'
import AddToPoolSheet from './AddToPoolSheet'
import { TalentCard, When } from './parts'
import './talent.css'

function Hits({ s, onSeen }) {
  const t = useT()
  const h = useLoad(() => talent.hits(s.id), [s.id])
  const [inv, setInv] = useState(null), [pool, setPool] = useState(null)
  useEffect(() => { if (h.data) talent.seen(s.id).then(() => onSeen?.(), () => {}) }, [h.data]) // eslint-disable-line react-hooks/exhaustive-deps
  if (h.err) return <ErrorState err={h.err} onRetry={h.reload} />
  if (!h.data) return <SkelCard />
  if (!h.data.items.length) return <p className="muted">{t('rtl.srch.noHits')}</p>
  return <>
    <div className="ptl-grid" style={{ marginTop: 10 }}>{h.data.items.map(c => <TalentCard key={c.alias} c={c}
      onInvite={x => setInv([x.alias])} onPool={x => setPool([x.alias])}
      extra={<div className="ptl-meta">{c.new && <span className="ptl-new">{t('rtl.srch.new')}</span>}<span>{t('rtl.srch.found')} <When at={c.found_at} /></span></div>} />)}</div>
    <InviteSheet open={!!inv} onClose={() => setInv(null)} aliases={inv || []} defaultJob={s.query?.job_id} onDone={() => h.reload()} />
    <AddToPoolSheet open={!!pool} onClose={() => setPool(null)} aliases={pool || []} onDone={() => h.reload()} />
  </>
}

export default function SearchList() {
  const t = useT(), params = useSearchParams()
  const { toast } = useUI()
  const l = useLoad(() => talent.searches(), [])
  const [open, setOpen] = useState(params.get('open') || null), [busy, setBusy] = useState(null)
  async function run(s) {
    setBusy(s.id)
    try { const r = await talent.runSearch(s.id); toast(t('rtl.srch.ran', { n: r.new_hits.length })); await l.reload(); if (r.new_hits.length) setOpen(s.id) }
    catch (e) { toast(e.message) } finally { setBusy(null) }
  }
  async function freq(s, f) {
    try { await talent.patchSearch(s.id, { frequency: f }); l.setData(d => ({ ...d, items: d.items.map(x => x.id === s.id ? { ...x, frequency: f } : x) })) }
    catch (e) { toast(e.message) }
  }
  async function del(s) {
    if (!window.confirm(t('rtl.srch.delAsk', { s: s.name }))) return
    try { await talent.deleteSearch(s.id); l.setData(d => ({ ...d, items: d.items.filter(x => x.id !== s.id) })) } catch (e) { toast(e.message) }
  }
  return (
    <>
      <div className="ptl-sec"><h2>{t('rtl.srch.title')}</h2>
        <Link className="btn sm ghost" href="/r/talent?tab=discover"><Icon n="search" size={16} /> {t('rtl.srch.newOne')}</Link></div>
      <p className="muted" style={{ marginTop: -4 }}>{t('rtl.srch.sub')}</p>
      {l.err && <ErrorState err={l.err} onRetry={l.reload} />}
      {l.loading && !l.data && <><SkelCard /><SkelCard /></>}
      {l.data && l.data.items.length === 0 && <Empty title={t('rtl.srch.none')} body={t('rtl.srch.noneBody')}
        action={<Link className="btn" href="/r/talent?tab=discover">{t('rtl.srch.newOne')}</Link>} />}
      {(l.data?.items || []).map(s => {
        const p = queryToParams(s.query); p.set('tab', 'discover')
        return (
          <div key={s.id} className="ptl-panel">
            <div className="ptl-row2">
              <div style={{ minWidth: 0 }}>
                <b style={{ font: '900 18px/1.2 var(--display)' }}>{s.name}</b>
                <div className="ptl-tags" style={{ marginTop: 4 }}>{s.summary.map(x => <span key={x} className="ptl-tag">{t.p(x)}</span>)}
                  {s.query?.languages?.map(x => <span key={x} className="ptl-tag dim">{t.p(x)}</span>)}
                  {s.query?.min_growth ? <span className="ptl-tag up">{t('rtl.f.grew', { n: s.query.min_growth })}</span> : null}</div>
              </div>
              {s.new_hits > 0 ? <span className="ptl-new"><Icon n="star" size={12} /> {t('rtl.srch.newN', { n: s.new_hits })}</span>
                : <span className="ptl-tag dim">{t('rtl.srch.noNew')}</span>}
            </div>
            <div className="ptl-meta" style={{ margin: '8px 0' }}>
              <span>{t('rtl.srch.hits', { n: s.hits })}</span>
              <span>{t('rtl.srch.lastRun')} {s.last_run_at ? <When at={s.last_run_at} /> : t('rtl.card.never')}</span>
              {s.by && <span>{t('rtl.srch.by', { n: s.by })}</span>}
            </div>
            <div className="row" style={{ gap: 6 }}>
              <label className="cap" htmlFor={'f' + s.id}>{t('rtl.save.freq')}</label>
              <select id={'f' + s.id} style={{ width: 'auto', margin: 0, padding: '5px 8px', fontSize: 13.5 }} value={s.frequency} onChange={e => freq(s, e.target.value)}>
                {['daily', 'weekly', 'off'].map(f => <option key={f} value={f}>{t('rtl.freq.' + f)}</option>)}
              </select>
              <button className="btn sm" onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? t('rtl.srch.hide') : t('rtl.srch.see')}</button>
              <button className="btn sm ghost" disabled={busy === s.id} onClick={() => run(s)}><Icon n="again" size={14} /> {t('rtl.srch.run')}</button>
              <Link className="btn sm ghost" href={'/r/talent?' + p.toString()}>{t('rtl.srch.open')}</Link>
              <button className="btn sm ghost" onClick={() => del(s)} aria-label={t('rtl.srch.del')}><Icon n="x" size={14} /></button>
            </div>
            {open === s.id && <Hits s={s} onSeen={() => l.setData(d => ({ ...d, items: d.items.map(x => x.id === s.id ? { ...x, new_hits: 0 } : x) }))} />}
          </div>)
      })}
    </>
  )
}
