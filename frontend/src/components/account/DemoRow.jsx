'use client'
// One-click demo logins for judges: shown on /login only when the server has DEMO_LOGIN on (account config).
// Each chip signs in a seeded demo account (handle + test PIN) through the parent's onPick.
import { useContext } from 'react'
import { LangCtx } from '@/lib/i18n'
import './demo-row.css'

const WHO = [['asha', 'learner'], ['imran', 'self'], ['rao', 'recruiter'], ['menon', 'cell']]
const TXT = {
  en: { t: 'Try the demo as', asha: 'Asha', imran: 'Imran', rao: 'Mr Rao', menon: 'Dr Menon',
        learner: 'learner', self: 'self-taught', recruiter: 'recruiter', cell: 'placement cell', busy: 'Signing in', note: 'Mock data, no sign up' },
  hi: { t: 'डेमो देखें, इस रूप में', asha: 'आशा', imran: 'इमरान', rao: 'राव जी', menon: 'डॉ मेनन',
        learner: 'सीखने वाली', self: 'खुद से सीखा', recruiter: 'भर्तीकर्ता', cell: 'प्लेसमेंट सेल', busy: 'साइन इन हो रहा है', note: 'नकली डेटा, साइन अप नहीं' },
  kn: { t: 'ಡೆಮೋ ನೋಡಿ, ಈ ರೂಪದಲ್ಲಿ', asha: 'ಆಶಾ', imran: 'ಇಮ್ರಾನ್', rao: 'ರಾವ್', menon: 'ಡಾ ಮೆನನ್',
        learner: 'ಕಲಿಯುವವರು', self: 'ಸ್ವತಃ ಕಲಿತವರು', recruiter: 'ನೇಮಕಾತಿದಾರ', cell: 'ಪ್ಲೇಸ್‌ಮೆಂಟ್ ಸೆಲ್', busy: 'ಸೈನ್ ಇನ್ ಆಗುತ್ತಿದೆ', note: 'ಮಾದರಿ ಡೇಟಾ, ಸೈನ್ ಅಪ್ ಬೇಡ' },
}

export default function DemoRow({ onPick, busy }) {
  const { lang } = useContext(LangCtx)
  const x = TXT[lang] || TXT.en
  return (
    <div className="dr-row" role="group" aria-label={x.t}>
      <span className="dr-t">{x.t}</span>
      <div className="dr-chips">
        {WHO.map(([h, k]) => (
          <button key={h} type="button" className="dr-chip" data-demo={h} disabled={!!busy} onClick={() => onPick(h)}>
            <b>{busy === h ? x.busy : x[h]}</b><small>{x[k]}</small>
          </button>))}
      </div>
      <small className="dr-note">{x.note}</small>
    </div>
  )
}
