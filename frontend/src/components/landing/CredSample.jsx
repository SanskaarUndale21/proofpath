'use client'
// Landing hero visual: a sample credential as it appears in the register. Static, fictional data.
import { useT } from '@/lib/i18n'

const ROWS = [['cs.s1', 3, 'cs.e1'], ['cs.s2', 3, 'cs.e2'], ['cs.s3', 2, 'cs.e3'], ['cs.s4', 0, 'cs.e4']]

export default function CredSample() {
  const t = useT()
  return (
    <figure className="cred" aria-label={t('land.cs.title')}>
      <header className="cred-h">
        <div>
          <span className="cred-k">{t('land.cs.reg')}</span>
          <b>{t('land.cs.title')}</b>
        </div>
        <span className="cred-st"><i aria-hidden="true" />{t('land.cs.status')}</span>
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
        <div><dt>{t('land.cs.code')}</dt><dd className="mono cred-code">482 913 075</dd></div>
        <div><dt>{t('land.cs.issued')}</dt><dd className="mono">01 Dec 2026</dd></div>
        <div><dt>{t('land.cs.sig')}</dt><dd className="mono">{t('land.cs.sigv')}</dd></div>
      </dl>
      <figcaption className="cred-cap">{t('land.cs.sample')}. {t('land.cs.check')}</figcaption>
    </figure>
  )
}
