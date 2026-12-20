// Spoken questions, quiz guard and accessibility settings (qg.*). Merged into integrity.js. No em dashes.
const en = {
  'qg.optSay': 'Option {l}: {o}.', 'qg.optsA': 'Answer options', 'qg.play': 'Play the question', 'qg.tapToPlay': 'Tap to hear the question',
  'qg.speaking': 'Listening...', 'qg.answerNow': 'Answer when ready', 'qg.ready': 'Ready', 'qg.replay': 'Replay ({n} left)',
  'qg.replayA': 'Hear the question once more', 'qg.caps': 'Show captions', 'qg.capsOn': 'Captions on',
  'qg.textNote': 'Text mode (accessibility or offline). This choice is noted in your record and never costs points.',
  'qg.setH': 'How questions reach you', 'qg.hearing': 'I have a hearing need', 'qg.hearingD': 'Captions always on and a little more time. No effect on your score.',
  'qg.extra': 'Extra time', 'qg.extraD': '50% more time on every question. No effect on your score.',
  'qg.textMode': 'Text only (accessibility or offline)', 'qg.textModeD': 'Questions shown as text instead of spoken. Noted, never penalised.',
  'qg.lowData': 'Your connection looks slow, so questions come as voice and moving pictures without the interviewer video.',
  'qg.away': 'Question hidden while this window is not in front. Come back to continue.',
  'qg.lede': 'The interviewer reads each question and its options aloud. Watch the screen, then tap A, B, C or D.',
  'qg.tapPick': 'Watch it build, then tap your answer.', 'qg.fixA': 'Fixed text for line {n}', 'qg.fixHow': 'Type the corrected line, then check.',
  'qg.cam': 'Use my camera for this quiz (optional)', 'qg.camD': 'Only events like "phone seen in view, 4 s" are recorded. No video leaves your phone. Without the camera nothing changes.',
  'qg.camOn': 'Camera on, only events are recorded', 'qg.camFail': 'Camera not available. The quiz continues without it.',
  'qg.whyH': 'One quick follow up', 'qg.whyD': 'Say or type a sentence. This checks understanding and never lowers your score.',
  'qg.whySkip': 'Skip', 'qg.whySend': 'Send', 'qg.whyThanks': 'Thanks, noted.',
  'qg.confH': 'How sure we are', 'qg.conf.high': 'High confidence', 'qg.conf.medium': 'Medium confidence', 'qg.conf.low': 'Low confidence',
  'qg.confD': 'Confidence is separate from your level. It drops when an answer was right but the follow up did not match, or the timing pattern needs a look. It never lowers the level.',
  'qg.personal': 'About your own work',
  'item.k.fixline': 'Fix the line', 'item.k.livechart': 'Live chart', 'item.k.livelog': 'Live log', 'item.k.hotspot': 'Find the fault',
}
const hi = {
  'qg.optSay': 'विकल्प {l}: {o}।', 'qg.optsA': 'जवाब के विकल्प', 'qg.play': 'सवाल चलाइए', 'qg.tapToPlay': 'सवाल सुनने के लिए टैप करें',
  'qg.speaking': 'सुनिए...', 'qg.answerNow': 'तैयार हों तो जवाब दें', 'qg.ready': 'तैयार', 'qg.replay': 'फिर से सुनें ({n} बाकी)',
  'qg.replayA': 'सवाल एक बार और सुनें', 'qg.caps': 'कैप्शन दिखाएँ', 'qg.capsOn': 'कैप्शन चालू',
  'qg.textNote': 'टेक्स्ट मोड (सुलभता या ऑफ़लाइन)। यह चुनाव आपके रिकॉर्ड में नोट होता है और कभी अंक नहीं घटाता।',
  'qg.setH': 'सवाल आप तक कैसे पहुँचें', 'qg.hearing': 'मुझे सुनने में कठिनाई है', 'qg.hearingD': 'कैप्शन हमेशा चालू और थोड़ा ज़्यादा समय। अंक पर कोई असर नहीं।',
  'qg.extra': 'ज़्यादा समय', 'qg.extraD': 'हर सवाल पर 50% ज़्यादा समय। अंक पर कोई असर नहीं।',
  'qg.textMode': 'सिर्फ़ टेक्स्ट (सुलभता या ऑफ़लाइन)', 'qg.textModeD': 'सवाल बोलकर नहीं, टेक्स्ट में। नोट होता है, कभी दंड नहीं।',
  'qg.lowData': 'आपका कनेक्शन धीमा लगता है, इसलिए सवाल आवाज़ और चलती तस्वीरों में आएँगे, इंटरव्यूअर वीडियो के बिना।',
  'qg.away': 'यह विंडो सामने नहीं है, इसलिए सवाल छिपा है। जारी रखने के लिए वापस आएँ।',
  'qg.lede': 'इंटरव्यूअर हर सवाल और उसके विकल्प बोलकर पढ़ता है। स्क्रीन देखिए, फिर A, B, C या D टैप करें।',
  'qg.tapPick': 'इसे बनते देखिए, फिर अपना जवाब टैप करें।', 'qg.fixA': 'लाइन {n} का सही टेक्स्ट', 'qg.fixHow': 'सही लाइन टाइप करें, फिर जाँचें।',
  'qg.cam': 'इस क्विज़ में मेरा कैमरा इस्तेमाल करें (वैकल्पिक)', 'qg.camD': 'सिर्फ़ घटनाएँ दर्ज होती हैं, जैसे "फ़ोन दिखा, 4 सेकंड"। कोई वीडियो आपके फ़ोन से बाहर नहीं जाता। कैमरा न हो तो कुछ नहीं बदलता।',
  'qg.camOn': 'कैमरा चालू, सिर्फ़ घटनाएँ दर्ज', 'qg.camFail': 'कैमरा उपलब्ध नहीं। क्विज़ उसके बिना चलता रहेगा।',
  'qg.whyH': 'एक छोटा सा सवाल', 'qg.whyD': 'एक वाक्य बोलिए या लिखिए। यह समझ जाँचता है और कभी अंक नहीं घटाता।',
  'qg.whySkip': 'छोड़ें', 'qg.whySend': 'भेजें', 'qg.whyThanks': 'धन्यवाद, नोट किया।',
  'qg.confH': 'हम कितने निश्चित हैं', 'qg.conf.high': 'ऊँचा भरोसा', 'qg.conf.medium': 'मध्यम भरोसा', 'qg.conf.low': 'कम भरोसा',
  'qg.confD': 'भरोसा आपके स्तर से अलग है। यह तब घटता है जब जवाब सही था पर बाद का सवाल मेल नहीं खाया, या समय का पैटर्न देखने लायक है। यह स्तर कभी नहीं घटाता।',
  'qg.personal': 'आपके अपने काम के बारे में',
  'item.k.fixline': 'लाइन ठीक करें', 'item.k.livechart': 'लाइव चार्ट', 'item.k.livelog': 'लाइव लॉग', 'item.k.hotspot': 'खराबी ढूँढें',
}
const kn = {
  'qg.optSay': 'ಆಯ್ಕೆ {l}: {o}.', 'qg.optsA': 'ಉತ್ತರದ ಆಯ್ಕೆಗಳು', 'qg.play': 'ಪ್ರಶ್ನೆ ಪ್ಲೇ ಮಾಡಿ', 'qg.tapToPlay': 'ಪ್ರಶ್ನೆ ಕೇಳಲು ಟ್ಯಾಪ್ ಮಾಡಿ',
  'qg.speaking': 'ಕೇಳಿ...', 'qg.answerNow': 'ಸಿದ್ಧವಾದಾಗ ಉತ್ತರಿಸಿ', 'qg.ready': 'ಸಿದ್ಧ', 'qg.replay': 'ಮತ್ತೆ ಕೇಳಿ ({n} ಉಳಿದಿದೆ)',
  'qg.replayA': 'ಪ್ರಶ್ನೆಯನ್ನು ಇನ್ನೊಮ್ಮೆ ಕೇಳಿ', 'qg.caps': 'ಶೀರ್ಷಿಕೆ ತೋರಿಸಿ', 'qg.capsOn': 'ಶೀರ್ಷಿಕೆ ಆನ್',
  'qg.textNote': 'ಪಠ್ಯ ಮೋಡ್ (ಪ್ರವೇಶಸಾಧ್ಯತೆ ಅಥವಾ ಆಫ್‌ಲೈನ್). ಈ ಆಯ್ಕೆ ದಾಖಲೆಯಲ್ಲಿ ಗಮನಿಸಲಾಗುತ್ತದೆ, ಅಂಕ ಕಳೆಯುವುದಿಲ್ಲ.',
  'qg.setH': 'ಪ್ರಶ್ನೆಗಳು ನಿಮಗೆ ಹೇಗೆ ಬರಬೇಕು', 'qg.hearing': 'ನನಗೆ ಕೇಳುವಿಕೆಯ ತೊಂದರೆ ಇದೆ', 'qg.hearingD': 'ಶೀರ್ಷಿಕೆ ಯಾವಾಗಲೂ ಆನ್ ಮತ್ತು ಸ್ವಲ್ಪ ಹೆಚ್ಚು ಸಮಯ. ಅಂಕಕ್ಕೆ ಪರಿಣಾಮವಿಲ್ಲ.',
  'qg.extra': 'ಹೆಚ್ಚುವರಿ ಸಮಯ', 'qg.extraD': 'ಪ್ರತಿ ಪ್ರಶ್ನೆಗೆ 50% ಹೆಚ್ಚು ಸಮಯ. ಅಂಕಕ್ಕೆ ಪರಿಣಾಮವಿಲ್ಲ.',
  'qg.textMode': 'ಪಠ್ಯ ಮಾತ್ರ (ಪ್ರವೇಶಸಾಧ್ಯತೆ ಅಥವಾ ಆಫ್‌ಲೈನ್)', 'qg.textModeD': 'ಪ್ರಶ್ನೆಗಳು ಧ್ವನಿಯ ಬದಲು ಪಠ್ಯದಲ್ಲಿ. ಗಮನಿಸಲಾಗುತ್ತದೆ, ದಂಡವಿಲ್ಲ.',
  'qg.lowData': 'ನಿಮ್ಮ ಸಂಪರ್ಕ ನಿಧಾನವಾಗಿದೆ, ಆದ್ದರಿಂದ ಪ್ರಶ್ನೆಗಳು ಸಂದರ್ಶಕರ ವೀಡಿಯೊ ಇಲ್ಲದೆ ಧ್ವನಿ ಮತ್ತು ಚಲಿಸುವ ಚಿತ್ರಗಳಲ್ಲಿ ಬರುತ್ತವೆ.',
  'qg.away': 'ಈ ವಿಂಡೋ ಮುಂದೆ ಇಲ್ಲದ ಕಾರಣ ಪ್ರಶ್ನೆ ಮರೆಮಾಡಲಾಗಿದೆ. ಮುಂದುವರಿಯಲು ಹಿಂತಿರುಗಿ.',
  'qg.lede': 'ಸಂದರ್ಶಕರು ಪ್ರತಿ ಪ್ರಶ್ನೆ ಮತ್ತು ಆಯ್ಕೆಗಳನ್ನು ಓದುತ್ತಾರೆ. ಸ್ಕ್ರೀನ್ ನೋಡಿ, ನಂತರ A, B, C ಅಥವಾ D ಟ್ಯಾಪ್ ಮಾಡಿ.',
  'qg.tapPick': 'ಅದು ಮೂಡುವುದನ್ನು ನೋಡಿ, ನಂತರ ಉತ್ತರ ಟ್ಯಾಪ್ ಮಾಡಿ.', 'qg.fixA': 'ಸಾಲು {n} ರ ಸರಿಯಾದ ಪಠ್ಯ', 'qg.fixHow': 'ಸರಿಯಾದ ಸಾಲು ಟೈಪ್ ಮಾಡಿ, ನಂತರ ಪರಿಶೀಲಿಸಿ.',
  'qg.cam': 'ಈ ಕ್ವಿಜ್‌ಗೆ ನನ್ನ ಕ್ಯಾಮೆರಾ ಬಳಸಿ (ಐಚ್ಛಿಕ)', 'qg.camD': '"ಫೋನ್ ಕಂಡಿತು, 4 ಸೆ" ನಂತಹ ಘಟನೆಗಳು ಮಾತ್ರ ದಾಖಲಾಗುತ್ತವೆ. ಯಾವುದೇ ವೀಡಿಯೊ ನಿಮ್ಮ ಫೋನ್ ಬಿಟ್ಟು ಹೋಗುವುದಿಲ್ಲ. ಕ್ಯಾಮೆರಾ ಇಲ್ಲದಿದ್ದರೆ ಏನೂ ಬದಲಾಗುವುದಿಲ್ಲ.',
  'qg.camOn': 'ಕ್ಯಾಮೆರಾ ಆನ್, ಘಟನೆಗಳು ಮಾತ್ರ ದಾಖಲು', 'qg.camFail': 'ಕ್ಯಾಮೆರಾ ಲಭ್ಯವಿಲ್ಲ. ಕ್ವಿಜ್ ಅದಿಲ್ಲದೆ ಮುಂದುವರಿಯುತ್ತದೆ.',
  'qg.whyH': 'ಒಂದು ಸಣ್ಣ ಮುಂದುವರಿದ ಪ್ರಶ್ನೆ', 'qg.whyD': 'ಒಂದು ವಾಕ್ಯ ಹೇಳಿ ಅಥವಾ ಬರೆಯಿರಿ. ಇದು ತಿಳುವಳಿಕೆ ಪರಿಶೀಲಿಸುತ್ತದೆ, ಅಂಕ ಕಳೆಯುವುದಿಲ್ಲ.',
  'qg.whySkip': 'ಬಿಟ್ಟುಬಿಡಿ', 'qg.whySend': 'ಕಳುಹಿಸಿ', 'qg.whyThanks': 'ಧನ್ಯವಾದ, ಗಮನಿಸಲಾಗಿದೆ.',
  'qg.confH': 'ನಾವು ಎಷ್ಟು ಖಚಿತ', 'qg.conf.high': 'ಹೆಚ್ಚಿನ ವಿಶ್ವಾಸ', 'qg.conf.medium': 'ಮಧ್ಯಮ ವಿಶ್ವಾಸ', 'qg.conf.low': 'ಕಡಿಮೆ ವಿಶ್ವಾಸ',
  'qg.confD': 'ವಿಶ್ವಾಸ ನಿಮ್ಮ ಮಟ್ಟದಿಂದ ಬೇರೆ. ಉತ್ತರ ಸರಿ ಆದರೆ ಮುಂದಿನ ಪ್ರಶ್ನೆ ಹೊಂದದಿದ್ದಾಗ ಅಥವಾ ಸಮಯದ ಮಾದರಿ ಪರಿಶೀಲನೆಗೆ ಯೋಗ್ಯವಾದಾಗ ಇದು ಇಳಿಯುತ್ತದೆ. ಮಟ್ಟವನ್ನು ಎಂದಿಗೂ ಇಳಿಸುವುದಿಲ್ಲ.',
  'qg.personal': 'ನಿಮ್ಮ ಸ್ವಂತ ಕೆಲಸದ ಬಗ್ಗೆ',
  'item.k.fixline': 'ಸಾಲು ಸರಿಪಡಿಸಿ', 'item.k.livechart': 'ನೇರ ಚಾರ್ಟ್', 'item.k.livelog': 'ನೇರ ಲಾಗ್', 'item.k.hotspot': 'ದೋಷ ಹುಡುಕಿ',
}
// event names shown in the integrity timeline, with the innocent causes a reviewer should keep in mind
const EV = {
  en: { captions_used: 'Turned captions on (never penalised)', replay: 'Replayed a question (never penalised)', text_mode: 'Chose text mode (accessibility or offline)',
    a11y_mode: 'Accessibility setting on (never penalised)', phone_in_frame: 'Possible phone use: a phone was seen in the camera', head_down_idle: 'Looked down several times while the screen was idle',
    camera_covered: 'Camera covered or very dark', timing_pattern: 'Timing pattern: screen idle or away, then a fast correct answer to a hard question' },
  hi: { captions_used: 'कैप्शन चालू किए (कभी दंड नहीं)', replay: 'सवाल दोबारा सुना (कभी दंड नहीं)', text_mode: 'टेक्स्ट मोड चुना (सुलभता या ऑफ़लाइन)',
    a11y_mode: 'सुलभता सेटिंग चालू (कभी दंड नहीं)', phone_in_frame: 'फ़ोन का संभावित इस्तेमाल: कैमरे में फ़ोन दिखा', head_down_idle: 'स्क्रीन खाली रहते हुए कई बार नीचे देखा',
    camera_covered: 'कैमरा ढका या बहुत अँधेरा', timing_pattern: 'समय का पैटर्न: स्क्रीन खाली या दूर, फिर कठिन सवाल का तेज़ सही जवाब' },
  kn: { captions_used: 'ಶೀರ್ಷಿಕೆ ಆನ್ ಮಾಡಿದರು (ದಂಡವಿಲ್ಲ)', replay: 'ಪ್ರಶ್ನೆ ಮತ್ತೆ ಕೇಳಿದರು (ದಂಡವಿಲ್ಲ)', text_mode: 'ಪಠ್ಯ ಮೋಡ್ ಆಯ್ಕೆ (ಪ್ರವೇಶಸಾಧ್ಯತೆ ಅಥವಾ ಆಫ್‌ಲೈನ್)',
    a11y_mode: 'ಪ್ರವೇಶಸಾಧ್ಯತೆ ಸೆಟ್ಟಿಂಗ್ ಆನ್ (ದಂಡವಿಲ್ಲ)', phone_in_frame: 'ಫೋನ್ ಬಳಕೆ ಸಾಧ್ಯತೆ: ಕ್ಯಾಮೆರಾದಲ್ಲಿ ಫೋನ್ ಕಂಡಿತು', head_down_idle: 'ಸ್ಕ್ರೀನ್ ಖಾಲಿಯಿದ್ದಾಗ ಹಲವು ಬಾರಿ ಕೆಳಗೆ ನೋಡಿದರು',
    camera_covered: 'ಕ್ಯಾಮೆರಾ ಮುಚ್ಚಿದೆ ಅಥವಾ ತುಂಬಾ ಕತ್ತಲು', timing_pattern: 'ಸಮಯದ ಮಾದರಿ: ಸ್ಕ್ರೀನ್ ಖಾಲಿ ಅಥವಾ ದೂರ, ನಂತರ ಕಠಿಣ ಪ್ರಶ್ನೆಗೆ ವೇಗದ ಸರಿ ಉತ್ತರ' },
}
const WHY = {
  en: { phone_in_frame: 'Innocent causes: a phone lying on the desk in view, a calculator or remote that looks like a phone.',
    head_down_idle: 'Innocent causes: writing rough work on paper, a laptop camera placed high, reading glasses.',
    camera_covered: 'Innocent causes: a dark room, a privacy shutter, the light switching off.',
    timing_pattern: 'Innocent causes: thinking with eyes closed, working on paper, a notification, a slow phone that froze, an easy guess.' },
  hi: { phone_in_frame: 'मासूम कारण: मेज़ पर रखा फ़ोन, फ़ोन जैसा दिखने वाला कैलकुलेटर या रिमोट।',
    head_down_idle: 'मासूम कारण: कागज़ पर रफ़ काम, ऊपर लगा लैपटॉप कैमरा, पढ़ने का चश्मा।',
    camera_covered: 'मासूम कारण: अँधेरा कमरा, प्राइवेसी शटर, बत्ती बुझ जाना।',
    timing_pattern: 'मासूम कारण: आँखें बंद करके सोचना, कागज़ पर काम, कोई नोटिफ़िकेशन, अटका हुआ धीमा फ़ोन, आसान अंदाज़ा।' },
  kn: { phone_in_frame: 'ನಿರಪರಾಧ ಕಾರಣಗಳು: ಮೇಜಿನ ಮೇಲೆ ಇಟ್ಟ ಫೋನ್, ಫೋನ್‌ನಂತೆ ಕಾಣುವ ಕ್ಯಾಲ್ಕುಲೇಟರ್ ಅಥವಾ ರಿಮೋಟ್.',
    head_down_idle: 'ನಿರಪರಾಧ ಕಾರಣಗಳು: ಕಾಗದದ ಮೇಲೆ ಲೆಕ್ಕ, ಎತ್ತರದ ಲ್ಯಾಪ್‌ಟಾಪ್ ಕ್ಯಾಮೆರಾ, ಓದುವ ಕನ್ನಡಕ.',
    camera_covered: 'ನಿರಪರಾಧ ಕಾರಣಗಳು: ಕತ್ತಲೆ ಕೋಣೆ, ಪ್ರೈವಸಿ ಶಟರ್, ದೀಪ ಆರಿದ್ದು.',
    timing_pattern: 'ನಿರಪರಾಧ ಕಾರಣಗಳು: ಕಣ್ಣು ಮುಚ್ಚಿ ಯೋಚನೆ, ಕಾಗದದಲ್ಲಿ ಲೆಕ್ಕ, ನೋಟಿಫಿಕೇಶನ್, ನಿಂತುಹೋದ ನಿಧಾನ ಫೋನ್, ಸುಲಭ ಊಹೆ.' },
}
const flat = (pre, o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [pre + k, v]))
for (const [l, o] of [['en', en], ['hi', hi], ['kn', kn]]) Object.assign(o, flat('ig.ev.', EV[l]), flat('ig.why.', WHY[l]))

