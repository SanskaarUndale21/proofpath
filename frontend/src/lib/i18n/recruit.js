// Shared recruiter strings (Foundation): tabs, stage labels, blind and reveal words, reason codes, kit words.
// Keys are namespaced r.*. Package modules (r_jobs.js, r_dossier.js, ...) hold their own rj./rd./rc./rt./rtl./ri. keys.
// Every key exists in en, hi and kn. No em dashes.
const m = {
  en: {
    'r.tab.home': 'Home', 'r.tab.jobs': 'Jobs', 'r.tab.talent': 'Talent', 'r.tab.insights': 'Insights', 'r.tab.account': 'Account',
    'r.tab.students': 'Students', 'r.tab.drives': 'Drives',

    'r.stage.applied': 'Applied', 'r.stage.review': 'In review', 'r.stage.interview': 'AI interview', 'r.stage.shortlisted': 'Shortlisted',
    'r.stage.panel': 'Team interview', 'r.stage.offer': 'Offer', 'r.stage.hired': 'Hired', 'r.stage.not_now': 'Not selected',
    'r.stage.withdrawn': 'Withdrew',

    'r.blind.badge': 'Blind', 'r.blind.title': 'Name hidden', 'r.blind.body': 'You see proof, not the person. Name, college, marks and contact stay hidden until you reveal, from Shortlisted on, with a reason.',
    'r.blind.revealed': 'Name revealed', 'r.blind.reveal': 'Reveal name', 'r.blind.revealTitle': 'Reveal this candidate?',
    'r.blind.revealBody': 'The reveal is logged with your reason and the candidate is told. It cannot be undone.',
    'r.blind.notYet': 'You can reveal from Shortlisted on.', 'r.blind.alias': 'Candidate {a}',

    'r.reason.skill_level': 'Skill level below what the job needs', 'r.reason.must_have': 'A must-have skill is not proven yet',
    'r.reason.stronger': 'Others showed stronger proof', 'r.reason.knockout': 'Did not meet a job requirement',
    'r.reason.role_closed': 'The job is closed or filled', 'r.reason.integrity': 'The proof could not be trusted',
    'r.reason.withdrew': 'The candidate withdrew', 'r.reason.offer_declined': 'The offer was declined', 'r.reason.other': 'Other reason',
    'r.reason.panel': 'Schedule a team interview', 'r.reason.offer': 'Prepare an offer', 'r.reason.background': 'Background check',

    'r.kit.retry': 'Try again', 'r.kit.loadFail': 'Could not load', 'r.kit.close': 'Close', 'r.kit.cancel': 'Cancel', 'r.kit.confirm': 'Confirm',
    'r.kit.reason': 'Reason', 'r.kit.pickReason': 'Pick a reason', 'r.kit.note': 'Note (optional)', 'r.kit.search': 'Search',
    'r.kit.noRows': 'Nothing here yet', 'r.kit.score': 'score', 'r.kit.loading': 'Loading',
    'r.soon.title': 'Coming next', 'r.soon.body': 'This page is being built. Use Jobs to review applicants for now.', 'r.soon.jobs': 'Open jobs',
    'r.moved': 'This page moved.',
  },
  hi: {
    'r.tab.home': 'होम', 'r.tab.jobs': 'नौकरियाँ', 'r.tab.talent': 'प्रतिभा', 'r.tab.insights': 'जानकारी', 'r.tab.account': 'खाता',
    'r.tab.students': 'छात्र', 'r.tab.drives': 'ड्राइव',

    'r.stage.applied': 'आवेदन किया', 'r.stage.review': 'जाँच में', 'r.stage.interview': 'AI इंटरव्यू', 'r.stage.shortlisted': 'शॉर्टलिस्ट',
    'r.stage.panel': 'टीम इंटरव्यू', 'r.stage.offer': 'ऑफ़र', 'r.stage.hired': 'नौकरी मिली', 'r.stage.not_now': 'इस बार नहीं चुना',
    'r.stage.withdrawn': 'वापस लिया',

    'r.blind.badge': 'नाम छिपा', 'r.blind.title': 'नाम छिपा है', 'r.blind.body': 'आप सबूत देखते हैं, व्यक्ति नहीं। नाम, कॉलेज, अंक और संपर्क तब तक छिपे रहते हैं जब तक आप शॉर्टलिस्ट के बाद कारण देकर नाम नहीं खोलते।',
    'r.blind.revealed': 'नाम खोला गया', 'r.blind.reveal': 'नाम खोलें', 'r.blind.revealTitle': 'इस उम्मीदवार का नाम खोलें?',
    'r.blind.revealBody': 'नाम खोलना आपके कारण के साथ दर्ज होता है और उम्मीदवार को बताया जाता है। इसे वापस नहीं किया जा सकता।',
    'r.blind.notYet': 'शॉर्टलिस्ट के बाद नाम खोल सकते हैं।', 'r.blind.alias': 'उम्मीदवार {a}',

    'r.reason.skill_level': 'कौशल का स्तर नौकरी की ज़रूरत से कम', 'r.reason.must_have': 'ज़रूरी कौशल अभी साबित नहीं',
    'r.reason.stronger': 'दूसरों ने बेहतर सबूत दिखाया', 'r.reason.knockout': 'नौकरी की एक शर्त पूरी नहीं हुई',
    'r.reason.role_closed': 'नौकरी बंद या भर गई', 'r.reason.integrity': 'सबूत पर भरोसा नहीं हो सका',
    'r.reason.withdrew': 'उम्मीदवार ने वापस लिया', 'r.reason.offer_declined': 'ऑफ़र मना किया गया', 'r.reason.other': 'अन्य कारण',
    'r.reason.panel': 'टीम इंटरव्यू तय करना', 'r.reason.offer': 'ऑफ़र तैयार करना', 'r.reason.background': 'बैकग्राउंड जाँच',

    'r.kit.retry': 'फिर कोशिश करें', 'r.kit.loadFail': 'लोड नहीं हुआ', 'r.kit.close': 'बंद करें', 'r.kit.cancel': 'रद्द करें', 'r.kit.confirm': 'पक्का करें',
    'r.kit.reason': 'कारण', 'r.kit.pickReason': 'कारण चुनें', 'r.kit.note': 'नोट (ज़रूरी नहीं)', 'r.kit.search': 'खोजें',
    'r.kit.noRows': 'अभी यहाँ कुछ नहीं', 'r.kit.score': 'स्कोर', 'r.kit.loading': 'लोड हो रहा है',
    'r.soon.title': 'जल्द आ रहा है', 'r.soon.body': 'यह पेज बन रहा है। अभी आवेदन देखने के लिए नौकरियाँ खोलें।', 'r.soon.jobs': 'नौकरियाँ खोलें',
    'r.moved': 'यह पेज बदल गया है।',
  },
  kn: {
    'r.tab.home': 'ಮುಖಪುಟ', 'r.tab.jobs': 'ಉದ್ಯೋಗಗಳು', 'r.tab.talent': 'ಪ್ರತಿಭೆ', 'r.tab.insights': 'ಒಳನೋಟ', 'r.tab.account': 'ಖಾತೆ',
    'r.tab.students': 'ವಿದ್ಯಾರ್ಥಿಗಳು', 'r.tab.drives': 'ಡ್ರೈವ್‌ಗಳು',

    'r.stage.applied': 'ಅರ್ಜಿ ಸಲ್ಲಿಸಿದೆ', 'r.stage.review': 'ಪರಿಶೀಲನೆಯಲ್ಲಿ', 'r.stage.interview': 'AI ಸಂದರ್ಶನ', 'r.stage.shortlisted': 'ಶಾರ್ಟ್‌ಲಿಸ್ಟ್',
    'r.stage.panel': 'ತಂಡದ ಸಂದರ್ಶನ', 'r.stage.offer': 'ಆಫರ್', 'r.stage.hired': 'ಆಯ್ಕೆಯಾಗಿದೆ', 'r.stage.not_now': 'ಈ ಬಾರಿ ಆಯ್ಕೆಯಾಗಿಲ್ಲ',
    'r.stage.withdrawn': 'ಹಿಂತೆಗೆದಿದೆ',

    'r.blind.badge': 'ಹೆಸರು ಮರೆ', 'r.blind.title': 'ಹೆಸರು ಮರೆಮಾಡಲಾಗಿದೆ', 'r.blind.body': 'ನೀವು ವ್ಯಕ್ತಿಯನ್ನಲ್ಲ, ಪುರಾವೆಯನ್ನು ನೋಡುತ್ತೀರಿ. ಶಾರ್ಟ್‌ಲಿಸ್ಟ್ ನಂತರ ಕಾರಣ ಕೊಟ್ಟು ತೆರೆಯುವವರೆಗೆ ಹೆಸರು, ಕಾಲೇಜು, ಅಂಕ ಮತ್ತು ಸಂಪರ್ಕ ಮರೆಯಾಗಿರುತ್ತವೆ.',
    'r.blind.revealed': 'ಹೆಸರು ತೆರೆಯಲಾಗಿದೆ', 'r.blind.reveal': 'ಹೆಸರು ತೆರೆಯಿರಿ', 'r.blind.revealTitle': 'ಈ ಅಭ್ಯರ್ಥಿಯ ಹೆಸರು ತೆರೆಯಬೇಕೆ?',
    'r.blind.revealBody': 'ಹೆಸರು ತೆರೆಯುವುದು ನಿಮ್ಮ ಕಾರಣದೊಂದಿಗೆ ದಾಖಲಾಗುತ್ತದೆ ಮತ್ತು ಅಭ್ಯರ್ಥಿಗೆ ತಿಳಿಸಲಾಗುತ್ತದೆ. ಇದನ್ನು ಹಿಂಪಡೆಯಲು ಆಗದು.',
    'r.blind.notYet': 'ಶಾರ್ಟ್‌ಲಿಸ್ಟ್ ನಂತರ ಹೆಸರು ತೆರೆಯಬಹುದು.', 'r.blind.alias': 'ಅಭ್ಯರ್ಥಿ {a}',

    'r.reason.skill_level': 'ಕೌಶಲ ಮಟ್ಟ ಉದ್ಯೋಗಕ್ಕೆ ಬೇಕಾದಷ್ಟಿಲ್ಲ', 'r.reason.must_have': 'ಅಗತ್ಯ ಕೌಶಲ ಇನ್ನೂ ಸಾಬೀತಾಗಿಲ್ಲ',
    'r.reason.stronger': 'ಇತರರು ಬಲವಾದ ಪುರಾವೆ ತೋರಿಸಿದರು', 'r.reason.knockout': 'ಉದ್ಯೋಗದ ಒಂದು ಷರತ್ತು ಪೂರೈಸಿಲ್ಲ',
    'r.reason.role_closed': 'ಉದ್ಯೋಗ ಮುಚ್ಚಿದೆ ಅಥವಾ ಭರ್ತಿಯಾಗಿದೆ', 'r.reason.integrity': 'ಪುರಾವೆಯನ್ನು ನಂಬಲಾಗಲಿಲ್ಲ',
    'r.reason.withdrew': 'ಅಭ್ಯರ್ಥಿ ಹಿಂತೆಗೆದರು', 'r.reason.offer_declined': 'ಆಫರ್ ನಿರಾಕರಿಸಲಾಯಿತು', 'r.reason.other': 'ಇತರ ಕಾರಣ',
    'r.reason.panel': 'ತಂಡದ ಸಂದರ್ಶನ ನಿಗದಿ', 'r.reason.offer': 'ಆಫರ್ ಸಿದ್ಧಪಡಿಸುವುದು', 'r.reason.background': 'ಹಿನ್ನೆಲೆ ಪರಿಶೀಲನೆ',

    'r.kit.retry': 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ', 'r.kit.loadFail': 'ಲೋಡ್ ಆಗಲಿಲ್ಲ', 'r.kit.close': 'ಮುಚ್ಚಿ', 'r.kit.cancel': 'ರದ್ದು', 'r.kit.confirm': 'ಖಚಿತಪಡಿಸಿ',
    'r.kit.reason': 'ಕಾರಣ', 'r.kit.pickReason': 'ಕಾರಣ ಆರಿಸಿ', 'r.kit.note': 'ಟಿಪ್ಪಣಿ (ಐಚ್ಛಿಕ)', 'r.kit.search': 'ಹುಡುಕಿ',
    'r.kit.noRows': 'ಇಲ್ಲಿ ಇನ್ನೂ ಏನೂ ಇಲ್ಲ', 'r.kit.score': 'ಅಂಕ', 'r.kit.loading': 'ಲೋಡ್ ಆಗುತ್ತಿದೆ',
    'r.soon.title': 'ಶೀಘ್ರದಲ್ಲಿ', 'r.soon.body': 'ಈ ಪುಟ ತಯಾರಾಗುತ್ತಿದೆ. ಸದ್ಯಕ್ಕೆ ಅರ್ಜಿಗಳನ್ನು ನೋಡಲು ಉದ್ಯೋಗಗಳನ್ನು ತೆರೆಯಿರಿ.', 'r.soon.jobs': 'ಉದ್ಯೋಗಗಳನ್ನು ತೆರೆಯಿರಿ',
    'r.moved': 'ಈ ಪುಟ ಬದಲಾಗಿದೆ.',
  },
}
export default m
