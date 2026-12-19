'use client'
// "Identity checked on device" badge for profile, proof page and recruiter views.
// Pass status (from /identity/status or recruiter.candidate) or lid to fetch it.
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Icon } from '@/components/ui'
import './identity.css'

const day = s => s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''

export default function IdentityBadge({ lid, status, detail = false }) {
  const [s, setS] = useState(status || null)
  useEffect(() => { if (!status && lid) api.idStatus(lid).then(setS).catch(() => {}) }, [lid, status])
  if (!s?.identity_checked) return null
  return (
    <span className="idbadge" title={s.note || 'Face checked on the learner\'s device. Signal only.'}>
      <Icon n="face" size={14} /> Identity checked on device
      {detail && <span className="idbadge-sub">
        {s.last_check_at ? `last check ${day(s.last_check_at)}` : ''}{s.checks ? `, ${s.checks} session ${s.checks === 1 ? 'check' : 'checks'}` : ''}
        {s.flags ? <b>, {s.flags} {s.flags === 1 ? 'flag' : 'flags'} to review</b> : ''}
      </span>}
    </span>
  )
}
