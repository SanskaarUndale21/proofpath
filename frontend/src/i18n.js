// UI strings in English, Hindi, Kannada. Owner: P4. Add keys to ALL three.
import { createContext, useContext } from 'react'

export const STRINGS = {
  en: {
    tagline: 'Show what you can do. Get proof anyone can check.',
    learner: 'I am a learner', recruiter: 'I am a recruiter', verify: 'Verify a credential',
    fairness: 'Fairness report', name: 'Your name', role: 'Job you want', hours: 'Hours per week',
    net: 'Your internet', start: 'Start', next: 'Next', submit: 'Submit', answer: 'Your answer',
    speak: 'Speak', stop: 'Stop', results: 'Your skills', why: 'Why this level?',
    gap: 'Gap to the job', roadmap: 'Your week by week plan', week: 'Week',
    getCred: 'Get my signed credential', valid: 'Verified', invalid: 'Not valid',
    level: 'Level', search: 'Search', blind: 'Blind mode (no names)', task: 'Show your thinking',
    loading: 'Loading...', offline: 'You are offline. Answers will be sent when you reconnect.',
  },
  hi: {
    tagline: 'दिखाइए आप क्या कर सकते हैं। ऐसा सबूत पाइए जिसे कोई भी जाँच सके।',
    learner: 'मैं सीखने वाला हूँ', recruiter: 'मैं भर्ती करने वाला हूँ', verify: 'क्रेडेंशियल जाँचें',
    fairness: 'निष्पक्षता रिपोर्ट', name: 'आपका नाम', role: 'आपको कौन सी नौकरी चाहिए', hours: 'हफ़्ते में घंटे',
    net: 'आपका इंटरनेट', start: 'शुरू करें', next: 'आगे', submit: 'जमा करें', answer: 'आपका जवाब',
    speak: 'बोलें', stop: 'रोकें', results: 'आपके कौशल', why: 'यह स्तर क्यों?',
    gap: 'नौकरी तक की दूरी', roadmap: 'हफ़्ते दर हफ़्ते योजना', week: 'हफ़्ता',
    getCred: 'मेरा साइन किया हुआ क्रेडेंशियल पाएँ', valid: 'सत्यापित', invalid: 'मान्य नहीं',
    level: 'स्तर', search: 'खोजें', blind: 'ब्लाइंड मोड (नाम नहीं)', task: 'अपनी सोच दिखाइए',
    loading: 'लोड हो रहा है...', offline: 'आप ऑफ़लाइन हैं। जुड़ने पर जवाब भेजे जाएँगे।',
  },
  kn: {
    tagline: 'ನೀವು ಏನು ಮಾಡಬಲ್ಲಿರಿ ಎಂದು ತೋರಿಸಿ. ಯಾರಾದರೂ ಪರಿಶೀಲಿಸಬಹುದಾದ ಪುರಾವೆ ಪಡೆಯಿರಿ.',
    learner: 'ನಾನು ಕಲಿಯುವವನು', recruiter: 'ನಾನು ನೇಮಕಾತಿದಾರ', verify: 'ಪ್ರಮಾಣಪತ್ರ ಪರಿಶೀಲಿಸಿ',
    fairness: 'ನ್ಯಾಯಸಮ್ಮತ ವರದಿ', name: 'ನಿಮ್ಮ ಹೆಸರು', role: 'ನಿಮಗೆ ಬೇಕಾದ ಕೆಲಸ', hours: 'ವಾರಕ್ಕೆ ಗಂಟೆಗಳು',
    net: 'ನಿಮ್ಮ ಇಂಟರ್ನೆಟ್', start: 'ಪ್ರಾರಂಭಿಸಿ', next: 'ಮುಂದೆ', submit: 'ಸಲ್ಲಿಸಿ', answer: 'ನಿಮ್ಮ ಉತ್ತರ',
    speak: 'ಮಾತನಾಡಿ', stop: 'ನಿಲ್ಲಿಸಿ', results: 'ನಿಮ್ಮ ಕೌಶಲ್ಯಗಳು', why: 'ಈ ಮಟ್ಟ ಏಕೆ?',
    gap: 'ಕೆಲಸಕ್ಕೆ ಇರುವ ಅಂತರ', roadmap: 'ವಾರದಿಂದ ವಾರದ ಯೋಜನೆ', week: 'ವಾರ',
    getCred: 'ನನ್ನ ಸಹಿ ಮಾಡಿದ ಪ್ರಮಾಣಪತ್ರ ಪಡೆಯಿರಿ', valid: 'ಪರಿಶೀಲಿಸಲಾಗಿದೆ', invalid: 'ಮಾನ್ಯವಲ್ಲ',
    level: 'ಮಟ್ಟ', search: 'ಹುಡುಕಿ', blind: 'ಬ್ಲೈಂಡ್ ಮೋಡ್ (ಹೆಸರಿಲ್ಲ)', task: 'ನಿಮ್ಮ ಯೋಚನೆ ತೋರಿಸಿ',
    loading: 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...', offline: 'ನೀವು ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿದ್ದೀರಿ. ಸಂಪರ್ಕ ಬಂದಾಗ ಉತ್ತರ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.',
  },
}

export const SPEECH_LANG = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }
export const LangCtx = createContext({ lang: 'en', setLang: () => {} })
export function useT() {
  const { lang } = useContext(LangCtx)
  return k => STRINGS[lang][k] ?? STRINGS.en[k] ?? k
}
