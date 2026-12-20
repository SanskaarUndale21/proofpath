// Trust and integrations: learner notification settings (tr.np.), sharing and the public profile (tr.sh., tr.pf., tr.pdf.),
// recruiter notifications log (tr.rn.), integrations (tr.ig.), placement overview (tr.co.), events (tr.ev.), statuses (tr.st.).
// Every key in en, hi and kn. No em dashes.
const en = {
  // events and delivery statuses
  'tr.ev.application_received': 'Application received', 'tr.ev.interview_invite': 'AI interview invite', 'tr.ev.technical_invite': 'Technical round invite',
  'tr.ev.slot_offer': 'Interview times to pick', 'tr.ev.slot_booked': 'Interview booked', 'tr.ev.shortlisted': 'Shortlisted', 'tr.ev.offer': 'Offer',
  'tr.ev.rejection': 'Not selected, with feedback', 'tr.ev.invite_to_apply': 'Invite to apply', 'tr.ev.other': 'Update',
  'tr.ch.inapp': 'In the app', 'tr.ch.email': 'Email', 'tr.ch.whatsapp': 'WhatsApp', 'tr.ch.sms': 'SMS',
  'tr.st.sent': 'Sent', 'tr.st.queued': 'Waiting', 'tr.st.retry': 'Will retry', 'tr.st.failed': 'Failed', 'tr.st.skip_prov': 'Skipped: channel not set up',
  'tr.st.skip_addr': 'Skipped: no address', 'tr.st.dry': 'Logged (test mode)', 'tr.st.delivered': 'Delivered',

  // learner: notification settings
  'tr.np.title': 'Notifications', 'tr.np.sub': 'Choose how we tell you about interviews, offers and feedback. Every update is always in your app inbox too.',
  'tr.np.channels': 'Channels', 'tr.np.always': 'Always on',
  'tr.np.off': 'Not set up on this server yet. You still get every update in the app.', 'tr.np.dry': 'Test mode: messages are logged, not sent.',
  'tr.np.email': 'Email address', 'tr.np.phone': 'Mobile number', 'tr.np.phoneHint': '10 digits. Used only for the updates you turn on.',
  'tr.np.lang': 'Language of messages', 'tr.np.events': 'What to send outside the app',
  'tr.np.consent': 'When you turn on WhatsApp or SMS, you agree that ProofPath may message this number about your applications. Turn it off any time.',
  'tr.np.save': 'Save', 'tr.np.saved': 'Saved', 'tr.np.log': 'Recent messages', 'tr.np.logEmpty': 'Nothing sent yet.', 'tr.np.back': 'Me',

  // learner: share
  'tr.sh.title': 'Share your proof', 'tr.sh.sub': 'A public page with only what you choose. It stays off until you turn it on.',
  'tr.sh.on': 'Your public page is on', 'tr.sh.off': 'Your public page is off', 'tr.sh.turnOn': 'Turn on', 'tr.sh.turnOff': 'Turn off',
  'tr.sh.link': 'Your link', 'tr.sh.slug': 'Link name', 'tr.sh.headline': 'One line about you',
  'tr.sh.headPh': 'Example: Learning data analysis, open to internships in Mysuru',
  'tr.sh.show': 'Show on the page', 'tr.sh.f.name': 'My name', 'tr.sh.f.role': 'My target job', 'tr.sh.f.skills': 'Proven skills',
  'tr.sh.f.evidence': 'How each skill was proven', 'tr.sh.f.credential': 'Signed credential and verify code',
  'tr.sh.never': 'Never shown: email, phone, college, marks, face data, interview words or resume.',
  'tr.sh.save': 'Save', 'tr.sh.saved': 'Saved', 'tr.sh.copy': 'Copy link', 'tr.sh.copied': 'Link copied', 'tr.sh.open': 'Open page',
  'tr.sh.linkedin': 'Add to LinkedIn', 'tr.sh.liHint': 'Opens LinkedIn with the credential name, ID and verify link filled in.',
  'tr.sh.pdf': 'Download PDF', 'tr.sh.preview': 'Preview', 'tr.sh.previewOff': 'Only you can see this preview while the page is off.',
  'tr.sh.noCred': 'No signed credential yet. Prove a skill to get one.', 'tr.sh.prove': 'Prove a skill',

  // public profile
  'tr.pf.anon': 'A ProofPath learner', 'tr.pf.for': 'Target job: {r}', 'tr.pf.skills': 'Proven skills', 'tr.pf.by': 'Proven by',
  'tr.pf.level.1': 'Basic', 'tr.pf.level.2': 'Working', 'tr.pf.level.3': 'Strong', 'tr.pf.level.4': 'Expert',
  'tr.pf.cred': 'Signed credential', 'tr.pf.valid': 'Signature valid', 'tr.pf.invalid': 'Could not verify',
  'tr.pf.issued': 'Issued {d}', 'tr.pf.until': 'Valid until {d}', 'tr.pf.code': 'Verify code', 'tr.pf.verify': 'Verify this credential',
  'tr.pf.fit': '{m} of {n} skills the job needs', 'tr.pf.scan': 'Scan to verify',
  'tr.pf.notFound': 'This profile is not shared', 'tr.pf.notFoundB': 'The person may have turned sharing off, or the link has a typo.',
  'tr.pf.what': 'What is ProofPath?',
  'tr.pf.whatB': 'People prove skills by doing the work: challenges, interviews and projects, in English, Hindi or Kannada. Each level links to its evidence and the credential is signed, so anyone can check it.',
  'tr.pf.more': 'Learn more', 'tr.pf.none': 'No proven skills to show yet.',

  // PDF certificate
  'tr.pdf.title': 'Skills credential', 'tr.pdf.issuer': 'Issued by {i}', 'tr.pdf.verifyAt': 'Verify at {u}', 'tr.pdf.code': 'Code {c}',
  'tr.pdf.footer': 'This certificate summarises a digitally signed credential. Check it with the code or the QR.', 'tr.pdf.making': 'Making PDF',

  // me links
  'tr.me.notif': 'Notifications', 'tr.me.share': 'Share your proof',

  // recruiter: notifications log
  'tr.rn.title': 'Notifications sent',
  'tr.rn.sub': 'Every update to candidates, in the app and by email, WhatsApp or SMS. Candidates appear by code name; addresses and message text stay private.',
  'tr.rn.providers': 'Delivery channels', 'tr.rn.mode.live': 'On', 'tr.rn.mode.off': 'Off: no provider key', 'tr.rn.mode.dry_run': 'Test mode',
  'tr.rn.col.when': 'When', 'tr.rn.col.who': 'Candidate', 'tr.rn.col.event': 'Update', 'tr.rn.col.channel': 'Channel', 'tr.rn.col.status': 'Status',
  'tr.rn.col.tries': 'Tries', 'tr.rn.all': 'All', 'tr.rn.process': 'Retry waiting now', 'tr.rn.processed': 'Done: {n} handled',
  'tr.rn.empty': 'No notifications yet.', 'tr.rn.envH': 'Turn on a channel',
  'tr.rn.envB': 'Set the keys on the server and restart it. Email: RESEND_API_KEY or SMTP_HOST. WhatsApp: WHATSAPP_TOKEN and WHATSAPP_PHONE_ID, or MSG91_AUTH_KEY and MSG91_WHATSAPP_NUMBER. SMS: MSG91_AUTH_KEY and MSG91_SMS_TEMPLATE_ID.',

  // recruiter: integrations
  'tr.ig.title': 'Integrations', 'tr.ig.sub': 'Send hiring events to your ATS and export pipelines in its format. Candidates stay blind until you reveal them.',
  'tr.ig.hookH': 'Webhook', 'tr.ig.url': 'Endpoint URL (https)', 'tr.ig.events': 'Events', 'tr.ig.active': 'Active',
  'tr.ig.ev.application.created': 'New application', 'tr.ig.ev.application.stage_changed': 'Stage change', 'tr.ig.ev.offer.created': 'Offer made', 'tr.ig.ev.ping': 'Test',
  'tr.ig.save': 'Save webhook', 'tr.ig.saved': 'Webhook saved', 'tr.ig.secret': 'Signing secret',
  'tr.ig.secretOnce': 'Copy this secret now. It will not be shown again.', 'tr.ig.rotate': 'New secret',
  'tr.ig.rotateQ': 'Make a new secret? The old one stops working at once.', 'tr.ig.test': 'Send test', 'tr.ig.testDone': 'Test: {s}',
  'tr.ig.adminOnly': 'Only an admin can change integrations.',
  'tr.ig.sigHow': 'Each request carries X-ProofPath-Signature: t=time,v1=HMAC-SHA256 of "time.body" with your secret. Reject it if it does not match or is older than 5 minutes.',
  'tr.ig.docs': 'Payload fields, retries and the Greenhouse, Lever and Zoho Recruit mapping are in docs/ATS.md.',
  'tr.ig.log': 'Deliveries', 'tr.ig.logEmpty': 'No deliveries yet.', 'tr.ig.retry': 'Retry',
  'tr.ig.col.event': 'Event', 'tr.ig.col.status': 'Status', 'tr.ig.col.code': 'HTTP', 'tr.ig.col.tries': 'Tries', 'tr.ig.col.when': 'When',
  'tr.ig.csvH': 'Export to an ATS', 'tr.ig.csvB': 'A CSV shaped for the ATS import. Names only for revealed candidates; blind rows carry the code name.',
  'tr.ig.job': 'Job', 'tr.ig.fmt': 'Format', 'tr.ig.fmt.generic': 'Generic', 'tr.ig.fmt.greenhouse': 'Greenhouse', 'tr.ig.fmt.lever': 'Lever',
  'tr.ig.fmt.zoho': 'Zoho Recruit', 'tr.ig.download': 'Download CSV', 'tr.ig.notifLink': 'See notifications sent', 'tr.ig.noJobs': 'No jobs yet.',

  // recruiter account cards
  'tr.acc.notifT': 'Notifications', 'tr.acc.notifB': 'What candidates were told, on which channel, and whether it arrived.',
  'tr.acc.intT': 'Integrations', 'tr.acc.intB': 'Webhooks to your ATS and CSV export in Greenhouse, Lever or Zoho format.',

  // placement overview
  'tr.co.title': 'Placement overview', 'tr.co.link': 'Overview',
  'tr.co.sub': 'Batch progress, how ready students are, and campus drives. Only students who share progress with the cell are counted.',
  'tr.co.students': 'Students', 'tr.co.ready': 'Ready for their role', 'tr.co.near': 'One skill short', 'tr.co.far': 'Further to go',
  'tr.co.offers': 'Offers', 'tr.co.stuck': 'Stuck 14+ days', 'tr.co.applied': 'Applied to a job',
  'tr.co.distH': 'Readiness distribution', 'tr.co.distB': 'How close each student is to the skills of their own target job.', 'tr.co.bucket': '{a} to {b}%',
  'tr.co.batchH': 'Batch progress', 'tr.co.col.batch': 'Batch', 'tr.co.col.students': 'Students', 'tr.co.col.readiness': 'Avg readiness',
  'tr.co.col.ready': 'Ready', 'tr.co.col.applied': 'Applied', 'tr.co.col.offers': 'Offers', 'tr.co.col.stuck': 'Stuck', 'tr.co.col.spread': 'Spread',
  'tr.co.small': 'Fewer than {n} students: averages hidden', 'tr.co.notGiven': 'Not given',
  'tr.co.drivesH': 'Campus drives', 'tr.co.drivesEmpty': 'No drives yet. Employers invite your students to drives.', 'tr.co.cap': 'Capacity {n}',
  'tr.co.regBy': 'Register by {d}',
  'tr.co.fs.nominated': 'Nominated', 'tr.co.fs.invited': 'Invited', 'tr.co.fs.registered': 'Registered', 'tr.co.fs.started': 'Started',
  'tr.co.fs.proved': 'Proved', 'tr.co.fs.interviewed': 'Interviewed', 'tr.co.fs.offered': 'Offered',
  'tr.co.missingH': 'Skills to teach next', 'tr.co.missingRow': '{n} students one or more skills short', 'tr.co.exportH': 'Export',
  'tr.co.exp.students': 'Students (CSV)', 'tr.co.exp.batches': 'Batches (CSV)', 'tr.co.exp.drives': 'Drives (CSV)',
  'tr.co.toStudents': 'Student list', 'tr.co.excluded': '{n} students have not agreed to share progress and are not counted.',
}