// confidence reasons come from the server in English (backend probes.py)
const phrases = {
  'a follow up was skipped': { hi: 'एक फ़ॉलो अप छोड़ा गया', kn: 'ಒಂದು ಮುಂದುವರಿದ ಪ್ರಶ್ನೆ ಬಿಡಲಾಯಿತು' },
  'a right answer, but the follow up did not show the reasoning': { hi: 'जवाब सही, पर फ़ॉलो अप में कारण नहीं दिखा', kn: 'ಉತ್ತರ ಸರಿ, ಆದರೆ ಮುಂದಿನ ಪ್ರಶ್ನೆಯಲ್ಲಿ ಕಾರಣ ಕಾಣಲಿಲ್ಲ' },
  'a follow up showed the reasoning': { hi: 'फ़ॉलो अप में कारण दिखा', kn: 'ಮುಂದಿನ ಪ್ರಶ್ನೆಯಲ್ಲಿ ಕಾರಣ ಕಂಡಿತು' },
  'timing pattern worth a look: idle or away, then a fast correct answer': { hi: 'समय का पैटर्न देखने लायक: स्क्रीन खाली या दूर, फिर तेज़ सही जवाब', kn: 'ಸಮಯದ ಮಾದರಿ ಪರಿಶೀಲನೆಗೆ: ಖಾಲಿ ಅಥವಾ ದೂರ, ನಂತರ ವೇಗದ ಸರಿ ಉತ್ತರ' },
}

export default { en, hi, kn, phrases }
