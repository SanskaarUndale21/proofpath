'use client'
// Small "Verified company" badge on job posts from recruiter orgs an admin verified (GST or company email).
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './ops.css'

export default function VerifiedBadge() {
  const t = useT()
  return <span className="op-verified" title={t('op.vb.title')}><Icon n="shield" size={14} /> {t('op.vb.label')}</span>
}
