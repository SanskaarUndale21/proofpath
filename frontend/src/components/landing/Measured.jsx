'use client'
// "How we measure": headline numbers from docs/RESULTS.md (backend/scripts/eval_report.py, offline, fixed seeds).
// Self-contained: own text in en/hi/kn, marker.css variables only. Update the numbers when the report is regenerated.
import { useContext } from 'react'
import { LangCtx } from '@/lib/i18n'

const SRC = 'https://github.com/SanskaarUndale21/proofpath/blob/main/docs/RESULTS.md'
const ROWS = [
  { n: '3 / 3', en: 'genuine demo resumes with their projects verified on GitHub', hi: 'असली डेमो रिज़्यूमे, जिनके प्रोजेक्ट GitHub पर सत्यापित हुए', kn: 'ನಿಜವಾದ ಡೆಮೋ ರೆಸ್ಯೂಮೆಗಳು, ಪ್ರಾಜೆಕ್ಟ್‌ಗಳು GitHub ನಲ್ಲಿ ದೃಢಪಟ್ಟಿವೆ' },
  { n: '2 / 2', en: 'bad resumes caught: keyword stuffing and borrowed projects', hi: 'ख़राब रिज़्यूमे पकड़े गए: कीवर्ड भराई और उधार के प्रोजेक्ट', kn: 'ಕೆಟ್ಟ ರೆಸ್ಯೂಮೆಗಳು ಸಿಕ್ಕಿಬಿದ್ದವು: ಕೀವರ್ಡ್ ತುಂಬಿಸುವುದು, ಎರವಲು ಪ್ರಾಜೆಕ್ಟ್‌ಗಳು' },
  { n: '54%', en: 'fewer questions than a fixed 30 item test to reach a level (simulated learners)', hi: 'कम सवाल, 30 सवालों वाले तय टेस्ट की तुलना में (सिम्युलेशन)', kn: 'ಕಡಿಮೆ ಪ್ರಶ್ನೆಗಳು, 30 ಪ್ರಶ್ನೆಗಳ ನಿಗದಿತ ಪರೀಕ್ಷೆಗೆ ಹೋಲಿಸಿದರೆ (ಸಿಮ್ಯುಲೇಶನ್)' },
  { n: '7 / 8', en: 'answers score the same in English, Hindi and Kannada', hi: 'जवाबों को अंग्रेज़ी, हिंदी और कन्नड़ में एक जैसा अंक मिला', kn: 'ಉತ್ತರಗಳಿಗೆ ಇಂಗ್ಲಿಷ್, ಹಿಂದಿ, ಕನ್ನಡದಲ್ಲಿ ಒಂದೇ ಅಂಕ' },
  { n: '0.4%', en: 'of honest sessions flagged for a person to look at (61% without grace windows)', hi: 'ईमानदार सत्र जाँच के लिए चिह्नित (ग्रेस विंडो के बिना 61%)', kn: 'ಪ್ರಾಮಾಣಿಕ ಸೆಷನ್‌ಗಳು ಪರಿಶೀಲನೆಗೆ ಗುರುತಾದವು (ಗ್ರೇಸ್ ವಿಂಡೋ ಇಲ್ಲದೆ 61%)' },
]
const T = {
  en: { h: 'How we measure', p: 'Numbers from our own code, run offline with fixed seeds. Small samples and simulations are labelled, with their limits.', a: 'Full results and method' },
  hi: { h: 'हम कैसे मापते हैं', p: 'ये अंक हमारे अपने कोड से, ऑफ़लाइन और तय सीड के साथ। छोटे सैंपल और सिम्युलेशन साफ़ लिखे हैं, सीमाओं के साथ।', a: 'पूरे नतीजे और तरीका' },
  kn: { h: 'ನಾವು ಹೇಗೆ ಅಳೆಯುತ್ತೇವೆ', p: 'ಈ ಸಂಖ್ಯೆಗಳು ನಮ್ಮದೇ ಕೋಡ್‌ನಿಂದ, ಆಫ್‌ಲೈನ್, ನಿಗದಿತ ಸೀಡ್‌ಗಳೊಂದಿಗೆ. ಸಣ್ಣ ಮಾದರಿಗಳು ಮತ್ತು ಸಿಮ್ಯುಲೇಶನ್‌ಗಳನ್ನು ಮಿತಿಗಳೊಂದಿಗೆ ಹೇಳಿದ್ದೇವೆ.', a: 'ಪೂರ್ಣ ಫಲಿತಾಂಶ ಮತ್ತು ವಿಧಾನ' },
}

export default function Measured() {
  const { lang } = useContext(LangCtx)
  const x = T[lang] || T.en
  return (
    <section id="how-we-measure" aria-labelledby="hwm-h" style={{ marginTop: 28, paddingTop: 18, borderTop: '1px solid var(--line)' }}>
      <h2 id="hwm-h" style={{ margin: '0 0 6px' }}>{x.h}</h2>
      <p style={{ margin: '0 0 14px', color: 'var(--mut)' }}>{x.p}</p>
      <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, margin: 0 }}>
        {ROWS.map(r => (
          <div key={r.n + r.en} style={{ border: '1px solid var(--line)', borderRadius: 'var(--r)', padding: '12px 14px', background: 'var(--s1)' }}>
            <dt style={{ font: '600 22px/1.2 var(--mono)', color: 'var(--tx)' }}>{r.n}</dt>
            <dd style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--mut)' }}>{r[lang] || r.en}</dd>
          </div>))}
      </dl>
      <p style={{ margin: '12px 0 0' }}><a href={SRC} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>{x.a}</a></p>
    </section>
  )
}
