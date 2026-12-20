'use client'
// S3 Seven places evidence is lost. A line from "Learns" to "Hired?" with seven nodes. Today: each node leaks (red,
// a tick and falling dots) and the signal bar under the line thins step by step. With HireUp: the nodes turn green
// left to right, the bar grows back and ends in a seal. On view the line draws, then the detail card steps through
// the nodes once and stops on Screening; any input cancels that. Phones get a snap scroller of node cards.
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n'
import Seal from '@/components/viz/Seal'
import { reducedMotion, useInView } from '@/components/viz/motion'
import { MarkText } from './LandingFX'
import './leak.css'

const N = 7
const BAR = [10, 9, 7, 6, 4, 3, 2, 1]

export default function LeakStrip() {
  const t = useT()
  const [ref, seen] = useInView(0.3)
  const [mode, setMode] = useState('today')
  const [sel, setSel] = useState(3)
  const auto = useRef(true)
  const tabs = useRef([])
  const stop = () => { auto.current = false }

  useEffect(() => {
    if (!seen) return
    if (reducedMotion()) { setSel(3); return }
    const ids = []
    for (let i = 0; i < N; i++) ids.push(setTimeout(() => { if (auto.current) setSel(i) }, 1700 + i * 2200))
    ids.push(setTimeout(() => { if (auto.current) setSel(3); auto.current = false }, 1700 + N * 2200))
    return () => ids.forEach(clearTimeout)
  }, [seen])

  const pick = i => { stop(); setSel(i) }
  const onKey = e => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const i = (sel + d + N) % N
    pick(i); tabs.current[i]?.focus()
  }
  const setM = m => { stop(); setMode(m) }
  const k = 'lp2.lk.'
  const w = mode === 'with'

  return (
    <section ref={ref} className={'lp-sec lk' + (seen ? ' drawn' : '') + (w ? ' with' : '')} id="problem" aria-labelledby="lk-h">
      <div className="lp-head">
        <div>
          <p className="lp-eb">{t(k + 'eb')}</p>
          <h2 className="lp-h2" id="lk-h"><MarkText text={t(k + 'h')} mark={t(k + 'hm')} /></h2>
        </div>
        <p className="lp-intro">{t(k + 'intro')}</p>
      </div>

      <div className="lk-tog" role="radiogroup" aria-label={t(k + 'aria')}>
        {['today', 'with'].map(m => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setM(m)}
            onKeyDown={e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setM(m === 'today' ? 'with' : 'today') } }}>
            {t(k + (m === 'today' ? 'today' : 'with'))}
          </button>
        ))}
      </div>

      <div className="lk-strip">
        <span className="lk-end a">{t(k + 'start')}</span>
        <div className="lk-track">
          <i className="lk-line" aria-hidden="true" />
          <div className="lk-bar" aria-hidden="true">
            {BAR.map((h, i) => <i key={i} style={{ '--h': (w ? 10 : h) + 'px', '--i': i, '--c': i / 7 }} />)}
          </div>
          <div className="lk-nodes" role="tablist" aria-label={t(k + 'aria')} onKeyDown={onKey}>
            {Array.from({ length: N }, (_, i) => (
              <button key={i} ref={el => (tabs.current[i] = el)} type="button" role="tab" aria-selected={sel === i} tabIndex={sel === i ? 0 : -1}
                aria-controls="lk-card" className={'lk-node' + (sel === i ? ' sel' : '')} style={{ '--x': (i + 0.5) / N, '--i': i }}
                onClick={() => pick(i)} onMouseEnter={() => { if (matchMedia('(hover: hover)').matches) pick(i) }}>
                <span className="lk-dot" aria-hidden="true"><svg viewBox="0 0 14 14"><path d="M4 7.2l2 2 4-4.4" /></svg></span>
                <span className="lk-leak" aria-hidden="true"><i /><b /><b /><b /></span>
                <span className="lk-name">{t(k + 'n' + (i + 1))}</span>
              </button>
            ))}
          </div>
        </div>
        <span className="lk-end b"><span className="lk-e1">{t(k + 'end')}</span><span className="lk-e2">{t(k + 'end2')}</span>
          <span className="lk-seal" aria-hidden="true"><Seal size={28} /></span></span>
      </div>

      <div className="lk-card" id="lk-card" role="tabpanel" aria-live="off">
        <div key={sel + mode} className="lk-card-in">
          <p className="lk-of"><span>{t(k + 'of', { n: sel + 1 })}</span><b>{t(k + 'n' + (sel + 1))}</b></p>
          <p className="lk-lost"><span>{t(k + 'lost')}</span> {t(k + 'l' + (sel + 1))}</p>
          <p className="lk-fix"><span>{t(k + 'fix')}</span> {t(k + 'f' + (sel + 1))}{w && <em className="lk-ok"><Seal size={16} /> {t(k + 'sealed')}</em>}</p>
        </div>
      </div>

      <ol className="lk-cards" onScroll={stop}>
        {Array.from({ length: N }, (_, i) => (
          <li key={i}>
            <p className="lk-of"><span>{t(k + 'of', { n: i + 1 })}</span><b>{t(k + 'n' + (i + 1))}</b></p>
            <p className="lk-lost"><span>{t(k + 'lost')}</span> {t(k + 'l' + (i + 1))}</p>
            <p className="lk-fix"><span>{t(k + 'fix')}</span> {t(k + 'f' + (i + 1))}</p>
          </li>
        ))}
      </ol>
      <p className="lk-foot">{t(k + 'foot')}</p>
    </section>
  )
}
