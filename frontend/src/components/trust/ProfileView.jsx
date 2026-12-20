'use client'
// /p/{handle}: a learner's shared proof. Refetches on the client if the server could not reach the API.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { shareApi } from '@/lib/api_trust'
import { Empty, Icon, SkelCard } from '@/components/ui'
import ProfileCard from './ProfileCard'
import { downloadCertificate } from './certPdf'
import './trust.css'

export default function ProfileView({ initial, refName }) {
  const t = useT()
  const [p, setP] = useState(initial), [gone, setGone] = useState(false), [busy, setBusy] = useState(false)
  useEffect(() => { if (!initial) shareApi.pub(refName).then(setP).catch(() => setGone(true)) }, [initial, refName])
  if (gone) return <div className="tx-wrap narrow" style={{ margin: '24px auto' }}><Empty title={t('tr.pf.notFound')} body={t('tr.pf.notFoundB')} /></div>
  if (!p) return <div className="tx-wrap narrow" style={{ margin: '24px auto' }}><SkelCard /><SkelCard /></div>
  async function pdf() { setBusy(true); try { await downloadCertificate(p, t, `proofpath-${p.slug}.pdf`) } finally { setBusy(false) } }
  return (
    <div className="tx-wrap narrow" style={{ margin: '16px auto 0' }}>
      <ProfileCard p={p} />
      <div className="tx-actions">
        {p.credential && <button className="btn" onClick={pdf} disabled={busy}><Icon n="download" size={17} /> {busy ? t('tr.pdf.making') : t('tr.sh.pdf')}</button>}
        {p.credential && <a className="btn ghost" href={p.credential.verify_url}><Icon n="shield" size={17} /> {t('tr.pf.verify')}</a>}
      </div>
      <div className="pf-what"><b>{t('tr.pf.what')}</b> {t('tr.pf.whatB')} <Link href="/how">{t('tr.pf.more')}</Link></div>
    </div>
  )
}
