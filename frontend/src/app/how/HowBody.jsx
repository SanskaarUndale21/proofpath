'use client'
// Body of the /how page: every requirement, how it works, where to see it, and why we chose it.
// Text keys: how.r{n}.need / .how / .why and how.r{n}.s{m} for the link labels.
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import Measured from '@/components/landing/Measured'

const ROWS = [
  { k: 'how.r1', see: [['/l/challenge', 's1'], ['/l/interview', 's2']] },
  { k: 'how.r2', see: [['/l/me', 's1']] },
  { k: 'how.r3', see: [['/l/path', 's1']] },
  { k: 'how.r4', see: [['/l/path', 's1']] },
  { k: 'how.r5', see: [['/l/proof', 's1'], ['/verify', 's2']] },
  { k: 'how.r6', see: [['/r', 's1'], ['/fairness', 's2']] },
  { k: 'how.r7', see: [['/r/feed', 's1'], ['/r/jobs', 's2']] },
  { k: 'how.r8', see: [['/l/proof', 's1']] },
  { k: 'how.r9', see: [['/l/proof', 's1'], ['/l/resume', 's2']] },
  { k: 'how.r10', see: [['/l/interview', 's1']] },
  { k: 'how.r11', see: [['/fairness', 's1']] },
  { k: 'how.r12', see: [['/l', 's1']] },
]

export default function HowBody() {
  const t = useT()
  return (
    <main className="narrow" style={{ paddingBottom: 60 }}>
      <Link href="/" className="muted">HireUp</Link>
      <h1 style={{ marginTop: 8 }}>{t('how.title')}</h1>
      <p className="muted">{t('how.lede')}</p>
      {ROWS.map((r, i) => (
        <section key={r.k} className="card" style={{ marginTop: 14 }}>
          <div className="kicker">{t('c.of', { a: i + 1, b: ROWS.length })}</div>
          <h2 style={{ margin: '4px 0 6px' }}>{t(r.k + '.need')}</h2>
          <p style={{ margin: '0 0 8px' }}>{t(r.k + '.how')}</p>
          <p className="note" style={{ margin: '0 0 10px' }}><b>{t('how.whyWay')}</b> {t(r.k + '.why')}</p>
          <div className="row">{r.see.map(([href, s]) => <Link key={href + s} className="btn ghost sm" href={href}>{t(r.k + '.' + s)}</Link>)}</div>
        </section>
      ))}
      <Measured />
    </main>
  )
}
