'use client'
// UI strings: English, Hindi, Kannada. Add every key to all three.
import { createContext, useContext } from 'react'

export const STRINGS = {
  en: {
    heroA: 'Ability,', heroB: 'not paperwork,', heroC: 'gets you hired.',
    heroSub: 'Show what you can actually do in 20 minutes, in your language, on any phone. Get proof any employer can verify in seconds. No college name. No marks.',
    imLearner: "I'm a learner", imRecruiter: "I'm hiring", verifyCred: 'Verify a credential', fairness: 'Fairness',
    login: 'Log in', register: 'Create account', logout: 'Log out', handle: 'Username', pin: 'PIN (4 to 8 digits)',
    name: 'Your name', role: 'Job you want', hours: 'Hours per week you can learn', net: 'Your internet', org: 'Company or college',
    tryDemo: 'Try a demo account', dashboard: 'Home', challenge: 'Skill challenge', interview: 'AI interview', learn: 'Learn',
    map: 'Skill map', credential: 'Credential', results: 'Your skills', why: 'Why this level?', next: 'Next', submit: 'Submit',
    answer: 'Your answer', speak: 'Speak', stop: 'Stop', start: 'Start', loading: 'Loading...', ready: 'Job ready',
    roadmap: 'Week by week plan', week: 'Week', valid: 'Verified', invalid: 'Not valid', search: 'Search',
    feedback: 'Feedback', fromRecruiters: 'From recruiters', tapRow: 'Tap the row', tapLine: 'Tap the line',
    order: 'Tap lines in the right order', reset: 'Reset', check: 'Check', listening: 'Listening...', typeInstead: 'Type instead',
    useVoice: 'Use voice', doneAnswer: 'Done, send answer', begin: 'Begin interview', candidates: 'Candidates',
    shortlist: 'Shortlist', notNow: 'Not now', invite: 'Invite', growth: 'Growth', evidence: 'Evidence',
  },
  hi: {
    heroA: 'काबिलियत,', heroB: 'कागज़ नहीं,', heroC: 'नौकरी दिलाती है।',
    heroSub: '20 मिनट में, अपनी भाषा में, किसी भी फ़ोन पर दिखाइए कि आप असल में क्या कर सकते हैं। ऐसा सबूत पाइए जिसे कोई भी नियोक्ता सेकंडों में जाँच सके। न कॉलेज का नाम, न अंक।',
    imLearner: 'मैं सीख रहा/रही हूँ', imRecruiter: 'मैं भर्ती करता/करती हूँ', verifyCred: 'क्रेडेंशियल जाँचें', fairness: 'निष्पक्षता',
    login: 'लॉग इन', register: 'खाता बनाएँ', logout: 'लॉग आउट', handle: 'यूज़रनेम', pin: 'पिन (4 से 8 अंक)',
    name: 'आपका नाम', role: 'आपको कौन सी नौकरी चाहिए', hours: 'हफ़्ते में सीखने के घंटे', net: 'आपका इंटरनेट', org: 'कंपनी या कॉलेज',
    tryDemo: 'डेमो खाता आज़माएँ', dashboard: 'होम', challenge: 'स्किल चैलेंज', interview: 'AI इंटरव्यू', learn: 'सीखें',
    map: 'स्किल मैप', credential: 'क्रेडेंशियल', results: 'आपके कौशल', why: 'यह स्तर क्यों?', next: 'आगे', submit: 'जमा करें',
    answer: 'आपका जवाब', speak: 'बोलें', stop: 'रोकें', start: 'शुरू करें', loading: 'लोड हो रहा है...', ready: 'नौकरी के लिए तैयार',
    roadmap: 'हफ़्ते दर हफ़्ते योजना', week: 'हफ़्ता', valid: 'सत्यापित', invalid: 'मान्य नहीं', search: 'खोजें',
    feedback: 'सुझाव', fromRecruiters: 'भर्ती करने वालों से', tapRow: 'पंक्ति पर टैप करें', tapLine: 'लाइन पर टैप करें',
    order: 'लाइनों को सही क्रम में टैप करें', reset: 'फिर से', check: 'जाँचें', listening: 'सुन रही हूँ...', typeInstead: 'लिखकर दें',
    useVoice: 'आवाज़ से', doneAnswer: 'हो गया, जवाब भेजें', begin: 'इंटरव्यू शुरू करें', candidates: 'उम्मीदवार',
    shortlist: 'शॉर्टलिस्ट', notNow: 'अभी नहीं', invite: 'बुलाएँ', growth: 'प्रगति', evidence: 'सबूत',
  },
  kn: {
    heroA: 'ಸಾಮರ್ಥ್ಯ,', heroB: 'ಕಾಗದವಲ್ಲ,', heroC: 'ಕೆಲಸ ಕೊಡಿಸುತ್ತದೆ.',
    heroSub: '20 ನಿಮಿಷದಲ್ಲಿ, ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ, ಯಾವುದೇ ಫೋನ್‌ನಲ್ಲಿ ನೀವು ನಿಜವಾಗಿ ಏನು ಮಾಡಬಲ್ಲಿರಿ ಎಂದು ತೋರಿಸಿ. ಯಾವುದೇ ಉದ್ಯೋಗದಾತರು ಕ್ಷಣದಲ್ಲಿ ಪರಿಶೀಲಿಸಬಹುದಾದ ಪುರಾವೆ ಪಡೆಯಿರಿ. ಕಾಲೇಜು ಹೆಸರಿಲ್ಲ. ಅಂಕಗಳಿಲ್ಲ.',
    imLearner: 'ನಾನು ಕಲಿಯುವವನು', imRecruiter: 'ನಾನು ನೇಮಕ ಮಾಡುತ್ತೇನೆ', verifyCred: 'ಪ್ರಮಾಣಪತ್ರ ಪರಿಶೀಲಿಸಿ', fairness: 'ನ್ಯಾಯಸಮ್ಮತತೆ',
    login: 'ಲಾಗಿನ್', register: 'ಖಾತೆ ರಚಿಸಿ', logout: 'ಲಾಗ್ ಔಟ್', handle: 'ಬಳಕೆದಾರ ಹೆಸರು', pin: 'ಪಿನ್ (4 ರಿಂದ 8 ಅಂಕಿ)',
    name: 'ನಿಮ್ಮ ಹೆಸರು', role: 'ನಿಮಗೆ ಬೇಕಾದ ಕೆಲಸ', hours: 'ವಾರಕ್ಕೆ ಕಲಿಯುವ ಗಂಟೆಗಳು', net: 'ನಿಮ್ಮ ಇಂಟರ್ನೆಟ್', org: 'ಕಂಪನಿ ಅಥವಾ ಕಾಲೇಜು',
    tryDemo: 'ಡೆಮೋ ಖಾತೆ ಪ್ರಯತ್ನಿಸಿ', dashboard: 'ಮುಖಪುಟ', challenge: 'ಕೌಶಲ್ಯ ಸವಾಲು', interview: 'AI ಸಂದರ್ಶನ', learn: 'ಕಲಿಯಿರಿ',
    map: 'ಕೌಶಲ್ಯ ನಕ್ಷೆ', credential: 'ಪ್ರಮಾಣಪತ್ರ', results: 'ನಿಮ್ಮ ಕೌಶಲ್ಯಗಳು', why: 'ಈ ಮಟ್ಟ ಏಕೆ?', next: 'ಮುಂದೆ', submit: 'ಸಲ್ಲಿಸಿ',
    answer: 'ನಿಮ್ಮ ಉತ್ತರ', speak: 'ಮಾತನಾಡಿ', stop: 'ನಿಲ್ಲಿಸಿ', start: 'ಪ್ರಾರಂಭಿಸಿ', loading: 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...', ready: 'ಕೆಲಸಕ್ಕೆ ಸಿದ್ಧ',
    roadmap: 'ವಾರದಿಂದ ವಾರದ ಯೋಜನೆ', week: 'ವಾರ', valid: 'ಪರಿಶೀಲಿಸಲಾಗಿದೆ', invalid: 'ಮಾನ್ಯವಲ್ಲ', search: 'ಹುಡುಕಿ',
    feedback: 'ಸಲಹೆ', fromRecruiters: 'ನೇಮಕಾತಿದಾರರಿಂದ', tapRow: 'ಸಾಲನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ', tapLine: 'ಸಾಲನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ',
    order: 'ಸಾಲುಗಳನ್ನು ಸರಿಯಾದ ಕ್ರಮದಲ್ಲಿ ಟ್ಯಾಪ್ ಮಾಡಿ', reset: 'ಮರುಹೊಂದಿಸಿ', check: 'ಪರಿಶೀಲಿಸಿ', listening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ...', typeInstead: 'ಬರೆದು ಕೊಡಿ',
    useVoice: 'ಧ್ವನಿಯಿಂದ', doneAnswer: 'ಮುಗಿಯಿತು, ಕಳುಹಿಸಿ', begin: 'ಸಂದರ್ಶನ ಪ್ರಾರಂಭಿಸಿ', candidates: 'ಅಭ್ಯರ್ಥಿಗಳು',
    shortlist: 'ಶಾರ್ಟ್‌ಲಿಸ್ಟ್', notNow: 'ಈಗ ಬೇಡ', invite: 'ಆಹ್ವಾನಿಸಿ', growth: 'ಬೆಳವಣಿಗೆ', evidence: 'ಪುರಾವೆ',
  },
}

export const SPEECH_LANG = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }
export const LangCtx = createContext({ lang: 'en', setLang: () => {} })
export function useLang() { return useContext(LangCtx) }
export function useT() {
  const { lang } = useContext(LangCtx)
  return k => STRINGS[lang]?.[k] ?? STRINGS.en[k] ?? k
}
