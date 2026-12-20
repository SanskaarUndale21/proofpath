'use client'
// One talent pool (package E): members as blind cards with tags and notes, filter by tag, bulk message, bulk invite to
// a job, remove; rename or delete the pool.
import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Empty, Icon, Sheet, SkelCard, useUI } from '@/components/ui'
import { ErrorState, PageHead, useLoad } from '@/components/recruit/kit'
import { talent } from '@/lib/api_talent'
import ComposeSheet from '@/components/recruit/comms/ComposeSheet'
import InviteSheet from '@/components/recruit/talent/InviteSheet'
import { TalentCard, When } from '@/components/recruit/talent/parts'
import '@/components/recruit/talent/talent.css'

function EditSheet({ open, onClose, pool, onSaved }) {
  const t = useT()
  const [name, setName] = useState(pool.name), [desc, setDesc] = useState(pool.description || ''), [err, setErr] = useState('')
  async function go() {
    try { await talent.patchPool(pool.id, { name: name.trim(), description: desc.trim() }); onSaved(); onClose() } catch (e) { setErr(e.message) }
  }
  return <Sheet open={open} onClose={onClose} title={t('rtl.pool.edit')}>
    <div className="ptl-sheet"><h2>{t('rtl.pool.edit')}</h2>
      <label className="l" htmlFor="ptl-ep-n">{t('rtl.pool.name')}</label>
      <input id="ptl-ep-n" type="text" value={name} maxLength={80} onChange={e => setName(e.target.value)} />
      <label className="l" htmlFor="ptl-ep-d">{t('rtl.pool.desc')}</label>
      <textarea id="ptl-ep-d" style={{ minHeight: 60 }} value={desc} maxLength={300} onChange={e => setDesc(e.target.value)} />
      {err && <div className="note bad-t">{err}</div>}
      <div className="sheet-actions"><button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
        <button className="btn" disabled={name.trim().length < 2} onClick={go}>{t('rtl.pool.saveBtn')}</button></div></div>
  </Sheet>
}

function Pool() {
  const t = useT(), q = useSearchParams(), router = useRouter()
  const { toast } = useUI()
  const id = q.get('id')
  const p = useLoad(() => (id ? talent.pool(id) : null), [id])
  const [sel, setSel] = useState([]), [tag, setTag] = useState(''), [inv, setInv] = useState(null), [msg, setMsg] = useState(null), [edit, setEdit] = useState(false)
  if (!id) return <div className="rx-wide"><Link href="/r/talent?tab=pools" className="rx-back"><Icon n="back" size={18} /> {t('rtl.tab.pools')}</Link>
    <Empty title={t('rs.noPool')} body={t('rs.noPoolBody')} action={<Link className="btn" href="/r/talent?tab=pools">{t('rtl.tab.pools')}</Link>} /></div>
  if (p.err) return <div className="rx-wide"><Link href="/r/talent?tab=pools" className="rx-back"><Icon n="back" size={18} /> {t('rtl.tab.pools')}</Link><ErrorState err={p.err} onRetry={p.reload} /></div>
  if (!p.data) return <div className="rx-wide"><SkelCard /><SkelCard /></div>
  const x = p.data
  const list = tag ? x.members.filter(m => m.tags.includes(tag)) : x.members
  const pick = c => setSel(s => s.includes(c.alias) ? s.filter(a => a !== c.alias) : [...s, c.alias])
  async function remove(aliases) {
    if (!window.confirm(t('rtl.pool.removeAsk', { n: aliases.length }))) return
    for (const a of aliases) await talent.removeMember(x.id, a).catch(() => {})
    toast(t('rtl.pool.removed', { n: aliases.length })); setSel([]); p.reload()
  }
  async function del() {
    if (!window.confirm(t('rtl.pool.delAsk', { s: x.name }))) return
    await talent.deletePool(x.id); router.replace('/r/talent?tab=pools')
  }
  return (
    <div className="rx-wide" style={{ paddingBottom: 80 }}>
      <Link href="/r/talent?tab=pools" className="rx-back"><Icon n="back" size={18} /> {t('rtl.tab.pools')}</Link>
      <PageHead kicker={t('rtl.pool.kicker')} title={x.name} sub={x.description}
        actions={<>
          <button className="btn sm" disabled={!x.members.length} onClick={() => setInv(x.members.map(m => m.alias))}><Icon n="send" size={16} /> {t('rtl.pool.inviteAll')}</button>
          <button className="btn sm ghost" onClick={() => setEdit(true)}>{t('rtl.pool.edit')}</button>
          <button className="btn sm ghost" onClick={del}>{t('rtl.pool.delete')}</button></>} />
      <div className="ptl-meta" style={{ marginBottom: 10 }}><span>{t('rtl.pool.members', { n: x.count })}</span><span>{t('rtl.pool.since')} <When at={x.created_at} /></span></div>
      {x.tags.length > 0 && <div className="ptl-chips" style={{ marginBottom: 12 }}>
        <button className={'ptl-chip' + (!tag ? ' on' : '')} onClick={() => setTag('')}>{t('rtl.pool.allTags')}</button>
        {x.tags.map(g => <button key={g} className={'ptl-chip' + (tag === g ? ' on' : '')} onClick={() => setTag(tag === g ? '' : g)}>#{g}</button>)}</div>}
      {x.members.length === 0 ? <Empty title={t('rtl.pool.empty')} body={t('rtl.pool.emptyBody')}
        action={<Link className="btn" href="/r/talent?tab=discover">{t('rtl.tab.discover')}</Link>} /> :
        <div className="ptl-grid">{list.map(c => <TalentCard key={c.alias} c={c} selected={sel.includes(c.alias)} onSelect={pick}
          onInvite={m => setInv([m.alias])}
          extra={<div className="ptl-panel" style={{ padding: '8px 10px', background: 'var(--s2)', border: 0 }}>
            <div className="ptl-tags">{c.tags.map(g => <span key={g} className="ptl-tag">#{g}</span>)}
              {c.from_application && <span className="ptl-tag st">{t('rtl.pool.fromApp')}</span>}</div>
            {c.note && <div style={{ fontSize: 13.5, marginTop: 4 }}>{c.note}</div>}
            <div className="note">{t('rtl.pool.addedBy', { n: c.added_by || '-' })} <When at={c.added_at} /></div>
          </div>} />)}</div>}
      {sel.length > 0 && <div className="ptl-selbar"><b>{t('rtl.d.selected', { n: sel.length })}</b>
        <button className="btn sm" onClick={() => setInv(sel)}>{t('rtl.card.invite')}</button>
        <button className="btn sm ghost" onClick={() => setMsg(sel)}>{t('rtl.pool.message')}</button>
        <button className="btn sm ghost" onClick={() => remove(sel)}>{t('rtl.pool.remove')}</button>
        <button className="btn sm ghost" onClick={() => setSel([])} aria-label={t('rtl.d.clear')}><Icon n="x" size={14} /></button></div>}
      <InviteSheet open={!!inv} onClose={() => setInv(null)} aliases={inv || []} onDone={() => p.reload()} />
      <ComposeSheet open={!!msg} onClose={() => setMsg(null)} aliases={msg || []} onSent={() => { setMsg(null); setSel([]) }} />
      {edit && <EditSheet open={edit} onClose={() => setEdit(false)} pool={x} onSaved={p.reload} />}
    </div>
  )
}

export default function PoolPage() {
  return <Suspense fallback={<SkelCard />}><Pool /></Suspense>
}
