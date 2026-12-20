'use client'
// A legal document from i18n keys: {p}.title, {p}.sub, {p}.n sections of {p}.{i}.h and {p}.{i}.p.
// In a section text, '\n' starts a paragraph and a line starting with '- ' is a list item.
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './legal.css'

export const UPDATED = '2026-12-20'

export function Blocks({ text }) {
  const out = []
  let list = null
  text.split('\n').forEach((ln, i) => {
    if (ln.startsWith('- ')) { if (!list) { list = []; out.push(<ul key={'u' + i}>{list}</ul>) } list.push(<li key={i}>{ln.slice(2)}</li>) }
    else { list = null; if (ln.trim()) out.push(<p key={i}>{ln}</p>) }
  })
  return out
}

export function LegalHead({ p, sub }) {
  const t = useT()
  return (
    <header className="lg-head">
      <div className="kicker">ProofPath</div>
      <h1>{t(p + '.title')}</h1>
      <p>{sub ?? t(p + '.sub')}</p>
      <div className="lg-draft" role="note"><Icon n="alert" size={18} /><span>{t('lg.draft')}</span></div>
      <div className="lg-meta">{t('lg.updated', { d: t.date(UPDATED) })}</div>
    </header>
  )
}

export default function LegalDoc({ p }) {
  const t = useT()
  const n = +t(p + '.n') || 0
  const ids = Array.from({ length: n }, (_, i) => i + 1)
  return (
    <div className="lg-wrap">
      <LegalHead p={p} />
      <div className="lg-grid">
        <nav className="lg-toc" aria-label={t('lg.toc')}>
          <b>{t('lg.toc')}</b>
          {ids.map(i => <a key={i} href={'#s' + i}>{t(`${p}.${i}.h`)}</a>)}
        </nav>
        <div>
          {ids.map(i => (
            <section key={i} id={'s' + i} className="lg-sec">
              <h2><small>{String(i).padStart(2, '0')}</small>{t(`${p}.${i}.h`)}</h2>
              <Blocks text={t(`${p}.${i}.p`)} />
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
