'use client'
// Share your proof: turn the public page on or off, pick its link and what it shows, copy the link, add the credential
// to LinkedIn and download a PDF certificate with a QR code.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { shareApi } from '@/lib/api_trust'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { Toggle } from '@/components/trust/parts'
import ProfileCard from '@/components/trust/ProfileCard'
import { downloadCertificate } from '@/components/trust/certPdf'
import '@/components/trust/trust.css'

const FIELDS = ['name', 'role', 'skills', 'evidence', 'credential']

export default function SharePage() {
  const t = useT()
  const { toast } = useUI()
  const [d, setD] = useState(null), [f, setF] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [pdfBusy, setPdfBusy] = useState(false)
  const take = r => { setD(r); setF({ slug: r.settings.slug, headline: r.settings.headline, show: r.settings.show }) }
  useEffect(() => { shareApi.me().then(take).catch(e => setErr(e.message)) }, [])
  if (!d) return <div className="tx-wrap">{err ? <p className="tx-err">{t.p(err)}</p> : <><SkelCard /><SkelCard /></>}</div>
  const s = d.settings, p = d.preview
  async function save(extra = {}) {
    setBusy(true); setErr('')
    try { take(await shareApi.save({ ...f, ...extra })); toast(t('tr.sh.saved')) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function copy() { try { await navigator.clipboard.writeText(s.url); toast(t('tr.sh.copied')) } catch { /* clipboard blocked */ } }
  async function pdf() { setPdfBusy(true); try { await downloadCertificate(p, t, `proofpath-${s.slug}.pdf`) } finally { setPdfBusy(false) } }
  return (
    <div className="tx-wrap">
      <Link href="/l/me" className="tx-back"><Icon n="back" size={16} /> {t('tr.np.back')}</Link>
      <h1>{t('tr.sh.title')}</h1>
      <p className="muted">{t('tr.sh.sub')}</p>
      <div className="tx-side">
        <div>
          <section className="tx-sec">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className={'tx-tag ' + (s.enabled ? 'ok' : '')}>{t(s.enabled ? 'tr.sh.on' : 'tr.sh.off')}</span>
              <button className={'btn sm' + (s.enabled ? ' ghost' : '')} disabled={busy} onClick={() => save({ enabled: !s.enabled })}>
                {t(s.enabled ? 'tr.sh.turnOff' : 'tr.sh.turnOn')}</button>
            </div>
            <label className="tx-l">{t('tr.sh.link')}</label>
            <div className="tx-link"><span>{s.url}</span>
              <button className="btn ghost sm" onClick={copy}><Icon n="share" size={15} /> {t('tr.sh.copy')}</button></div>
            <div className="tx-field">
              <label htmlFor="sh-slug">{t('tr.sh.slug')}</label>
              <input id="sh-slug" value={f.slug} maxLength={30} onChange={e => setF({ ...f, slug: e.target.value.toLowerCase() })} />
            </div>
            <div className="tx-field">
              <label htmlFor="sh-head">{t('tr.sh.headline')}</label>
              <input id="sh-head" value={f.headline} maxLength={120} placeholder={t('tr.sh.headPh')} onChange={e => setF({ ...f, headline: e.target.value })} />
            </div>
          </section>
          <section className="tx-sec">
            <h2>{t('tr.sh.show')}</h2>
            {FIELDS.map(k => <Toggle key={k} checked={f.show[k]} title={t('tr.sh.f.' + k)}
              onChange={v => setF({ ...f, show: { ...f.show, [k]: v } })} />)}
            <p className="tx-hint" style={{ marginTop: 10 }}><Icon n="lock" size={13} /> {t('tr.sh.never')}</p>
          </section>
          {err && <p className="tx-err" role="alert">{t.p(err)}</p>}
          <div className="tx-actions">
            <button className="btn" disabled={busy} onClick={() => save()}>{t('tr.sh.save')}</button>
            {s.enabled && <a className="btn ghost" href={'/p/' + s.slug} target="_blank" rel="noreferrer">{t('tr.sh.open')}</a>}
          </div>
        </div>
        <div>
          <h2 style={{ fontSize: 16, margin: '14px 0 8px' }}>{t('tr.sh.preview')}</h2>
          {!s.enabled && <p className="tx-hint" style={{ marginTop: -4, marginBottom: 8 }}>{t('tr.sh.previewOff')}</p>}
          {p?.skills?.length || p?.credential ? <ProfileCard p={p} h="h2" /> :
            <Empty title={t('tr.sh.noCred')} action={<Link className="btn" href="/l/prove">{t('tr.sh.prove')}</Link>} />}
          {p?.credential && (
            <div className="tx-actions">
              <button className="btn ghost" onClick={pdf} disabled={pdfBusy}><Icon n="download" size={16} /> {pdfBusy ? t('tr.pdf.making') : t('tr.sh.pdf')}</button>
              {p.linkedin && <a className="btn ghost" href={p.linkedin} target="_blank" rel="noreferrer" title={t('tr.sh.liHint')}><Icon n="award" size={16} /> {t('tr.sh.linkedin')}</a>}
            </div>
          )}
          {p?.linkedin && <p className="tx-hint">{t('tr.sh.liHint')}</p>}
        </div>
      </div>
    </div>
  )
}
