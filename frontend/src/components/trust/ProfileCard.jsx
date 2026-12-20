'use client'
// The public profile card: name or anonymous, target job, proven skills with how each was proven, and the signed
// credential with its verify code and QR. Used on /p/{handle} and as the preview on /l/me/share.
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './trust.css'

function Level({ n }) {
  const t = useT()
  return <span className="pf-lv" aria-label={t('tr.pf.level.' + n)}>{[1, 2, 3, 4].map(i => <i key={i} className={i <= n ? 'on' : ''} />)} {t('tr.pf.level.' + n)}</span>
}

export default function ProfileCard({ p, h = 'h1' }) {
  const t = useT()
  const [qr, setQr] = useState('')
  const cr = p?.credential
  useEffect(() => {
    if (cr?.verify_url) QRCode.toDataURL(cr.verify_url, { margin: 1, width: 220, color: { dark: '#17191C', light: '#FFFFFF' } }).then(setQr).catch(() => {})
  }, [cr?.verify_url])
  if (!p) return null
  const H = h
  return (
    <article className="pf-card">
      <div className="pf-top">
        <span className="pf-seal" aria-hidden="true"><Icon n="shield" size={22} /></span>
        <div style={{ minWidth: 0 }}>
          <H>{p.name || t('tr.pf.anon')}</H>
          {p.role && <p>{t('tr.pf.for', { r: p.role })}</p>}
          {p.headline && <p>{p.headline}</p>}
        </div>
      </div>
      <div className="pf-body" style={cr ? undefined : { gridTemplateColumns: '1fr' }}>
        <div className="pf-skills">
          <h3>{t('tr.pf.skills')}</h3>
          {!p.skills?.length && <p className="muted">{t('tr.pf.none')}</p>}
          {(p.skills || []).map(s => (
            <div className="pf-skill" key={s.skill_id}>
              <div className="row1"><b>{t.p(s.skill)}</b><Level n={s.level} /></div>
              {s.evidence?.length > 0 && <div className="pf-ev">{t('tr.pf.by')}: {s.evidence.map(e => <span key={e.label}>{t.p(e.label)}</span>)}</div>}
            </div>
          ))}
        </div>
        {cr && (
          <aside className="pf-cred">
            <h3>{t('tr.pf.cred')}</h3>
            <span className={'tx-tag ' + (cr.valid ? 'ok' : 'bad')}>{t(cr.valid ? 'tr.pf.valid' : 'tr.pf.invalid')}</span>
            {qr && <img src={qr} alt={t('tr.pf.scan')} width={180} height={180} />}
            <div className="pf-code" aria-label={t('tr.pf.code')}>{String(cr.code).replace(/(\d{3})(?=\d)/g, '$1 ')}</div>
            <dl>
              <dt>{t('tr.pf.issued', { d: '' }).trim()}</dt><dd>{t.date(cr.issued)}</dd>
              <dt>{t('tr.pf.until', { d: '' }).trim()}</dt><dd>{t.date(cr.valid_until)}</dd>
            </dl>
            {cr.role_fit?.required > 0 && <p className="note" style={{ margin: '4px 0 8px' }}>{t('tr.pf.fit', { m: cr.role_fit.met, n: cr.role_fit.required })}</p>}
            <a className="btn ghost sm block" href={cr.verify_url}>{t('tr.pf.verify')}</a>
          </aside>
        )}
      </div>
    </article>
  )
}
