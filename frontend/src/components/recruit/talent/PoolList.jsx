'use client'
// Pools tab: the org's talent pools, a new pool form, and "suggested for your open jobs" (pool members who now meet
// a job's must-haves and have not applied).
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Empty, Icon, Sheet, SkelCard, useUI } from '@/components/ui'
import { ErrorState, useLoad } from '@/components/recruit/kit'
import { talent } from '@/lib/api_talent'
import InviteSheet from './InviteSheet'
import { TalentCard, When } from './parts'
import './talent.css'

export function NewPoolSheet({ open, onClose, onMade }) {
  const t = useT()
  const { toast } = useUI()
  const [name, setName] = useState(''), [desc, setDesc] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  async function go() {
    setBusy(true); setErr('')
    try { const p = await talent.newPool({ name: name.trim(), description: desc.trim() }); toast(t('rtl.pool.made')); setName(''); setDesc(''); onMade?.(p); onClose() }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('rtl.pool.newTitle')}>
      <div className="ptl-sheet">
        <h2>{t('rtl.pool.newTitle')}</h2>
        <p className="muted">{t('rtl.pool.newBody')}</p>
        <label className="l" htmlFor="ptl-np-name">{t('rtl.pool.name')}</label>
        <input id="ptl-np-name" type="text" maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder={t('rtl.pool.namePh')} />
        <label className="l" htmlFor="ptl-np-desc">{t('rtl.pool.desc')}</label>
        <textarea id="ptl-np-desc" style={{ minHeight: 60 }} maxLength={300} value={desc} onChange={e => setDesc(e.target.value)} placeholder={t('rtl.pool.descPh')} />
        {err && <div className="note bad-t" role="alert">{err}</div>}
        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
          <button className="btn" disabled={busy || name.trim().length < 2} onClick={go}>{t('rtl.pool.create')}</button>
        </div>
      </div>
    </Sheet>
  )
}

export default function PoolList() {
  const t = useT()
  const pools = useLoad(() => talent.pools(), [])
  const sug = useLoad(() => talent.suggestions(), [])
  const [mk, setMk] = useState(false), [inv, setInv] = useState(null)
  return (
    <>
      <div className="ptl-sec"><h2>{t('rtl.pools.title')}</h2>
        <button className="btn sm" onClick={() => setMk(true)}><Icon n="people" size={16} /> {t('rtl.pool.new')}</button></div>
      <p className="muted" style={{ marginTop: -4 }}>{t('rtl.pools.sub')}</p>
      {pools.err && <ErrorState err={pools.err} onRetry={pools.reload} />}
      {pools.loading && !pools.data && <div className="ptl-list"><SkelCard /><SkelCard /></div>}
      {pools.data && pools.data.items.length === 0 && <Empty title={t('rtl.pools.none')} body={t('rtl.pools.noneBody')}
        action={<button className="btn" onClick={() => setMk(true)}>{t('rtl.pool.new')}</button>} />}
      {pools.data && pools.data.items.length > 0 && <div className="ptl-list">
        {pools.data.items.map(p => (
          <Link key={p.id} href={`/r/talent/pool?id=${p.id}`} className="ptl-item">
            <div className="ptl-row2"><h3>{p.name}</h3><span className="ptl-num">{p.members}</span></div>
            {p.description && <div className="ptl-sum">{p.description}</div>}
            <div className="ptl-meta"><span>{t('rtl.pool.members', { n: p.members })}</span>
              <span>{t('rtl.pool.lastAdded')} {p.last_added ? <When at={p.last_added} /> : t('rtl.card.never')}</span></div>
          </Link>))}
      </div>}

      <div className="ptl-sec"><h2>{t('rtl.sug.title')}</h2><span>{t('rtl.sug.sub')}</span></div>
      {sug.err && <ErrorState err={sug.err} onRetry={sug.reload} />}
      {sug.data && sug.data.items.length === 0 && <Empty title={t('rtl.sug.none')} body={t('rtl.sug.noneBody')} />}
      {(sug.data?.items || []).map(s => (
        <div key={s.job.id} className="ptl-panel">
          <div className="ptl-row2"><b style={{ fontSize: 16 }}>{s.job.title}</b>
            <span className="ptl-new">{t('rtl.sug.count', { n: s.count })}</span></div>
          <div className="ptl-sum" style={{ margin: '2px 0 10px' }}>{s.rule === 'must' ? t('rtl.sug.must') : t('rtl.sug.all')}</div>
          <div className="ptl-grid">{s.members.map(c => <TalentCard key={c.alias} c={c} onInvite={x => setInv({ aliases: [x.alias], job: s.job.id })} />)}</div>
          {s.members.length > 1 && <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setInv({ aliases: s.members.map(m => m.alias), job: s.job.id })}>
            {t('rtl.sug.inviteAll', { n: s.members.length })}</button>}
        </div>))}
      <NewPoolSheet open={mk} onClose={() => setMk(false)} onMade={() => pools.reload()} />
      <InviteSheet open={!!inv} onClose={() => setInv(null)} aliases={inv?.aliases || []} defaultJob={inv?.job} onDone={() => sug.reload()} />
    </>
  )
}
