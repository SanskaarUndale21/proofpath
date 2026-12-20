'use client'
// Landing hero visual: a sample credential as it appears in the register. Static, fictional data.
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useT } from '@/lib/i18n'
import Seal from '@/components/viz/Seal'
import TiltCard from '@/components/viz/TiltCard'
import Stamp from '@/components/viz/Stamp'
import { useInView } from '@/components/viz/motion'

const ROWS = [['cs.s1', 3, 'cs.e1'], ['cs.s2', 3, 'cs.e2'], ['cs.s3', 2, 'cs.e3'], ['cs.s4', 0, 'cs.e4']]

export default function CredSample() {
  const t = useT()
  const [qr, setQr] = useState('')
  const [ref, seen] = useInView(0.5)
  useEffect(() => {
    // a real QR for the sample code; module colour comes from the theme (currentColor), the plate from --qr-bg
    QRCode.toString(`${location.origin}/verify?code=482913075`, { type: 'svg', margin: 0, errorCorrectionLevel: 'L' })
      .then(svg => setQr(svg.replace(/<path fill="#[0-9a-f]+"[^>]*\/>/i, '').replace(/stroke="#[0-9a-f]+"/gi, 'stroke="currentColor"')))
      .catch(() => {})
  }, [])
  return (
    <TiltCard className="vz-cred cs-tilt" max={5}>
    <figure className="cred" aria-label={t('land.cs.title')}>
      <header className="cred-h">
        <div>
          <span className="cred-k">{t('land.cs.reg')}</span>
          <b>{t('land.cs.title')}</b>
        </div>
        <span className="cs-sealbox"><span className="cred-st"><i aria-hidden="true" />{t('land.cs.status')}</span><span ref={ref}><Stamp play={seen}><Seal ring sheen size={64} /></Stamp></span></span>
      </header>
      <dl className="cred-meta">
        <div><dt>{t('land.cs.holder')}</dt><dd>{t('land.cs.holderV')}</dd></div>
        <div><dt>{t('land.cs.role')}</dt><dd>{t('land.cs.roleV')}</dd></div>
      </dl>
      <table className="cred-t">
        <thead><tr><th>{t('land.cs.skill')}</th><th>{t('land.cs.level')}</th><th>{t('land.cs.evidence')}</th></tr></thead>
        <tbody>
          {ROWS.map(([s, l, e]) => (
            <tr key={s} className={l ? '' : 'none'}>
              <td><i className={'cred-sq' + (l ? ' on' : '')} aria-hidden="true" />{t('land.' + s)}</td>
              <td className="mono">{l ? `L${l} / 4` : '-'}</td>
              <td>{t('land.' + e)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="cred-foot">
        <div><dt>{t('land.cs.code')}</dt><dd className="mono cred-code"><button type="button" className="cred-code-btn" aria-label={t('lp2.hero.codeAria')} onClick={() => { document.getElementById('verify')?.scrollIntoView({ behavior: 'smooth' }); dispatchEvent(new Event('lp-verify')) }}>482 913 075</button></dd></div>
        <div><dt>{t('land.cs.issued')}</dt><dd className="mono">01 Dec 2026</dd></div>
        <div><dt>{t('land.cs.sig')}</dt><dd className="mono">{t('land.cs.sigv')}</dd></div>
      </dl>
      <div className="cs-sigrow">
        {qr && <span className="vz-qrframe cs-qr" role="img" aria-label={t('vz.scan')} dangerouslySetInnerHTML={{ __html: qr }} />}
        <div className="vz-sig"><span className="vz-sig-ln" aria-hidden="true">HireUp</span><small>{t('vz.sigNote')}</small></div>
      </div>
      <figcaption className="cred-cap">{t('land.cs.sample')}. {t('land.cs.check')}</figcaption>
    </figure>
    </TiltCard>
  )
}