const hi = {
  // events and delivery statuses
  'tr.ev.application_received': 'आवेदन मिला', 'tr.ev.interview_invite': 'AI इंटरव्यू का न्योता', 'tr.ev.technical_invite': 'टेक्निकल राउंड का न्योता',
  'tr.ev.slot_offer': 'इंटरव्यू का समय चुनें', 'tr.ev.slot_booked': 'इंटरव्यू तय हुआ', 'tr.ev.shortlisted': 'शॉर्टलिस्ट हुए', 'tr.ev.offer': 'ऑफ़र',
  'tr.ev.rejection': 'चयन नहीं हुआ, फ़ीडबैक के साथ', 'tr.ev.invite_to_apply': 'आवेदन का न्योता', 'tr.ev.other': 'अपडेट',
  'tr.ch.inapp': 'ऐप में', 'tr.ch.email': 'ईमेल', 'tr.ch.whatsapp': 'WhatsApp', 'tr.ch.sms': 'SMS',
  'tr.st.sent': 'भेजा गया', 'tr.st.queued': 'इंतज़ार में', 'tr.st.retry': 'फिर कोशिश होगी', 'tr.st.failed': 'विफल', 'tr.st.skip_prov': 'छोड़ा गया: चैनल सेट नहीं है',
  'tr.st.skip_addr': 'छोड़ा गया: पता नहीं है', 'tr.st.dry': 'दर्ज किया (टेस्ट मोड)', 'tr.st.delivered': 'पहुँच गया',

  // learner: notification settings
  'tr.np.title': 'सूचनाएँ', 'tr.np.sub': 'चुनें कि इंटरव्यू, ऑफ़र और फ़ीडबैक की खबर हम आपको कैसे दें। हर अपडेट आपके ऐप इनबॉक्स में भी हमेशा रहता है।',
  'tr.np.channels': 'चैनल', 'tr.np.always': 'हमेशा चालू',
  'tr.np.off': 'इस सर्वर पर अभी सेट नहीं है। आपको हर अपडेट ऐप में फिर भी मिलेगा।', 'tr.np.dry': 'टेस्ट मोड: संदेश दर्ज होते हैं, भेजे नहीं जाते।',
  'tr.np.email': 'ईमेल पता', 'tr.np.phone': 'मोबाइल नंबर', 'tr.np.phoneHint': '10 अंक। सिर्फ़ उन अपडेट के लिए जो आप चालू करें।',
  'tr.np.lang': 'संदेशों की भाषा', 'tr.np.events': 'ऐप के बाहर क्या भेजें',
  'tr.np.consent': 'WhatsApp या SMS चालू करने पर आप मानते हैं कि ProofPath आपके आवेदनों के बारे में इस नंबर पर संदेश भेज सकता है। कभी भी बंद करें।',
  'tr.np.save': 'सेव करें', 'tr.np.saved': 'सेव हो गया', 'tr.np.log': 'हाल के संदेश', 'tr.np.logEmpty': 'अभी कुछ नहीं भेजा गया।', 'tr.np.back': 'मैं',

  // learner: share
  'tr.sh.title': 'अपना सबूत शेयर करें', 'tr.sh.sub': 'एक सार्वजनिक पेज, जिस पर सिर्फ़ वही होगा जो आप चुनें। जब तक आप चालू न करें, यह बंद रहता है।',
  'tr.sh.on': 'आपका सार्वजनिक पेज चालू है', 'tr.sh.off': 'आपका सार्वजनिक पेज बंद है', 'tr.sh.turnOn': 'चालू करें', 'tr.sh.turnOff': 'बंद करें',
  'tr.sh.link': 'आपका लिंक', 'tr.sh.slug': 'लिंक का नाम', 'tr.sh.headline': 'आपके बारे में एक लाइन',
  'tr.sh.headPh': 'उदाहरण: डेटा एनालिसिस सीख रहा हूँ, मैसूरु में इंटर्नशिप के लिए तैयार',
  'tr.sh.show': 'पेज पर दिखाएँ', 'tr.sh.f.name': 'मेरा नाम', 'tr.sh.f.role': 'मेरी लक्ष्य नौकरी', 'tr.sh.f.skills': 'साबित कौशल',
  'tr.sh.f.evidence': 'हर कौशल कैसे साबित हुआ', 'tr.sh.f.credential': 'साइन किया हुआ क्रेडेंशियल और वेरिफ़ाई कोड',
  'tr.sh.never': 'कभी नहीं दिखेगा: ईमेल, फ़ोन, कॉलेज, अंक, चेहरे का डेटा, इंटरव्यू के शब्द या रिज़्यूमे।',
  'tr.sh.save': 'सेव करें', 'tr.sh.saved': 'सेव हो गया', 'tr.sh.copy': 'लिंक कॉपी करें', 'tr.sh.copied': 'लिंक कॉपी हो गया', 'tr.sh.open': 'पेज खोलें',
  'tr.sh.linkedin': 'LinkedIn में जोड़ें', 'tr.sh.liHint': 'LinkedIn खुलेगा, जिसमें क्रेडेंशियल का नाम, ID और वेरिफ़ाई लिंक पहले से भरे होंगे।',
  'tr.sh.pdf': 'PDF डाउनलोड करें', 'tr.sh.preview': 'प्रीव्यू', 'tr.sh.previewOff': 'पेज बंद रहने तक यह प्रीव्यू सिर्फ़ आप देख सकते हैं।',
  'tr.sh.noCred': 'अभी कोई साइन किया हुआ क्रेडेंशियल नहीं है। इसे पाने के लिए कोई कौशल साबित करें।', 'tr.sh.prove': 'कौशल साबित करें',

  // public profile
  'tr.pf.anon': 'एक ProofPath शिक्षार्थी', 'tr.pf.for': 'लक्ष्य नौकरी: {r}', 'tr.pf.skills': 'साबित कौशल', 'tr.pf.by': 'किससे साबित हुआ',
  'tr.pf.level.1': 'शुरुआती', 'tr.pf.level.2': 'कामकाजी', 'tr.pf.level.3': 'मज़बूत', 'tr.pf.level.4': 'विशेषज्ञ',
  'tr.pf.cred': 'साइन किया हुआ क्रेडेंशियल', 'tr.pf.valid': 'हस्ताक्षर सही है', 'tr.pf.invalid': 'जाँच नहीं हो सकी',
  'tr.pf.issued': 'जारी: {d}', 'tr.pf.until': '{d} तक मान्य', 'tr.pf.code': 'वेरिफ़ाई कोड', 'tr.pf.verify': 'इस क्रेडेंशियल की जाँच करें',
  'tr.pf.fit': 'नौकरी के लिए ज़रूरी {n} में से {m} कौशल', 'tr.pf.scan': 'जाँचने के लिए स्कैन करें',
  'tr.pf.notFound': 'यह प्रोफ़ाइल शेयर नहीं की गई है', 'tr.pf.notFoundB': 'हो सकता है व्यक्ति ने शेयरिंग बंद कर दी हो, या लिंक में गलती हो।',
  'tr.pf.what': 'ProofPath क्या है?',
  'tr.pf.whatB': 'लोग असली काम करके कौशल साबित करते हैं: चैलेंज, इंटरव्यू और प्रोजेक्ट, अंग्रेज़ी, हिंदी या कन्नड़ में। हर लेवल अपने सबूत से जुड़ा है और क्रेडेंशियल साइन किया हुआ है, ताकि कोई भी उसकी जाँच कर सके।',
  'tr.pf.more': 'और जानें', 'tr.pf.none': 'अभी दिखाने के लिए कोई साबित कौशल नहीं है।',

  // PDF certificate
  'tr.pdf.title': 'कौशल क्रेडेंशियल', 'tr.pdf.issuer': '{i} द्वारा जारी', 'tr.pdf.verifyAt': '{u} पर जाँचें', 'tr.pdf.code': 'कोड {c}',
  'tr.pdf.footer': 'यह प्रमाणपत्र डिजिटल रूप से साइन किए गए क्रेडेंशियल का सार है। कोड या QR से इसकी जाँच करें।', 'tr.pdf.making': 'PDF बन रहा है',

  // me links
  'tr.me.notif': 'सूचनाएँ', 'tr.me.share': 'अपना सबूत शेयर करें',

  // recruiter: notifications log
  'tr.rn.title': 'भेजी गई सूचनाएँ',
  'tr.rn.sub': 'उम्मीदवारों को हर अपडेट, ऐप में और ईमेल, WhatsApp या SMS से। उम्मीदवार कोड नाम से दिखते हैं; पते और संदेश का टेक्स्ट निजी रहते हैं।',
  'tr.rn.providers': 'डिलीवरी चैनल', 'tr.rn.mode.live': 'चालू', 'tr.rn.mode.off': 'बंद: प्रोवाइडर key नहीं है', 'tr.rn.mode.dry_run': 'टेस्ट मोड',
  'tr.rn.col.when': 'कब', 'tr.rn.col.who': 'उम्मीदवार', 'tr.rn.col.event': 'अपडेट', 'tr.rn.col.channel': 'चैनल', 'tr.rn.col.status': 'स्थिति',
  'tr.rn.col.tries': 'कोशिशें', 'tr.rn.all': 'सभी', 'tr.rn.process': 'इंतज़ार वाले अभी दोबारा भेजें', 'tr.rn.processed': 'हो गया: {n} संभाले गए',
  'tr.rn.empty': 'अभी कोई सूचना नहीं।', 'tr.rn.envH': 'कोई चैनल चालू करें',
  'tr.rn.envB': 'सर्वर पर keys सेट करें और उसे रीस्टार्ट करें। ईमेल: RESEND_API_KEY या SMTP_HOST। WhatsApp: WHATSAPP_TOKEN और WHATSAPP_PHONE_ID, या MSG91_AUTH_KEY और MSG91_WHATSAPP_NUMBER। SMS: MSG91_AUTH_KEY और MSG91_SMS_TEMPLATE_ID।',

  // recruiter: integrations
  'tr.ig.title': 'इंटीग्रेशन', 'tr.ig.sub': 'भर्ती के इवेंट अपने ATS को भेजें और पाइपलाइन उसी के फ़ॉर्मेट में एक्सपोर्ट करें। जब तक आप पहचान न खोलें, उम्मीदवार गुमनाम रहते हैं।',
  'tr.ig.hookH': 'वेबहुक', 'tr.ig.url': 'एंडपॉइंट URL (https)', 'tr.ig.events': 'इवेंट', 'tr.ig.active': 'चालू',
  'tr.ig.ev.application.created': 'नया आवेदन', 'tr.ig.ev.application.stage_changed': 'चरण बदला', 'tr.ig.ev.offer.created': 'ऑफ़र दिया गया', 'tr.ig.ev.ping': 'टेस्ट',
  'tr.ig.save': 'वेबहुक सेव करें', 'tr.ig.saved': 'वेबहुक सेव हो गया', 'tr.ig.secret': 'साइनिंग सीक्रेट',
  'tr.ig.secretOnce': 'यह सीक्रेट अभी कॉपी कर लें। यह दोबारा नहीं दिखेगा।', 'tr.ig.rotate': 'नया सीक्रेट',
  'tr.ig.rotateQ': 'नया सीक्रेट बनाएँ? पुराना तुरंत काम करना बंद कर देगा।', 'tr.ig.test': 'टेस्ट भेजें', 'tr.ig.testDone': 'टेस्ट: {s}',
  'tr.ig.adminOnly': 'सिर्फ़ एडमिन इंटीग्रेशन बदल सकते हैं।',
  'tr.ig.sigHow': 'हर अनुरोध में X-ProofPath-Signature: t=time,v1=HMAC-SHA256 होता है, जो आपके सीक्रेट से "time.body" पर बना है। अगर यह मेल न खाए या 5 मिनट से पुराना हो, तो उसे ठुकरा दें।',
  'tr.ig.docs': 'पेलोड फ़ील्ड, दोबारा कोशिशें और Greenhouse, Lever और Zoho Recruit की मैपिंग docs/ATS.md में हैं।',
  'tr.ig.log': 'डिलीवरी', 'tr.ig.logEmpty': 'अभी कोई डिलीवरी नहीं।', 'tr.ig.retry': 'फिर कोशिश करें',
  'tr.ig.col.event': 'इवेंट', 'tr.ig.col.status': 'स्थिति', 'tr.ig.col.code': 'HTTP', 'tr.ig.col.tries': 'कोशिशें', 'tr.ig.col.when': 'कब',
  'tr.ig.csvH': 'ATS में एक्सपोर्ट करें', 'tr.ig.csvB': 'ATS इम्पोर्ट के हिसाब से बनी CSV। नाम सिर्फ़ उन उम्मीदवारों के, जिनकी पहचान खोली गई है; गुमनाम पंक्तियों में कोड नाम होता है।',
  'tr.ig.job': 'नौकरी', 'tr.ig.fmt': 'फ़ॉर्मेट', 'tr.ig.fmt.generic': 'सामान्य', 'tr.ig.fmt.greenhouse': 'Greenhouse', 'tr.ig.fmt.lever': 'Lever',
  'tr.ig.fmt.zoho': 'Zoho Recruit', 'tr.ig.download': 'CSV डाउनलोड करें', 'tr.ig.notifLink': 'भेजी गई सूचनाएँ देखें', 'tr.ig.noJobs': 'अभी कोई नौकरी नहीं।',

  // recruiter account cards
  'tr.acc.notifT': 'सूचनाएँ', 'tr.acc.notifB': 'उम्मीदवारों को क्या बताया गया, किस चैनल पर, और क्या वह पहुँचा।',
  'tr.acc.intT': 'इंटीग्रेशन', 'tr.acc.intB': 'आपके ATS के लिए वेबहुक और Greenhouse, Lever या Zoho फ़ॉर्मेट में CSV एक्सपोर्ट।',

  // placement overview
  'tr.co.title': 'प्लेसमेंट की झलक', 'tr.co.link': 'झलक',
  'tr.co.sub': 'बैच की प्रगति, छात्र कितने तैयार हैं, और कैंपस ड्राइव। सिर्फ़ वे छात्र गिने जाते हैं जो सेल के साथ अपनी प्रगति शेयर करते हैं।',
  'tr.co.students': 'छात्र', 'tr.co.ready': 'अपनी भूमिका के लिए तैयार', 'tr.co.near': 'एक कौशल कम', 'tr.co.far': 'अभी और आगे जाना है',
  'tr.co.offers': 'ऑफ़र', 'tr.co.stuck': '14+ दिन से अटके', 'tr.co.applied': 'नौकरी के लिए आवेदन किया',
  'tr.co.distH': 'तैयारी का बँटवारा', 'tr.co.distB': 'हर छात्र अपनी लक्ष्य नौकरी के कौशल के कितना करीब है।', 'tr.co.bucket': '{a} से {b}%',
  'tr.co.batchH': 'बैच की प्रगति', 'tr.co.col.batch': 'बैच', 'tr.co.col.students': 'छात्र', 'tr.co.col.readiness': 'औसत तैयारी',
  'tr.co.col.ready': 'तैयार', 'tr.co.col.applied': 'आवेदन किया', 'tr.co.col.offers': 'ऑफ़र', 'tr.co.col.stuck': 'अटके', 'tr.co.col.spread': 'फैलाव',
  'tr.co.small': '{n} से कम छात्र: औसत छिपाए गए', 'tr.co.notGiven': 'नहीं बताया',
  'tr.co.drivesH': 'कैंपस ड्राइव', 'tr.co.drivesEmpty': 'अभी कोई ड्राइव नहीं। नियोक्ता आपके छात्रों को ड्राइव में बुलाते हैं।', 'tr.co.cap': 'क्षमता {n}',
  'tr.co.regBy': '{d} तक रजिस्टर करें',
  'tr.co.fs.nominated': 'नामांकित', 'tr.co.fs.invited': 'बुलाए गए', 'tr.co.fs.registered': 'रजिस्टर हुए', 'tr.co.fs.started': 'शुरू किया',
  'tr.co.fs.proved': 'साबित किया', 'tr.co.fs.interviewed': 'इंटरव्यू हुआ', 'tr.co.fs.offered': 'ऑफ़र मिला',
  'tr.co.missingH': 'आगे सिखाने वाले कौशल', 'tr.co.missingRow': '{n} छात्रों में एक या ज़्यादा कौशल कम', 'tr.co.exportH': 'एक्सपोर्ट',
  'tr.co.exp.students': 'छात्र (CSV)', 'tr.co.exp.batches': 'बैच (CSV)', 'tr.co.exp.drives': 'ड्राइव (CSV)',
  'tr.co.toStudents': 'छात्रों की सूची', 'tr.co.excluded': '{n} छात्रों ने प्रगति शेयर करने की सहमति नहीं दी है, इसलिए वे गिने नहीं गए।',
}

