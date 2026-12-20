'use client'
// User lookup. Opening a user is written to the admin audit log. No PINs, tokens or answers are ever shown.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { SkelCard, useUI } from '@/components/ui'
import { Drawer, useLoad, ErrorState } from '@/components/recruit/kit'
import { admin } from '@/lib/api_ops'

function Detail({ id, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const { data: u, err, reload } = useLoad(() => admin.user(id), [id])
  const [busy, setBusy] = useState(false)
  if (err) return <ErrorState err={err} onRetry={reload} />
  if (!u) return <SkelCard />
  async function signout() {
    setBusy(true)
    try { const r = await admin.signout(id); toast(t('op.u.endedT', { n: r.ended })); reload(); onDone() } catch (e) { toast(t.p(e.message)) } finally { setBusy(false) }
  }
  return (
    <div className="op-edit">
      <div className="op-pills"><span className="op-tag">{t('op.role.' + u.role)}</span><span className="op-tag op-mono">{u.id}</span></div>
      <div className="op-kv">
        <div><span>{t('op.u.handle')}</span><b>@{u.handle}</b></div>
        <div><span>{t('op.u.joined')}</span><b style={{ fontSize: 15 }}>{t.date(u.created_at)}</b></div>
        {u.org && <div><span>{t('op.u.org')}</span><b style={{ fontSize: 15 }}>{u.org}</b></div>}
        {u.team && <div><span>{t('op.u.team')}</span><b style={{ fontSize: 15 }}>{u.team.role}, {u.team.org}</b></div>}
        {Object.entries(u.stats).map(([k, n]) => <div key={k}><span>{t('op.u.s.' + k)}</span><b>{t.num(n)}</b></div>)}
      </div>
      <div className="op-actions"><button className="btn ghost sm" disabled={busy || !u.stats.sessions} onClick={signout}>{t('op.u.signout')}</button></div>
      <h3 style={{ margin: '8px 0 0', fontSize: 15 }}>{t('op.u.history')}</h3>
      {!u.history.length ? <p className="op-sub">{t('op.u.noHistory')}</p> :
        <ul className="op-checks">{u.history.map(h => <li key={h.id}><span className="op-sub">{t.dateTime(h.at)}</span> {h.action} @{h.admin}</li>)}</ul>}
    </div>
  )
}

export default function AdminUsers() {
  const t = useT()
  const [q, setQ] = useState(''), [qq, setQq] = useState('')
  const [role, setRole] = useState('')
  const [open, setOpen] = useState(null)
  useEffect(() => { const h = setTimeout(() => setQq(q), 300); return () => clearTimeout(h) }, [q])
  const { data, err, reload } = useLoad(() => admin.users({ q: qq, role }), [qq, role])
  return (
    <div>
      <div className="op-head"><div><h1>{t('op.u.title')}</h1><p className="op-sub">{t('op.u.sub')}</p></div></div>
      <div className="op-tools">
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('op.u.search')} aria-label={t('op.u.search')} />
        <select value={role} onChange={e => setRole(e.target.value)} aria-label={t('op.u.role')}>
          {['', 'learner', 'recruiter', 'admin'].map(r => <option key={r} value={r}>{r ? t('op.role.' + r) : t('op.u.anyRole')}</option>)}
        </select>
      </div>
      {err ? <ErrorState err={err} onRetry={reload} /> : !data ? <SkelCard /> : !data.items.length ? <div className="op-empty">{t('op.u.none')}</div> :
        <div className="op-scroll"><table className="op-table">
          <thead><tr><th>{t('op.u.handle')}</th><th>{t('op.u.role')}</th><th>{t('op.u.org')}</th><th>{t('op.u.joined')}</th></tr></thead>
          <tbody>{data.items.map(u => (
            <tr key={u.id} className="click" tabIndex={0} onClick={() => setOpen(u)} onKeyDown={e => e.key === 'Enter' && setOpen(u)}>
              <td>@{u.handle}</td><td>{t('op.role.' + u.role)}</td><td>{u.org || u.learner_id || '-'}</td><td>{t.date(u.created_at)}</td>
            </tr>))}</tbody>
        </table></div>}
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? '@' + open.handle : ''}>
        {open && <Detail id={open.id} onDone={reload} />}
      </Drawer>
    </div>
  )
}
