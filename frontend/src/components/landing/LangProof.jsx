'use client'
// S12 Same answer, same score (micro demo M6). The P1 "good" answer set from backend/scripts/eval_report.py in
// English, Hindi and Kannada: the text changes, the level chip holds still. Fixed demo content per tab (the EN tab is
// always English). On view the tabs switch once by themselves; the pills under the chip fill as each is shown.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon } from '@/components/ui'
import Seal from '@/components/viz/Seal'
import { reducedMotion, useInView } from '@/components/viz/motion'
import { MarkText } from './LandingFX'
import { Phone } from './Device'
import './lang.css'

const SET = {
  en: { tab: 'EN', q: 'Explain to a shop owner what a database index is, in your own words.',
    a: 'An index is like the list at the back of a book. With it we get the right page directly and do not have to read the whole book. In a database it is the same, searching becomes faster, but it needs a little more space.' },
  hi: { tab: 'हिन्दी', q: 'एक दुकानदार को अपने शब्दों में समझाइए कि डेटाबेस इंडेक्स क्या होता है।',
    a: 'इंडेक्स किताब के पीछे की सूची जैसा होता है। उससे हमें सीधे सही पन्ना मिल जाता है, पूरी किताब नहीं पढ़नी पड़ती। डेटाबेस में भी यही होता है, ढूँढना तेज़ हो जाता है, पर थोड़ी जगह ज़्यादा लगती है।' },
  kn: { tab: 'ಕನ್ನಡ', q: 'ಡೇಟಾಬೇಸ್ ಇಂಡೆಕ್ಸ್ ಎಂದರೇನು ಎಂದು ಅಂಗಡಿ ಮಾಲೀಕರಿಗೆ ನಿಮ್ಮದೇ ಮಾತುಗಳಲ್ಲಿ ವಿವರಿಸಿ.',
    a: 'ಇಂಡೆಕ್ಸ್ ಎಂದರೆ ಪುಸ್ತಕದ ಹಿಂದಿನ ಪಟ್ಟಿ ಇದ್ದಂತೆ. ಅದರಿಂದ ನಮಗೆ ಬೇಕಾದ ಪುಟ ನೇರವಾಗಿ ಸಿಗುತ್ತದೆ. ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ಹುಡುಕಾಟ ವೇಗವಾಗುತ್ತದೆ, ಆದರೆ ಸ್ವಲ್ಪ ಹೆಚ್ಚು ಜಾಗ ಬೇಕಾಗುತ್ತದೆ.' },
}
const L = ['en', 'hi', 'kn']

export default function LangProof() {
  const t = useT()
  const { user } = useAuth()
  const learn = user?.role === 'learner' ? '/l' : '/login?as=learner'
  const [ref, seen] = useInView(0.4)
  const [cur, setCur] = useState('en')
  const [shown, setShown] = useState({ en: true })
  const [pulse, setPulse] = useState(0)
  const touched = useRef(false)
  const tabs = useRef([])

  const show = l => { setCur(l); setShown(s => ({ ...s, [l]: true })); setPulse(p => p + 1) }
  useEffect(() => {
    if (!seen) return
    if (reducedMotion()) { setShown({ en: true, hi: true, kn: true }); return }
    const a = setTimeout(() => { if (!touched.current) show('hi') }, 1800)
    const b = setTimeout(() => { if (!touched.current) show('kn') }, 3600)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [seen])
  const pick = l => { touched.current = true; show(l) }
  const onKey = e => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const i = (L.indexOf(cur) + d + 3) % 3
    pick(L[i]); tabs.current[i]?.focus()
  }
  const S = SET[cur]

  return (
    <section ref={ref} className="lp-sec lg" id="learners" aria-labelledby="lg-h">
      <div className="lg-txt">
        <p className="lp-eb">{t('lp2.lg.eb')}</p>
        <h2 className="lp-h2" id="lg-h"><MarkText text={t('lp2.lg.h')} mark={t('lp2.lg.hm')} /></h2>
        <p className="lp-intro">{t('lp2.lg.body')}</p>
        <dl className="lg-stats">
          <div><dt>{t('lp2.lg.s1n')}</dt><dd>{t('lp2.lg.s1')}</dd></div>
          <div><dt>{t('lp2.lg.s2n')}</dt><dd>{t('lp2.lg.s2')}</dd></div>
        </dl>
        <p className="lg-phone">{t('lp2.lg.phone')}</p>
        <Link className="btn lp-go lg-go" href={learn}>{t('imLearner')} <Icon n="arrow" size={16} /></Link>
        <p className="lg-foot">{t('lp2.lg.foot')}</p>
      </div>

      <div className="lg-media">
        <Phone name="challenge-kn-390" alt={t('lp2.alt.kn')} className="lg-back" />
        <div className="dv-phone lg-front">
          <span className="dv-pill" aria-hidden="true" />
          <div className="dv-screen lg-screen">
            <div className="lg-tabs" role="tablist" aria-label={t('lp2.lg.tabs')} onKeyDown={onKey}>
              {L.map((l, i) => (
                <button key={l} ref={el => (tabs.current[i] = el)} type="button" role="tab" lang={l} aria-selected={cur === l} tabIndex={cur === l ? 0 : -1}
                  aria-controls="lg-panel" className={cur === l ? 'on' : ''} onClick={() => pick(l)}>{SET[l].tab}</button>
              ))}
            </div>
            <div id="lg-panel" role="tabpanel" className="lg-panel">
              <div key={cur} className="lg-swap" lang={cur}>
                <p className="lg-cap">{t('lp2.lg.q')}</p>
                <p className="lg-q">{S.q}</p>
                <p className="lg-cap">{t('lp2.lg.a')}</p>
                <p className="lg-a">{S.a}</p>
              </div>
            </div>
            <div className="lg-chip">
              <div className="lg-lv"><b>{t('lp2.lg.lv')}</b><span key={pulse} className="lg-ok"><Seal size={18} /> {t('lp2.lg.same')}</span></div>
              <div className="lg-pills">{L.map(l => <span key={l} className={shown[l] ? 'on' : ''}>{l.toUpperCase()} 3</span>)}</div>
              <p className="lg-why"><span>{t('lp2.lg.why')}:</span> {t('lp2.lg.whyv')}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