const kn = {
  // events and delivery statuses
  'tr.ev.application_received': 'ಅರ್ಜಿ ಬಂದಿದೆ', 'tr.ev.interview_invite': 'AI ಸಂದರ್ಶನಕ್ಕೆ ಆಹ್ವಾನ', 'tr.ev.technical_invite': 'ತಾಂತ್ರಿಕ ಸುತ್ತಿಗೆ ಆಹ್ವಾನ',
  'tr.ev.slot_offer': 'ಸಂದರ್ಶನದ ಸಮಯ ಆಯ್ಕೆ ಮಾಡಿ', 'tr.ev.slot_booked': 'ಸಂದರ್ಶನ ಬುಕ್ ಆಗಿದೆ', 'tr.ev.shortlisted': 'ಶಾರ್ಟ್‌ಲಿಸ್ಟ್ ಆಗಿದೆ', 'tr.ev.offer': 'ಆಫರ್',
  'tr.ev.rejection': 'ಆಯ್ಕೆಯಾಗಿಲ್ಲ, ಪ್ರತಿಕ್ರಿಯೆಯೊಂದಿಗೆ', 'tr.ev.invite_to_apply': 'ಅರ್ಜಿ ಸಲ್ಲಿಸಲು ಆಹ್ವಾನ', 'tr.ev.other': 'ಅಪ್‌ಡೇಟ್',
  'tr.ch.inapp': 'ಆ್ಯಪ್‌ನಲ್ಲಿ', 'tr.ch.email': 'ಇಮೇಲ್', 'tr.ch.whatsapp': 'WhatsApp', 'tr.ch.sms': 'SMS',
  'tr.st.sent': 'ಕಳುಹಿಸಲಾಗಿದೆ', 'tr.st.queued': 'ಕಾಯುತ್ತಿದೆ', 'tr.st.retry': 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಲಾಗುವುದು', 'tr.st.failed': 'ವಿಫಲವಾಗಿದೆ', 'tr.st.skip_prov': 'ಬಿಡಲಾಗಿದೆ: ಚಾನೆಲ್ ಸಿದ್ಧವಾಗಿಲ್ಲ',
  'tr.st.skip_addr': 'ಬಿಡಲಾಗಿದೆ: ವಿಳಾಸ ಇಲ್ಲ', 'tr.st.dry': 'ದಾಖಲಿಸಲಾಗಿದೆ (ಟೆಸ್ಟ್ ಮೋಡ್)', 'tr.st.delivered': 'ತಲುಪಿದೆ',

  // learner: notification settings
  'tr.np.title': 'ಸೂಚನೆಗಳು', 'tr.np.sub': 'ಸಂದರ್ಶನ, ಆಫರ್ ಮತ್ತು ಪ್ರತಿಕ್ರಿಯೆ ಬಗ್ಗೆ ನಾವು ನಿಮಗೆ ಹೇಗೆ ತಿಳಿಸಬೇಕು ಎಂದು ಆಯ್ಕೆ ಮಾಡಿ. ಪ್ರತಿ ಅಪ್‌ಡೇಟ್ ನಿಮ್ಮ ಆ್ಯಪ್ ಇನ್‌ಬಾಕ್ಸ್‌ನಲ್ಲಿಯೂ ಯಾವಾಗಲೂ ಇರುತ್ತದೆ.',
  'tr.np.channels': 'ಚಾನೆಲ್‌ಗಳು', 'tr.np.always': 'ಯಾವಾಗಲೂ ಆನ್',
  'tr.np.off': 'ಈ ಸರ್ವರ್‌ನಲ್ಲಿ ಇನ್ನೂ ಸಿದ್ಧಪಡಿಸಿಲ್ಲ. ಆದರೂ ಪ್ರತಿ ಅಪ್‌ಡೇಟ್ ನಿಮಗೆ ಆ್ಯಪ್‌ನಲ್ಲಿ ಸಿಗುತ್ತದೆ.', 'tr.np.dry': 'ಟೆಸ್ಟ್ ಮೋಡ್: ಸಂದೇಶಗಳನ್ನು ದಾಖಲಿಸಲಾಗುತ್ತದೆ, ಕಳುಹಿಸುವುದಿಲ್ಲ.',
  'tr.np.email': 'ಇಮೇಲ್ ವಿಳಾಸ', 'tr.np.phone': 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ', 'tr.np.phoneHint': '10 ಅಂಕಿಗಳು. ನೀವು ಆನ್ ಮಾಡುವ ಅಪ್‌ಡೇಟ್‌ಗಳಿಗೆ ಮಾತ್ರ ಬಳಸಲಾಗುತ್ತದೆ.',
  'tr.np.lang': 'ಸಂದೇಶಗಳ ಭಾಷೆ', 'tr.np.events': 'ಆ್ಯಪ್‌ನ ಹೊರಗೆ ಏನು ಕಳುಹಿಸಬೇಕು',
  'tr.np.consent': 'WhatsApp ಅಥವಾ SMS ಆನ್ ಮಾಡಿದಾಗ, ನಿಮ್ಮ ಅರ್ಜಿಗಳ ಬಗ್ಗೆ ProofPath ಈ ಸಂಖ್ಯೆಗೆ ಸಂದೇಶ ಕಳುಹಿಸಬಹುದು ಎಂದು ನೀವು ಒಪ್ಪುತ್ತೀರಿ. ಯಾವಾಗ ಬೇಕಾದರೂ ಆಫ್ ಮಾಡಿ.',
  'tr.np.save': 'ಉಳಿಸಿ', 'tr.np.saved': 'ಉಳಿಸಲಾಗಿದೆ', 'tr.np.log': 'ಇತ್ತೀಚಿನ ಸಂದೇಶಗಳು', 'tr.np.logEmpty': 'ಇನ್ನೂ ಏನೂ ಕಳುಹಿಸಿಲ್ಲ.', 'tr.np.back': 'ನಾನು',

  // learner: share
  'tr.sh.title': 'ನಿಮ್ಮ ಪುರಾವೆ ಹಂಚಿಕೊಳ್ಳಿ', 'tr.sh.sub': 'ನೀವು ಆಯ್ಕೆ ಮಾಡಿದ್ದನ್ನು ಮಾತ್ರ ತೋರಿಸುವ ಸಾರ್ವಜನಿಕ ಪುಟ. ನೀವು ಆನ್ ಮಾಡುವವರೆಗೆ ಇದು ಆಫ್ ಆಗಿರುತ್ತದೆ.',
  'tr.sh.on': 'ನಿಮ್ಮ ಸಾರ್ವಜನಿಕ ಪುಟ ಆನ್ ಆಗಿದೆ', 'tr.sh.off': 'ನಿಮ್ಮ ಸಾರ್ವಜನಿಕ ಪುಟ ಆಫ್ ಆಗಿದೆ', 'tr.sh.turnOn': 'ಆನ್ ಮಾಡಿ', 'tr.sh.turnOff': 'ಆಫ್ ಮಾಡಿ',
  'tr.sh.link': 'ನಿಮ್ಮ ಲಿಂಕ್', 'tr.sh.slug': 'ಲಿಂಕ್ ಹೆಸರು', 'tr.sh.headline': 'ನಿಮ್ಮ ಬಗ್ಗೆ ಒಂದು ಸಾಲು',
  'tr.sh.headPh': 'ಉದಾಹರಣೆ: ಡೇಟಾ ಅನಾಲಿಸಿಸ್ ಕಲಿಯುತ್ತಿದ್ದೇನೆ, ಮೈಸೂರಿನಲ್ಲಿ ಇಂಟರ್ನ್‌ಶಿಪ್‌ಗೆ ಸಿದ್ಧ',
  'tr.sh.show': 'ಪುಟದಲ್ಲಿ ತೋರಿಸಿ', 'tr.sh.f.name': 'ನನ್ನ ಹೆಸರು', 'tr.sh.f.role': 'ನನ್ನ ಗುರಿ ಉದ್ಯೋಗ', 'tr.sh.f.skills': 'ಸಾಬೀತಾದ ಕೌಶಲಗಳು',
  'tr.sh.f.evidence': 'ಪ್ರತಿ ಕೌಶಲ ಹೇಗೆ ಸಾಬೀತಾಯಿತು', 'tr.sh.f.credential': 'ಸಹಿ ಮಾಡಿದ ಕ್ರೆಡೆನ್ಶಿಯಲ್ ಮತ್ತು ಪರಿಶೀಲನಾ ಕೋಡ್',
  'tr.sh.never': 'ಎಂದಿಗೂ ತೋರಿಸುವುದಿಲ್ಲ: ಇಮೇಲ್, ಫೋನ್, ಕಾಲೇಜು, ಅಂಕಗಳು, ಮುಖದ ಡೇಟಾ, ಸಂದರ್ಶನದ ಮಾತುಗಳು ಅಥವಾ ರೆಸ್ಯೂಮೆ.',
  'tr.sh.save': 'ಉಳಿಸಿ', 'tr.sh.saved': 'ಉಳಿಸಲಾಗಿದೆ', 'tr.sh.copy': 'ಲಿಂಕ್ ಕಾಪಿ ಮಾಡಿ', 'tr.sh.copied': 'ಲಿಂಕ್ ಕಾಪಿ ಆಯಿತು', 'tr.sh.open': 'ಪುಟ ತೆರೆಯಿರಿ',
  'tr.sh.linkedin': 'LinkedIn ಗೆ ಸೇರಿಸಿ', 'tr.sh.liHint': 'ಕ್ರೆಡೆನ್ಶಿಯಲ್ ಹೆಸರು, ID ಮತ್ತು ಪರಿಶೀಲನಾ ಲಿಂಕ್ ತುಂಬಿದ LinkedIn ತೆರೆಯುತ್ತದೆ.',
  'tr.sh.pdf': 'PDF ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ', 'tr.sh.preview': 'ಮುನ್ನೋಟ', 'tr.sh.previewOff': 'ಪುಟ ಆಫ್ ಇರುವಾಗ ಈ ಮುನ್ನೋಟವನ್ನು ನೀವು ಮಾತ್ರ ನೋಡಬಹುದು.',
  'tr.sh.noCred': 'ಇನ್ನೂ ಸಹಿ ಮಾಡಿದ ಕ್ರೆಡೆನ್ಶಿಯಲ್ ಇಲ್ಲ. ಅದನ್ನು ಪಡೆಯಲು ಒಂದು ಕೌಶಲ ಸಾಬೀತುಪಡಿಸಿ.', 'tr.sh.prove': 'ಕೌಶಲ ಸಾಬೀತುಪಡಿಸಿ',

  // public profile
  'tr.pf.anon': 'ಒಬ್ಬ ProofPath ಕಲಿಕಾರ್ಥಿ', 'tr.pf.for': 'ಗುರಿ ಉದ್ಯೋಗ: {r}', 'tr.pf.skills': 'ಸಾಬೀತಾದ ಕೌಶಲಗಳು', 'tr.pf.by': 'ಹೇಗೆ ಸಾಬೀತಾಯಿತು',
  'tr.pf.level.1': 'ಮೂಲ', 'tr.pf.level.2': 'ಕೆಲಸಕ್ಕೆ ಸಾಕು', 'tr.pf.level.3': 'ಬಲವಾದ', 'tr.pf.level.4': 'ಪರಿಣತ',
  'tr.pf.cred': 'ಸಹಿ ಮಾಡಿದ ಕ್ರೆಡೆನ್ಶಿಯಲ್', 'tr.pf.valid': 'ಸಹಿ ಸರಿಯಾಗಿದೆ', 'tr.pf.invalid': 'ಪರಿಶೀಲಿಸಲು ಆಗಲಿಲ್ಲ',
  'tr.pf.issued': 'ನೀಡಿದ ದಿನಾಂಕ {d}', 'tr.pf.until': '{d} ವರೆಗೆ ಮಾನ್ಯ', 'tr.pf.code': 'ಪರಿಶೀಲನಾ ಕೋಡ್', 'tr.pf.verify': 'ಈ ಕ್ರೆಡೆನ್ಶಿಯಲ್ ಪರಿಶೀಲಿಸಿ',
  'tr.pf.fit': 'ಉದ್ಯೋಗಕ್ಕೆ ಬೇಕಾದ {n} ಕೌಶಲಗಳಲ್ಲಿ {m}', 'tr.pf.scan': 'ಪರಿಶೀಲಿಸಲು ಸ್ಕ್ಯಾನ್ ಮಾಡಿ',
  'tr.pf.notFound': 'ಈ ಪ್ರೊಫೈಲ್ ಹಂಚಿಕೊಂಡಿಲ್ಲ', 'tr.pf.notFoundB': 'ವ್ಯಕ್ತಿ ಹಂಚಿಕೆಯನ್ನು ಆಫ್ ಮಾಡಿರಬಹುದು, ಅಥವಾ ಲಿಂಕ್‌ನಲ್ಲಿ ತಪ್ಪು ಇರಬಹುದು.',
  'tr.pf.what': 'ProofPath ಎಂದರೇನು?',
  'tr.pf.whatB': 'ಜನರು ನಿಜವಾದ ಕೆಲಸ ಮಾಡಿ ಕೌಶಲ ಸಾಬೀತುಪಡಿಸುತ್ತಾರೆ: ಚಾಲೆಂಜ್, ಸಂದರ್ಶನ ಮತ್ತು ಪ್ರಾಜೆಕ್ಟ್, ಇಂಗ್ಲಿಷ್, ಹಿಂದಿ ಅಥವಾ ಕನ್ನಡದಲ್ಲಿ. ಪ್ರತಿ ಹಂತ ಅದರ ಪುರಾವೆಗೆ ಲಿಂಕ್ ಆಗಿರುತ್ತದೆ ಮತ್ತು ಕ್ರೆಡೆನ್ಶಿಯಲ್ ಸಹಿ ಮಾಡಲಾಗಿದೆ, ಹಾಗಾಗಿ ಯಾರು ಬೇಕಾದರೂ ಪರಿಶೀಲಿಸಬಹುದು.',
  'tr.pf.more': 'ಇನ್ನಷ್ಟು ತಿಳಿಯಿರಿ', 'tr.pf.none': 'ತೋರಿಸಲು ಇನ್ನೂ ಸಾಬೀತಾದ ಕೌಶಲಗಳಿಲ್ಲ.',

  // PDF certificate
  'tr.pdf.title': 'ಕೌಶಲ ಕ್ರೆಡೆನ್ಶಿಯಲ್', 'tr.pdf.issuer': '{i} ನೀಡಿದೆ', 'tr.pdf.verifyAt': '{u} ನಲ್ಲಿ ಪರಿಶೀಲಿಸಿ', 'tr.pdf.code': 'ಕೋಡ್ {c}',
  'tr.pdf.footer': 'ಈ ಪ್ರಮಾಣಪತ್ರ ಡಿಜಿಟಲ್ ಸಹಿ ಮಾಡಿದ ಕ್ರೆಡೆನ್ಶಿಯಲ್‌ನ ಸಾರಾಂಶ. ಕೋಡ್ ಅಥವಾ QR ಮೂಲಕ ಪರಿಶೀಲಿಸಿ.', 'tr.pdf.making': 'PDF ತಯಾರಾಗುತ್ತಿದೆ',

  // me links
  'tr.me.notif': 'ಸೂಚನೆಗಳು', 'tr.me.share': 'ನಿಮ್ಮ ಪುರಾವೆ ಹಂಚಿಕೊಳ್ಳಿ',

  // recruiter: notifications log
  'tr.rn.title': 'ಕಳುಹಿಸಿದ ಸೂಚನೆಗಳು',
  'tr.rn.sub': 'ಅಭ್ಯರ್ಥಿಗಳಿಗೆ ಪ್ರತಿ ಅಪ್‌ಡೇಟ್, ಆ್ಯಪ್‌ನಲ್ಲಿ ಮತ್ತು ಇಮೇಲ್, WhatsApp ಅಥವಾ SMS ಮೂಲಕ. ಅಭ್ಯರ್ಥಿಗಳು ಕೋಡ್ ಹೆಸರಿನಲ್ಲಿ ಕಾಣುತ್ತಾರೆ; ವಿಳಾಸಗಳು ಮತ್ತು ಸಂದೇಶದ ಪಠ್ಯ ಖಾಸಗಿಯಾಗಿರುತ್ತವೆ.',
  'tr.rn.providers': 'ತಲುಪಿಸುವ ಚಾನೆಲ್‌ಗಳು', 'tr.rn.mode.live': 'ಆನ್', 'tr.rn.mode.off': 'ಆಫ್: ಪ್ರೊವೈಡರ್ key ಇಲ್ಲ', 'tr.rn.mode.dry_run': 'ಟೆಸ್ಟ್ ಮೋಡ್',
  'tr.rn.col.when': 'ಯಾವಾಗ', 'tr.rn.col.who': 'ಅಭ್ಯರ್ಥಿ', 'tr.rn.col.event': 'ಅಪ್‌ಡೇಟ್', 'tr.rn.col.channel': 'ಚಾನೆಲ್', 'tr.rn.col.status': 'ಸ್ಥಿತಿ',
  'tr.rn.col.tries': 'ಪ್ರಯತ್ನಗಳು', 'tr.rn.all': 'ಎಲ್ಲಾ', 'tr.rn.process': 'ಕಾಯುತ್ತಿರುವವನ್ನು ಈಗ ಮತ್ತೆ ಕಳುಹಿಸಿ', 'tr.rn.processed': 'ಮುಗಿದಿದೆ: {n} ನಿರ್ವಹಿಸಲಾಗಿದೆ',
  'tr.rn.empty': 'ಇನ್ನೂ ಯಾವುದೇ ಸೂಚನೆ ಇಲ್ಲ.', 'tr.rn.envH': 'ಒಂದು ಚಾನೆಲ್ ಆನ್ ಮಾಡಿ',
  'tr.rn.envB': 'ಸರ್ವರ್‌ನಲ್ಲಿ keys ಹೊಂದಿಸಿ ಮತ್ತು ಅದನ್ನು ರೀಸ್ಟಾರ್ಟ್ ಮಾಡಿ. ಇಮೇಲ್: RESEND_API_KEY ಅಥವಾ SMTP_HOST. WhatsApp: WHATSAPP_TOKEN ಮತ್ತು WHATSAPP_PHONE_ID, ಅಥವಾ MSG91_AUTH_KEY ಮತ್ತು MSG91_WHATSAPP_NUMBER. SMS: MSG91_AUTH_KEY ಮತ್ತು MSG91_SMS_TEMPLATE_ID.',

  // recruiter: integrations
  'tr.ig.title': 'ಇಂಟಿಗ್ರೇಷನ್‌ಗಳು', 'tr.ig.sub': 'ನೇಮಕಾತಿ ಘಟನೆಗಳನ್ನು ನಿಮ್ಮ ATS ಗೆ ಕಳುಹಿಸಿ ಮತ್ತು ಪೈಪ್‌ಲೈನ್‌ಗಳನ್ನು ಅದರ ಫಾರ್ಮ್ಯಾಟ್‌ನಲ್ಲಿ ಎಕ್ಸ್‌ಪೋರ್ಟ್ ಮಾಡಿ. ನೀವು ಗುರುತು ತೋರಿಸುವವರೆಗೆ ಅಭ್ಯರ್ಥಿಗಳು ಅನಾಮಧೇಯರಾಗಿರುತ್ತಾರೆ.',
  'tr.ig.hookH': 'ವೆಬ್‌ಹುಕ್', 'tr.ig.url': 'ಎಂಡ್‌ಪಾಯಿಂಟ್ URL (https)', 'tr.ig.events': 'ಘಟನೆಗಳು', 'tr.ig.active': 'ಸಕ್ರಿಯ',
  'tr.ig.ev.application.created': 'ಹೊಸ ಅರ್ಜಿ', 'tr.ig.ev.application.stage_changed': 'ಹಂತ ಬದಲಾವಣೆ', 'tr.ig.ev.offer.created': 'ಆಫರ್ ನೀಡಲಾಗಿದೆ', 'tr.ig.ev.ping': 'ಟೆಸ್ಟ್',
  'tr.ig.save': 'ವೆಬ್‌ಹುಕ್ ಉಳಿಸಿ', 'tr.ig.saved': 'ವೆಬ್‌ಹುಕ್ ಉಳಿಸಲಾಗಿದೆ', 'tr.ig.secret': 'ಸಹಿ ಮಾಡುವ ಸೀಕ್ರೆಟ್',
  'tr.ig.secretOnce': 'ಈ ಸೀಕ್ರೆಟ್ ಅನ್ನು ಈಗಲೇ ಕಾಪಿ ಮಾಡಿ. ಇದು ಮತ್ತೆ ಕಾಣಿಸುವುದಿಲ್ಲ.', 'tr.ig.rotate': 'ಹೊಸ ಸೀಕ್ರೆಟ್',
  'tr.ig.rotateQ': 'ಹೊಸ ಸೀಕ್ರೆಟ್ ಮಾಡಬೇಕೇ? ಹಳೆಯದು ತಕ್ಷಣ ಕೆಲಸ ನಿಲ್ಲಿಸುತ್ತದೆ.', 'tr.ig.test': 'ಟೆಸ್ಟ್ ಕಳುಹಿಸಿ', 'tr.ig.testDone': 'ಟೆಸ್ಟ್: {s}',
  'tr.ig.adminOnly': 'ಅಡ್ಮಿನ್ ಮಾತ್ರ ಇಂಟಿಗ್ರೇಷನ್‌ಗಳನ್ನು ಬದಲಾಯಿಸಬಹುದು.',
  'tr.ig.sigHow': 'ಪ್ರತಿ ವಿನಂತಿಯಲ್ಲಿ X-ProofPath-Signature: t=time,v1=HMAC-SHA256 ಇರುತ್ತದೆ, ಇದು ನಿಮ್ಮ ಸೀಕ್ರೆಟ್ ಬಳಸಿ "time.body" ಮೇಲೆ ಮಾಡಿದ್ದು. ಹೊಂದಿಕೆಯಾಗದಿದ್ದರೆ ಅಥವಾ 5 ನಿಮಿಷಕ್ಕಿಂತ ಹಳೆಯದಾಗಿದ್ದರೆ ಅದನ್ನು ತಿರಸ್ಕರಿಸಿ.',
  'tr.ig.docs': 'ಪೇಲೋಡ್ ಫೀಲ್ಡ್‌ಗಳು, ಮರುಪ್ರಯತ್ನಗಳು ಮತ್ತು Greenhouse, Lever ಮತ್ತು Zoho Recruit ಮ್ಯಾಪಿಂಗ್ docs/ATS.md ನಲ್ಲಿವೆ.',
  'tr.ig.log': 'ಡೆಲಿವರಿಗಳು', 'tr.ig.logEmpty': 'ಇನ್ನೂ ಡೆಲಿವರಿ ಇಲ್ಲ.', 'tr.ig.retry': 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
  'tr.ig.col.event': 'ಘಟನೆ', 'tr.ig.col.status': 'ಸ್ಥಿತಿ', 'tr.ig.col.code': 'HTTP', 'tr.ig.col.tries': 'ಪ್ರಯತ್ನಗಳು', 'tr.ig.col.when': 'ಯಾವಾಗ',
  'tr.ig.csvH': 'ATS ಗೆ ಎಕ್ಸ್‌ಪೋರ್ಟ್', 'tr.ig.csvB': 'ATS ಇಂಪೋರ್ಟ್‌ಗೆ ತಕ್ಕ CSV. ಗುರುತು ತೋರಿಸಿದ ಅಭ್ಯರ್ಥಿಗಳಿಗೆ ಮಾತ್ರ ಹೆಸರು; ಅನಾಮಧೇಯ ಸಾಲುಗಳಲ್ಲಿ ಕೋಡ್ ಹೆಸರು ಇರುತ್ತದೆ.',
  'tr.ig.job': 'ಉದ್ಯೋಗ', 'tr.ig.fmt': 'ಫಾರ್ಮ್ಯಾಟ್', 'tr.ig.fmt.generic': 'ಸಾಮಾನ್ಯ', 'tr.ig.fmt.greenhouse': 'Greenhouse', 'tr.ig.fmt.lever': 'Lever',
  'tr.ig.fmt.zoho': 'Zoho Recruit', 'tr.ig.download': 'CSV ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ', 'tr.ig.notifLink': 'ಕಳುಹಿಸಿದ ಸೂಚನೆಗಳನ್ನು ನೋಡಿ', 'tr.ig.noJobs': 'ಇನ್ನೂ ಉದ್ಯೋಗಗಳಿಲ್ಲ.',

  // recruiter account cards
  'tr.acc.notifT': 'ಸೂಚನೆಗಳು', 'tr.acc.notifB': 'ಅಭ್ಯರ್ಥಿಗಳಿಗೆ ಏನು ತಿಳಿಸಲಾಯಿತು, ಯಾವ ಚಾನೆಲ್‌ನಲ್ಲಿ, ಮತ್ತು ಅದು ತಲುಪಿತೇ.',
  'tr.acc.intT': 'ಇಂಟಿಗ್ರೇಷನ್‌ಗಳು', 'tr.acc.intB': 'ನಿಮ್ಮ ATS ಗೆ ವೆಬ್‌ಹುಕ್‌ಗಳು ಮತ್ತು Greenhouse, Lever ಅಥವಾ Zoho ಫಾರ್ಮ್ಯಾಟ್‌ನಲ್ಲಿ CSV ಎಕ್ಸ್‌ಪೋರ್ಟ್.',

  // placement overview
  'tr.co.title': 'ಪ್ಲೇಸ್‌ಮೆಂಟ್ ಅವಲೋಕನ', 'tr.co.link': 'ಅವಲೋಕನ',
  'tr.co.sub': 'ಬ್ಯಾಚ್ ಪ್ರಗತಿ, ವಿದ್ಯಾರ್ಥಿಗಳು ಎಷ್ಟು ಸಿದ್ಧರಾಗಿದ್ದಾರೆ, ಮತ್ತು ಕ್ಯಾಂಪಸ್ ಡ್ರೈವ್‌ಗಳು. ಸೆಲ್ ಜೊತೆ ಪ್ರಗತಿ ಹಂಚಿಕೊಳ್ಳುವ ವಿದ್ಯಾರ್ಥಿಗಳನ್ನು ಮಾತ್ರ ಎಣಿಸಲಾಗುತ್ತದೆ.',
  'tr.co.students': 'ವಿದ್ಯಾರ್ಥಿಗಳು', 'tr.co.ready': 'ತಮ್ಮ ಪಾತ್ರಕ್ಕೆ ಸಿದ್ಧ', 'tr.co.near': 'ಒಂದು ಕೌಶಲ ಕಡಿಮೆ', 'tr.co.far': 'ಇನ್ನೂ ಮುಂದೆ ಸಾಗಬೇಕು',
  'tr.co.offers': 'ಆಫರ್‌ಗಳು', 'tr.co.stuck': '14+ ದಿನಗಳಿಂದ ನಿಂತಿದ್ದಾರೆ', 'tr.co.applied': 'ಉದ್ಯೋಗಕ್ಕೆ ಅರ್ಜಿ ಹಾಕಿದ್ದಾರೆ',
  'tr.co.distH': 'ಸಿದ್ಧತೆಯ ಹಂಚಿಕೆ', 'tr.co.distB': 'ಪ್ರತಿ ವಿದ್ಯಾರ್ಥಿ ತಮ್ಮ ಗುರಿ ಉದ್ಯೋಗದ ಕೌಶಲಗಳಿಗೆ ಎಷ್ಟು ಹತ್ತಿರ ಇದ್ದಾರೆ.', 'tr.co.bucket': '{a} ರಿಂದ {b}%',
  'tr.co.batchH': 'ಬ್ಯಾಚ್ ಪ್ರಗತಿ', 'tr.co.col.batch': 'ಬ್ಯಾಚ್', 'tr.co.col.students': 'ವಿದ್ಯಾರ್ಥಿಗಳು', 'tr.co.col.readiness': 'ಸರಾಸರಿ ಸಿದ್ಧತೆ',
  'tr.co.col.ready': 'ಸಿದ್ಧ', 'tr.co.col.applied': 'ಅರ್ಜಿ ಹಾಕಿದವರು', 'tr.co.col.offers': 'ಆಫರ್‌ಗಳು', 'tr.co.col.stuck': 'ನಿಂತಿರುವವರು', 'tr.co.col.spread': 'ಹರಡುವಿಕೆ',
  'tr.co.small': '{n} ಕ್ಕಿಂತ ಕಡಿಮೆ ವಿದ್ಯಾರ್ಥಿಗಳು: ಸರಾಸರಿ ಮರೆಮಾಡಲಾಗಿದೆ', 'tr.co.notGiven': 'ನೀಡಿಲ್ಲ',
  'tr.co.drivesH': 'ಕ್ಯಾಂಪಸ್ ಡ್ರೈವ್‌ಗಳು', 'tr.co.drivesEmpty': 'ಇನ್ನೂ ಡ್ರೈವ್‌ಗಳಿಲ್ಲ. ಉದ್ಯೋಗದಾತರು ನಿಮ್ಮ ವಿದ್ಯಾರ್ಥಿಗಳನ್ನು ಡ್ರೈವ್‌ಗಳಿಗೆ ಆಹ್ವಾನಿಸುತ್ತಾರೆ.', 'tr.co.cap': 'ಸಾಮರ್ಥ್ಯ {n}',
  'tr.co.regBy': '{d} ರೊಳಗೆ ನೋಂದಾಯಿಸಿ',
  'tr.co.fs.nominated': 'ನಾಮನಿರ್ದೇಶಿತ', 'tr.co.fs.invited': 'ಆಹ್ವಾನಿತ', 'tr.co.fs.registered': 'ನೋಂದಾಯಿತ', 'tr.co.fs.started': 'ಆರಂಭಿಸಿದ್ದಾರೆ',
  'tr.co.fs.proved': 'ಸಾಬೀತುಪಡಿಸಿದ್ದಾರೆ', 'tr.co.fs.interviewed': 'ಸಂದರ್ಶನ ಆಗಿದೆ', 'tr.co.fs.offered': 'ಆಫರ್ ಸಿಕ್ಕಿದೆ',
  'tr.co.missingH': 'ಮುಂದೆ ಕಲಿಸಬೇಕಾದ ಕೌಶಲಗಳು', 'tr.co.missingRow': '{n} ವಿದ್ಯಾರ್ಥಿಗಳಿಗೆ ಒಂದು ಅಥವಾ ಹೆಚ್ಚು ಕೌಶಲ ಕಡಿಮೆ', 'tr.co.exportH': 'ಎಕ್ಸ್‌ಪೋರ್ಟ್',
  'tr.co.exp.students': 'ವಿದ್ಯಾರ್ಥಿಗಳು (CSV)', 'tr.co.exp.batches': 'ಬ್ಯಾಚ್‌ಗಳು (CSV)', 'tr.co.exp.drives': 'ಡ್ರೈವ್‌ಗಳು (CSV)',
  'tr.co.toStudents': 'ವಿದ್ಯಾರ್ಥಿಗಳ ಪಟ್ಟಿ', 'tr.co.excluded': '{n} ವಿದ್ಯಾರ್ಥಿಗಳು ಪ್ರಗತಿ ಹಂಚಿಕೊಳ್ಳಲು ಒಪ್ಪಿಲ್ಲ, ಹಾಗಾಗಿ ಅವರನ್ನು ಎಣಿಸಿಲ್ಲ.',
}

