'use client'
// Admin audit log: every admin write and every look at a single user, newest first.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { SkelCard } from '@/components/ui'
import { useLoad, ErrorState } from '@/components/recruit/kit'
import { admin } from '@/lib/api_ops'

export default function AdminAudit() {
  const t = useT()
  const [q, setQ] = useState(''), [qq, setQq] = useState('')
  useEffect(() => { const h = setTimeout(() => setQq(q), 300); return () => clearTimeout(h) }, [q])
  const { data, err, reload } = useLoad(() => admin.audit(qq), [qq])
  return (
    <div>
      <div className="op-head"><div><h1>{t('op.l.title')}</h1><p className="op-sub">{t('op.l.sub')}</p></div></div>
      <div className="op-tools"><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('op.l.search')} aria-label={t('op.l.search')} /></div>
      {err ? <ErrorState err={err} onRetry={reload} /> : !data ? <SkelCard /> : !data.items.length ? <div className="op-empty">{t('op.l.none')}</div> :
        <div className="op-scroll"><table className="op-table">
          <thead><tr><th>{t('op.l.when')}</th><th>{t('op.l.who')}</th><th>{t('op.l.action')}</th><th>{t('op.l.target')}</th><th>{t('op.l.detail')}</th></tr></thead>
          <tbody>{data.items.map(x => (
            <tr key={x.id}><td style={{ whiteSpace: 'nowrap' }}>{t.dateTime(x.at)}</td><td>@{x.admin}</td>
              <td><span className="op-tag">{t.has('op.act.' + x.action) ? t('op.act.' + x.action) : x.action}</span></td>
              <td className="op-mono">{x.target_kind} {x.target_id}</td>
              <td className="op-sub op-mono"><span className="op-clip">{Object.keys(x.detail).length ? JSON.stringify(x.detail) : '-'}</span></td></tr>))}</tbody>
        </table></div>}
    </div>
  )
}
