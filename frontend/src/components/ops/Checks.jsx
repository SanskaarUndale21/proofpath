'use client'
// Org verification signals (GST format, company email domain, domain match) as ok / not ok rows.
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './ops.css'

export default function Checks({ checks }) {
  const t = useT()
  if (!checks?.length) return null
  return <ul className="op-checks">{checks.map(c => (
    <li key={c.key} className={c.ok ? 'ok' : 'no'}><Icon n={c.ok ? 'check' : 'x'} size={15} /> {t('op.chk.' + c.key)}</li>))}</ul>
}
