'use client'
// S14 Who it is for: four fictional people from the case study, labelled as such. No photos, no drawn faces: each
// card has a persona mark (the initial in serif italic inside a thin ring carrying two line glyphs of their world).
// Asha's card is wide; the other three step down. Phones: a snap scroller, Asha first.
import { useT } from '@/lib/i18n'
import { useInView } from '@/components/viz/motion'
import { MarkText, Words } from './LandingFX'
import './personas.css'

// line glyphs on the ring at 2 o'clock (a) and 10 o'clock (b), 120 x 120 box, 1.5 px strokes
const GLYPH = {
  a: [<rect key="p" x="88" y="20" width="14" height="22" rx="3" />, <path key="m" d="M26 24 a10 10 0 1 0 10 14 a8 8 0 0 1 -10 -14z" />],
  r: [<g key="s"><rect x="86" y="18" width="16" height="20" rx="2" /><path d="M90 16 h16 v20" /></g>, <path key="f" d="M18 22 h20 l-7 9 v8 l-6 3 v-11z" />],
  m: [<g key="c"><path d="M84 26 l11 -8 l11 8z" /><path d="M87 28 v12 M95 28 v12 M103 28 v12 M84 41 h22" /></g>, <g key="d"><circle cx="20" cy="30" r="1.8" /><circle cx="27" cy="30" r="1.8" /><circle cx="34" cy="30" r="1.8" /></g>],
  i: [<path key="b" d="M90 20 l-6 9 l6 9 M100 20 l6 9 l-6 9" />, <path key="w" d="M20 38 l10 -10 a5 5 0 1 1 4 4 l-10 10z" />],
}
const P = [['a', 'A'], ['r', 'R'], ['m', 'M'], ['i', 'I']]

function Mark({ id, letter }) {
  return (
    <span className="pe-mark" aria-hidden="true">
      <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="44" />{GLYPH[id]}</svg>
      <b>{letter}</b>
    </span>
  )
}

export default function Personas() {
  const t = useT()
  const [ref, seen] = useInView(0.25)
  return (
    <section ref={ref} className={'lp-sec pe' + (seen ? ' seen' : '')} aria-labelledby="pe-h">
      <div className="pe-head">
        <div>
          <p className="lp-eb">{t('lp2.pe.eb')}</p>
          <h2 className="lp-h2" id="pe-h"><MarkText text={t('lp2.pe.h')} mark={t('lp2.pe.hm')} /></h2>
        </div>
        <span className="pe-tag">{t('lp2.pe.tag')}</span>
      </div>
      <ol className="pe-row">
        {P.map(([id, L], i) => {
          const k = 'lp2.pe.' + id + '.'
          return (
            <li key={id} className={'pe-card' + (i === 0 ? ' pe-big' : '')} style={{ '--i': i }}>
              <div className="pe-who"><Mark id={id} letter={L} /><div><b>{t(k + 'n')}</b><span>{t(k + 'd')}</span></div></div>
              <blockquote className="pe-q"><Words text={t(k + 'q')} /></blockquote>
              <p className="pe-with"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10.4l3 3 7-7.2" pathLength="1" /></svg><span><b>{t('lp2.pe.with')}</b> {t(k + 'w')}</span></p>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
