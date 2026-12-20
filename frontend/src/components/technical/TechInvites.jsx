'use client'
// Technical round invites from employers, as cards (learner Home). Renders nothing when there are none.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { tech } from '@/lib/api_tech'

export default function TechInvites() {
  const t = useT()
  const [items, setItems] = useState([])
  useEffect(() => { tech.mine().then(r => setItems(r.invites || [])).catch(() => {}) }, [])
  return items.map(i => (
    <div key={i.id} className="hm-invite">
      <b>{t('tx.home.invited', { org: i.job?.org || '', title: i.job?.title || '' })}</b>
      <span style={{ fontSize: 14 }}>{t(i.status === 'invited' ? 'tx.home.note' : 'tx.home.resume')}</span>
      <Link className="btn" href={`/l/technical?round=${i.id}`}><Icon n="code" size={18} /> {t('ma.act.start_technical')}</Link>
    </div>
  ))
}