// fixed English text from backend/app (notify.py, share.py, ats.py, retention.py), rendered with t.p
const phrases = {
  'That email address does not look right': { hi: 'यह ईमेल पता सही नहीं लग रहा', kn: 'ಈ ಇಮೇಲ್ ವಿಳಾಸ ಸರಿಯಾಗಿ ಕಾಣುತ್ತಿಲ್ಲ' },
  'Enter a 10 digit Indian mobile number': { hi: '10 अंकों का भारतीय मोबाइल नंबर डालें', kn: '10 ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ' },
  'Add an email address to get email updates': { hi: 'ईमेल से अपडेट पाने के लिए ईमेल पता जोड़ें', kn: 'ಇಮೇಲ್ ಅಪ್‌ಡೇಟ್ ಪಡೆಯಲು ಇಮೇಲ್ ವಿಳಾಸ ಸೇರಿಸಿ' },
  'Add a mobile number to get WhatsApp or SMS updates': { hi: 'WhatsApp या SMS से अपडेट पाने के लिए मोबाइल नंबर जोड़ें', kn: 'WhatsApp ಅಥವಾ SMS ಅಪ್‌ಡೇಟ್ ಪಡೆಯಲು ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಸೇರಿಸಿ' },
  'Use 3 to 30 letters, numbers, dots, dashes or underscores': { hi: '3 से 30 अक्षर, अंक, डॉट, डैश या अंडरस्कोर इस्तेमाल करें', kn: '3 ರಿಂದ 30 ಅಕ್ಷರಗಳು, ಅಂಕಿಗಳು, ಡಾಟ್, ಡ್ಯಾಶ್ ಅಥವಾ ಅಂಡರ್‌ಸ್ಕೋರ್ ಬಳಸಿ' },
  'This link name is taken': { hi: 'यह लिंक नाम पहले से लिया जा चुका है', kn: 'ಈ ಲಿಂಕ್ ಹೆಸರು ಈಗಾಗಲೇ ಬಳಕೆಯಲ್ಲಿದೆ' },
  'This profile is not shared': { hi: 'यह प्रोफ़ाइल शेयर नहीं की गई है', kn: 'ಈ ಪ್ರೊಫೈಲ್ ಹಂಚಿಕೊಂಡಿಲ್ಲ' },
  'Use an https URL for the webhook (http only for localhost while testing)': { hi: 'वेबहुक के लिए https URL इस्तेमाल करें (http सिर्फ़ टेस्टिंग के समय localhost के लिए)', kn: 'ವೆಬ್‌ಹುಕ್‌ಗೆ https URL ಬಳಸಿ (http ಟೆಸ್ಟಿಂಗ್ ಸಮಯದಲ್ಲಿ localhost ಗೆ ಮಾತ್ರ)' },
  'Only an admin can change integrations': { hi: 'सिर्फ़ एडमिन इंटीग्रेशन बदल सकते हैं', kn: 'ಅಡ್ಮಿನ್ ಮಾತ್ರ ಇಂಟಿಗ್ರೇಷನ್‌ಗಳನ್ನು ಬದಲಾಯಿಸಬಹುದು' },
  'Add a webhook URL first': { hi: 'पहले वेबहुक URL जोड़ें', kn: 'ಮೊದಲು ವೆಬ್‌ಹುಕ್ URL ಸೇರಿಸಿ' },
  'Screen and camera snapshots from the technical round': { hi: 'टेक्निकल राउंड के स्क्रीन और कैमरा स्नैपशॉट', kn: 'ತಾಂತ್ರಿಕ ಸುತ್ತಿನ ಸ್ಕ್ರೀನ್ ಮತ್ತು ಕ್ಯಾಮೆರಾ ಸ್ನ್ಯಾಪ್‌ಶಾಟ್‌ಗಳು' },
  'Interview audio or video clips, if any were stored': { hi: 'इंटरव्यू के ऑडियो या वीडियो क्लिप, अगर कोई रखे गए हों', kn: 'ಸಂದರ್ಶನದ ಆಡಿಯೋ ಅಥವಾ ವಿಡಿಯೋ ಕ್ಲಿಪ್‌ಗಳು, ಉಳಿಸಿದ್ದರೆ' },
  'Face match results (a similarity number per check)': { hi: 'चेहरा मिलान के नतीजे (हर जाँच का एक समानता नंबर)', kn: 'ಮುಖ ಹೊಂದಾಣಿಕೆಯ ಫಲಿತಾಂಶಗಳು (ಪ್ರತಿ ಪರಿಶೀಲನೆಗೆ ಒಂದು ಹೋಲಿಕೆ ಸಂಖ್ಯೆ)' },
  'Face template numbers, when not used for 12 months': { hi: 'चेहरे के टेम्पलेट नंबर, जब 12 महीने तक इस्तेमाल न हों', kn: 'ಮುಖದ ಟೆಂಪ್ಲೇಟ್ ಸಂಖ್ಯೆಗಳು, 12 ತಿಂಗಳು ಬಳಸದಿದ್ದಾಗ' },
  'Words of interview answers (scores are kept)': { hi: 'इंटरव्यू के जवाबों के शब्द (स्कोर रखे जाते हैं)', kn: 'ಸಂದರ್ಶನದ ಉತ್ತರಗಳ ಮಾತುಗಳು (ಅಂಕಗಳನ್ನು ಉಳಿಸಲಾಗುತ್ತದೆ)' },
  'Delivery log of emails, WhatsApp and SMS messages': { hi: 'ईमेल, WhatsApp और SMS संदेशों का डिलीवरी लॉग', kn: 'ಇಮೇಲ್, WhatsApp ಮತ್ತು SMS ಸಂದೇಶಗಳ ಡೆಲಿವರಿ ಲಾಗ್' },
  'Delivery log of employer webhooks': { hi: 'नियोक्ता वेबहुक का डिलीवरी लॉग', kn: 'ಉದ್ಯೋಗದಾತರ ವೆಬ್‌ಹುಕ್‌ಗಳ ಡೆಲಿವರಿ ಲಾಗ್' },
  'Closed grievance tickets': { hi: 'बंद हुई शिकायत टिकट', kn: 'ಮುಚ್ಚಿದ ದೂರು ಟಿಕೆಟ್‌ಗಳು' },
}

const m = { en, hi, kn, phrases }
export default m
