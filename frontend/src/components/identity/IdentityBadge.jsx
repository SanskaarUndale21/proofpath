'use client'
// "Identity checked on device" badge for profile, proof page and recruiter views.
// Pass status (from /identity/status or recruiter.candidate) or lid to fetch it.
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Icon } from '@/components/ui'
import { useT } from '@/lib/i18n'
import './identity.css'

export default function IdentityBadge({ lid, status, detail = false }) {
  const t = useT()
  const day = d => (d ? t.date(d) : '')
  const [s, setS] = useState(status || null)
  useEffect(() => { if (!status && lid) api.idStatus(lid).then(setS).catch(() => {}) }, [lid, status])
  if (!s?.identity_checked) return null
  return (
    <span className="idbadge" title={s.note ? t.p(s.note) : t('id.badgeNote')}>
      <Icon n="face" size={14} /> {t('id.checked')}
      {detail && <span className="idbadge-sub">
        {s.last_check_at ? t('id.lastCheck', { date: day(s.last_check_at) }) : ''}{s.checks ? ', ' + t('id.checks', { n: s.checks }) : ''}
        {s.flags ? <b>{t('id.toReview', { n: s.flags })}</b> : ''}
      </span>}
    </span>
  )
}
