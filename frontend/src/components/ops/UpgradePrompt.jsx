'use client'
// Friendly prompt when publishing a job would go over the org's plan (backend answers 402 with code plan_limit).
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './ops.css'

export default function UpgradePrompt({ info, onClose }) {
  const t = useT()
  if (!info) return null
  return (
    <div className="op-upgrade" role="alert">
      <h3><Icon n="lock" size={18} /> {t('op.up.title')}</h3>
      <p className="op-sub" style={{ margin: 0 }}>{t('op.up.body', { plan: t('op.plan.' + (info.plan || 'free')), n: info.limit ?? 1 })}</p>
      <p className="op-sub" style={{ margin: 0 }}>{t('op.up.saved')}</p>
      <div className="row">
        <Link className="btn sm" href={info.upgrade || '/r/me/billing'}>{t('op.up.see')}</Link>
        {onClose && <button type="button" className="btn ghost sm" onClick={onClose}>{t('op.up.later')}</button>}
      </div>
    </div>
  )
}
