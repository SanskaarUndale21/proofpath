"""Package C: messages and templates (section 3.10).

- System templates in en, hi and kn. Every learner message from the pipeline goes through render() (core.RENDER hook),
  so the learner reads it in their language. An org can copy a template and edit it (PUT /templates/{key}).
- Recruiter composer: preview, send to applications or aliases. 5.16: only people with a relationship to the org
  (an application, a pool, a drive or an invite). In-app is always sent; WhatsApp and SMS are mock deep links,
  allowed only after reveal and the learner's opt-in (consent purpose contact_whatsapp).
- Thread per application. While the application is blind, the learner's replies are shown to the recruiter with
  contact details and names hidden (no back door around blind review).
"""
import hashlib
import os
import re
from urllib.parse import quote

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import db, jobs
from . import core

router = APIRouter(prefix="/api/hire")

LANGS = ("en", "hi", "kn")
CHANNELS = ("in_app", "whatsapp", "sms")
PUBLIC_URL = os.getenv("PUBLIC_URL", "http://localhost:5173").rstrip("/")

# key: (name, kind, action type, {lang: (title, body)}). Variables: {name} (first name once revealed, else empty),
# {org}, {job_title}, {link}, {slot_time}, {skill_gap}, {note}, {reply_by}. {first_name_or_alias} is an alias of {name}.
T = {}


def _t(key, name, kind, action, en, hi, kn, pick=True):
    T[key] = {"name": name, "kind": kind, "action": action, "pick": pick, "en": en, "hi": hi, "kn": kn}


# ---- templates a recruiter can pick in the composer
_t("note", "Free message", "note", None,
   ("Message from {org}", "Hello {name},\n\n{note}\n\n{org}"),
   ("{org} का संदेश", "नमस्ते {name},\n\n{note}\n\n{org}"),
   ("{org} ಇಂದ ಸಂದೇಶ", "ನಮಸ್ಕಾರ {name},\n\n{note}\n\n{org}"))
_t("invite_to_apply", "Invite to apply", "invite", "open_app",
   ("{org} invites you to apply", "Hello {name},\n\nWe saw your proven skills and think you fit {job_title}. Apply with one tap: {link}\n\n{org}"),
   ("{org} आपको आवेदन के लिए बुला रहा है", "नमस्ते {name},\n\nआपके साबित किए हुए कौशल देखकर लगता है कि आप {job_title} के लिए सही हैं। एक टैप में आवेदन करें: {link}\n\n{org}"),
   ("{org} ನಿಮ್ಮನ್ನು ಅರ್ಜಿ ಹಾಕಲು ಆಹ್ವಾನಿಸುತ್ತಿದೆ", "ನಮಸ್ಕಾರ {name},\n\nನೀವು ಸಾಬೀತುಪಡಿಸಿದ ಕೌಶಲಗಳನ್ನು ನೋಡಿ {job_title} ಕೆಲಸಕ್ಕೆ ನೀವು ಸೂಕ್ತ ಎನಿಸಿದೆ. ಒಂದೇ ಟ್ಯಾಪ್‌ನಲ್ಲಿ ಅರ್ಜಿ ಹಾಕಿ: {link}\n\n{org}"))
_t("ai_interview_invite", "AI interview invite", "stage", "start_interview",
   ("Take your AI interview for {job_title}", "Hello {name},\n\n{org} invites you to an 8 minute AI interview for {job_title}. Pick a quiet place, any language you like. Start here: {link}"),
   ("{job_title} के लिए अपना AI इंटरव्यू दें", "नमस्ते {name},\n\n{org} आपको {job_title} के लिए 8 मिनट के AI इंटरव्यू के लिए बुला रहा है। शांत जगह चुनें, अपनी पसंद की भाषा में बोलें। यहाँ शुरू करें: {link}"),
   ("{job_title} ಗಾಗಿ ನಿಮ್ಮ AI ಸಂದರ್ಶನ ನೀಡಿ", "ನಮಸ್ಕಾರ {name},\n\n{job_title} ಗಾಗಿ 8 ನಿಮಿಷದ AI ಸಂದರ್ಶನಕ್ಕೆ {org} ನಿಮ್ಮನ್ನು ಆಹ್ವಾನಿಸುತ್ತಿದೆ. ಶಾಂತ ಜಾಗ ಆರಿಸಿ, ನಿಮಗೆ ಇಷ್ಟದ ಭಾಷೆಯಲ್ಲಿ ಮಾತಾಡಿ. ಇಲ್ಲಿ ಶುರು ಮಾಡಿ: {link}"))
_t("reminder", "Reminder", "note", "open_app",
   ("Reminder from {org}", "Hello {name},\n\nA friendly reminder about {job_title}. Your next step is waiting here: {link}"),
   ("{org} की याद दिलाने वाली सूचना", "नमस्ते {name},\n\n{job_title} के बारे में याद दिला रहे हैं। आपका अगला कदम यहाँ है: {link}"),
   ("{org} ಇಂದ ನೆನಪು", "ನಮಸ್ಕಾರ {name},\n\n{job_title} ಬಗ್ಗೆ ನೆನಪಿಸುತ್ತಿದ್ದೇವೆ. ನಿಮ್ಮ ಮುಂದಿನ ಹೆಜ್ಜೆ ಇಲ್ಲಿದೆ: {link}"))
_t("slot_offer", "Pick an interview time", "slot", "pick_slot",
   ("Pick a time for your interview", "Hello {name},\n\n{org} wants to talk to you about {job_title}. Pick one of the times here: {link}\n\nIf none work, ask for other times from the same page."),
   ("अपने इंटरव्यू का समय चुनें", "नमस्ते {name},\n\n{org} आपसे {job_title} के बारे में बात करना चाहता है। यहाँ से एक समय चुनें: {link}\n\nकोई समय ठीक न हो तो उसी पेज से दूसरा समय माँगें।"),
   ("ನಿಮ್ಮ ಸಂದರ್ಶನದ ಸಮಯ ಆರಿಸಿ", "ನಮಸ್ಕಾರ {name},\n\n{job_title} ಬಗ್ಗೆ {org} ನಿಮ್ಮೊಂದಿಗೆ ಮಾತಾಡಲು ಬಯಸುತ್ತದೆ. ಇಲ್ಲಿ ಒಂದು ಸಮಯ ಆರಿಸಿ: {link}\n\nಯಾವುದೂ ಸರಿಹೋಗದಿದ್ದರೆ ಅದೇ ಪುಟದಿಂದ ಬೇರೆ ಸಮಯ ಕೇಳಿ."))
_t("slot_confirmed", "Interview time confirmed", "slot", "open_app",
   ("Interview booked: {slot_time}", "Hello {name},\n\nYour interview with {org} for {job_title} is on {slot_time}. {note}\n\nDetails: {link}"),
   ("इंटरव्यू तय: {slot_time}", "नमस्ते {name},\n\n{job_title} के लिए {org} के साथ आपका इंटरव्यू {slot_time} को है। {note}\n\nविवरण: {link}"),
   ("ಸಂದರ್ಶನ ಖಚಿತ: {slot_time}", "ನಮಸ್ಕಾರ {name},\n\n{job_title} ಗಾಗಿ {org} ಜೊತೆ ನಿಮ್ಮ ಸಂದರ್ಶನ {slot_time} ರಂದು ಇದೆ. {note}\n\nವಿವರ: {link}"))
_t("shortlisted", "Shortlisted", "stage", None,
   ("You are shortlisted for {job_title}", "Hello {name},\n\nGood news: {org} shortlisted you for {job_title}. We will share the next step soon."),
   ("{job_title} के लिए आप शॉर्टलिस्ट हुए", "नमस्ते {name},\n\nअच्छी खबर: {org} ने आपको {job_title} के लिए शॉर्टलिस्ट किया है। अगला कदम जल्द बताएँगे।"),
   ("{job_title} ಗೆ ನೀವು ಶಾರ್ಟ್‌ಲಿಸ್ಟ್ ಆಗಿದ್ದೀರಿ", "ನಮಸ್ಕಾರ {name},\n\nಒಳ್ಳೆಯ ಸುದ್ದಿ: {job_title} ಗೆ {org} ನಿಮ್ಮನ್ನು ಶಾರ್ಟ್‌ಲಿಸ್ಟ್ ಮಾಡಿದೆ. ಮುಂದಿನ ಹೆಜ್ಜೆ ಬೇಗ ತಿಳಿಸುತ್ತೇವೆ."))
_t("request_proof", "Ask for more proof", "request", "prove",
   ("{org} asks for one more proof", "Hello {name},\n\n{org} would like you to prove {skill_gap} for {job_title}. It takes about 10 minutes: {link}"),
   ("{org} एक और सबूत माँग रहा है", "नमस्ते {name},\n\n{org} चाहता है कि आप {job_title} के लिए {skill_gap} साबित करें। लगभग 10 मिनट लगेंगे: {link}"),
   ("{org} ಇನ್ನೊಂದು ಸಾಕ್ಷ್ಯ ಕೇಳುತ್ತಿದೆ", "ನಮಸ್ಕಾರ {name},\n\n{job_title} ಗಾಗಿ ನೀವು {skill_gap} ಸಾಬೀತುಪಡಿಸಬೇಕೆಂದು {org} ಬಯಸುತ್ತದೆ. ಸುಮಾರು 10 ನಿಮಿಷ: {link}"))
_t("integrity_explain", "Ask to explain a flag", "request", "open_app",
   ("A quick question about your interview", "Hello {name},\n\nDuring your interview for {job_title} our system noted something we would like you to explain in your own words. "
    "This does not decide anything. Reply here, or take the interview again: {link}"),
   ("आपके इंटरव्यू के बारे में एक छोटा सवाल", "नमस्ते {name},\n\n{job_title} के इंटरव्यू में हमारे सिस्टम ने कुछ देखा है, जिसे हम आपके शब्दों में समझना चाहते हैं। "
    "इससे कोई फ़ैसला नहीं होता। यहाँ जवाब दें, या इंटरव्यू फिर से दें: {link}"),
   ("ನಿಮ್ಮ ಸಂದರ್ಶನದ ಬಗ್ಗೆ ಒಂದು ಸಣ್ಣ ಪ್ರಶ್ನೆ", "ನಮಸ್ಕಾರ {name},\n\n{job_title} ಸಂದರ್ಶನದಲ್ಲಿ ನಮ್ಮ ವ್ಯವಸ್ಥೆ ಒಂದು ವಿಷಯ ಗಮನಿಸಿದೆ, ಅದನ್ನು ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ತಿಳಿಯಲು ಬಯಸುತ್ತೇವೆ. "
    "ಇದರಿಂದ ಯಾವ ತೀರ್ಮಾನವೂ ಆಗುವುದಿಲ್ಲ. ಇಲ್ಲಿ ಉತ್ತರಿಸಿ, ಅಥವಾ ಸಂದರ್ಶನ ಮತ್ತೆ ನೀಡಿ: {link}"))
_t("reject_with_feedback", "Not selected, with feedback", "reject", "open_path",
   ("Not selected this time: your feedback is ready", "Hello {name},\n\nThank you for applying to {job_title}. {org} did not select you this time. "
    "What to work on: {skill_gap}. Your learning path is ready, and you can apply again once you prove it: {link}"),
   ("इस बार चयन नहीं हुआ: आपकी प्रतिक्रिया तैयार है", "नमस्ते {name},\n\n{job_title} के लिए आवेदन करने के लिए धन्यवाद। इस बार {org} ने आपको नहीं चुना। "
    "किस पर काम करें: {skill_gap}। आपका सीखने का रास्ता तैयार है, साबित करने के बाद फिर से आवेदन कर सकते हैं: {link}"),
   ("ಈ ಬಾರಿ ಆಯ್ಕೆ ಆಗಿಲ್ಲ: ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆ ಸಿದ್ಧ", "ನಮಸ್ಕಾರ {name},\n\n{job_title} ಗೆ ಅರ್ಜಿ ಹಾಕಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದ. ಈ ಬಾರಿ {org} ನಿಮ್ಮನ್ನು ಆಯ್ಕೆ ಮಾಡಿಲ್ಲ. "
    "ಯಾವುದರ ಮೇಲೆ ಕೆಲಸ ಮಾಡಬೇಕು: {skill_gap}. ನಿಮ್ಮ ಕಲಿಕೆಯ ದಾರಿ ಸಿದ್ಧವಾಗಿದೆ, ಸಾಬೀತುಪಡಿಸಿದ ಮೇಲೆ ಮತ್ತೆ ಅರ್ಜಿ ಹಾಕಬಹುದು: {link}"))
_t("offer", "Offer", "offer", "answer_offer",
   ("You have an offer from {org}", "Hello {name},\n\n{org} is happy to offer you {job_title}. Please read the details and accept or decline by {reply_by}: {link}"),
   ("{org} से आपको ऑफ़र मिला है", "नमस्ते {name},\n\n{org} आपको {job_title} का ऑफ़र दे रहा है। विवरण पढ़ें और {reply_by} तक स्वीकार या मना करें: {link}"),
   ("{org} ಇಂದ ನಿಮಗೆ ಆಫರ್ ಬಂದಿದೆ", "ನಮಸ್ಕಾರ {name},\n\n{org} ನಿಮಗೆ {job_title} ಆಫರ್ ನೀಡುತ್ತಿದೆ. ವಿವರ ಓದಿ, {reply_by} ಒಳಗೆ ಒಪ್ಪಿ ಅಥವಾ ನಿರಾಕರಿಸಿ: {link}"))
_t("job_closed", "Job closed", "stage", None,
   ("{job_title} is closed", "Hello {name},\n\n{org} closed {job_title}. Thank you for your time. Your proof stays yours and counts for the next job."),
   ("{job_title} बंद हो गया", "नमस्ते {name},\n\n{org} ने {job_title} बंद कर दिया है। आपके समय के लिए धन्यवाद। आपका सबूत आपका ही रहेगा और अगली नौकरी में काम आएगा।"),
   ("{job_title} ಮುಚ್ಚಲಾಗಿದೆ", "ನಮಸ್ಕಾರ {name},\n\n{org} {job_title} ಅನ್ನು ಮುಚ್ಚಿದೆ. ನಿಮ್ಮ ಸಮಯಕ್ಕೆ ಧನ್ಯವಾದ. ನಿಮ್ಮ ಸಾಕ್ಷ್ಯ ನಿಮ್ಮದೇ, ಮುಂದಿನ ಕೆಲಸಕ್ಕೂ ಸಹಾಯವಾಗುತ್ತದೆ."))
_t("no_show_rebook", "Missed interview, rebook", "slot", "open_app",
   ("We missed you at the interview", "Hello {name},\n\nWe could not meet you for {job_title}. If something came up, reply here and we will send new times: {link}"),
   ("इंटरव्यू में आप नहीं आ सके", "नमस्ते {name},\n\n{job_title} के इंटरव्यू में हम आपसे नहीं मिल सके। कुछ हुआ हो तो यहाँ जवाब दें, हम नया समय भेजेंगे: {link}"),
   ("ಸಂದರ್ಶನದಲ್ಲಿ ನೀವು ಸಿಗಲಿಲ್ಲ", "ನಮಸ್ಕಾರ {name},\n\n{job_title} ಸಂದರ್ಶನದಲ್ಲಿ ನಿಮ್ಮನ್ನು ಭೇಟಿಯಾಗಲು ಆಗಲಿಲ್ಲ. ಏನಾದರೂ ಆಗಿದ್ದರೆ ಇಲ್ಲಿ ಉತ್ತರಿಸಿ, ಹೊಸ ಸಮಯ ಕಳುಹಿಸುತ್ತೇವೆ: {link}"))

# ---- sent by the system on pipeline events (not in the composer list)
_t("stage.applied", "Applied", "stage", "prove",
   ("Applied to {job_title}", "Your application is in and 5 checks are done: resume, skills, projects, certificates and interview. Open it to see your proof report and what raises your score."),
   ("{job_title} के लिए आवेदन हो गया", "आपका आवेदन पहुँच गया और 5 जाँच हो गईं: रिज़्यूमे, कौशल, प्रोजेक्ट, सर्टिफ़िकेट और इंटरव्यू। अपनी प्रूफ़ रिपोर्ट और स्कोर बढ़ाने के तरीके देखने के लिए खोलें।"),
   ("{job_title} ಗೆ ಅರ್ಜಿ ಹಾಕಿದ್ದೀರಿ", "ನಿಮ್ಮ ಅರ್ಜಿ ತಲುಪಿದೆ, 5 ಪರಿಶೀಲನೆ ಮುಗಿದಿದೆ: ರೆಸ್ಯೂಮ್, ಕೌಶಲ, ಪ್ರಾಜೆಕ್ಟ್, ಪ್ರಮಾಣಪತ್ರ ಮತ್ತು ಸಂದರ್ಶನ. ನಿಮ್ಮ ಸಾಕ್ಷ್ಯ ವರದಿ ಮತ್ತು ಸ್ಕೋರ್ ಹೆಚ್ಚಿಸುವ ದಾರಿ ನೋಡಲು ತೆರೆಯಿರಿ."), pick=False)
_t("stage.review", "Being reviewed", "stage", None,
   ("{org} is reviewing your proof", "A person at {org} is looking at your proof for {job_title}."),
   ("{org} आपका सबूत देख रहा है", "{org} में एक व्यक्ति {job_title} के लिए आपका सबूत देख रहा है।"),
   ("{org} ನಿಮ್ಮ ಸಾಕ್ಷ್ಯ ನೋಡುತ್ತಿದೆ", "{job_title} ಗಾಗಿ {org} ನಲ್ಲಿ ಒಬ್ಬರು ನಿಮ್ಮ ಸಾಕ್ಷ್ಯ ನೋಡುತ್ತಿದ್ದಾರೆ."), pick=False)
_t("stage.interview", "Invited to AI interview", "stage", "start_interview",
   ("You are invited to an AI interview", "{org} invites you to an 8 minute AI interview for {job_title}. Take it when you are ready."),
   ("आपको AI इंटरव्यू के लिए बुलाया गया है", "{org} आपको {job_title} के लिए 8 मिनट के AI इंटरव्यू के लिए बुला रहा है। जब तैयार हों तब दें।"),
   ("ನಿಮ್ಮನ್ನು AI ಸಂದರ್ಶನಕ್ಕೆ ಆಹ್ವಾನಿಸಲಾಗಿದೆ", "{job_title} ಗಾಗಿ 8 ನಿಮಿಷದ AI ಸಂದರ್ಶನಕ್ಕೆ {org} ನಿಮ್ಮನ್ನು ಆಹ್ವಾನಿಸಿದೆ. ಸಿದ್ಧವಾದಾಗ ನೀಡಿ."), pick=False)
_t("stage.shortlisted", "Shortlisted", "stage", None,
   ("You are shortlisted", "{org} shortlisted you for {job_title}."),
   ("आप शॉर्टलिस्ट हुए", "{org} ने आपको {job_title} के लिए शॉर्टलिस्ट किया।"),
   ("ನೀವು ಶಾರ್ಟ್‌ಲಿಸ್ಟ್ ಆಗಿದ್ದೀರಿ", "{job_title} ಗೆ {org} ನಿಮ್ಮನ್ನು ಶಾರ್ಟ್‌ಲಿಸ್ಟ್ ಮಾಡಿದೆ."), pick=False)
_t("stage.panel", "Interview with the team", "stage", None,
   ("Next: an interview with the team", "{org} wants to talk to you about {job_title}. You will get times to pick."),
   ("अगला कदम: टीम के साथ इंटरव्यू", "{org} आपसे {job_title} के बारे में बात करना चाहता है। आपको चुनने के लिए समय मिलेंगे।"),
   ("ಮುಂದಿನ ಹೆಜ್ಜೆ: ತಂಡದ ಜೊತೆ ಸಂದರ್ಶನ", "{job_title} ಬಗ್ಗೆ {org} ನಿಮ್ಮೊಂದಿಗೆ ಮಾತಾಡಲು ಬಯಸುತ್ತದೆ. ಆರಿಸಲು ಸಮಯಗಳು ಬರುತ್ತವೆ."), pick=False)
_t("stage.offer", "Offer received", "offer", "answer_offer",
   ("You have an offer", "{org} sent you an offer for {job_title}. Open it to accept or decline."),
   ("आपको ऑफ़र मिला है", "{org} ने आपको {job_title} का ऑफ़र भेजा है। स्वीकार या मना करने के लिए खोलें।"),
   ("ನಿಮಗೆ ಆಫರ್ ಬಂದಿದೆ", "{job_title} ಗಾಗಿ {org} ನಿಮಗೆ ಆಫರ್ ಕಳುಹಿಸಿದೆ. ಒಪ್ಪಲು ಅಥವಾ ನಿರಾಕರಿಸಲು ತೆರೆಯಿರಿ."), pick=False)
_t("stage.hired", "Hired", "stage", None,
   ("You are hired", "Congratulations. {org} confirmed your hire for {job_title}. They will contact you about your first day."),
   ("आपकी नियुक्ति हो गई", "बधाई हो। {org} ने {job_title} के लिए आपकी नियुक्ति पक्की कर दी है। पहले दिन के बारे में वे आपसे संपर्क करेंगे।"),
   ("ನಿಮ್ಮ ನೇಮಕಾತಿ ಆಗಿದೆ", "ಅಭಿನಂದನೆಗಳು. {job_title} ಗೆ {org} ನಿಮ್ಮ ನೇಮಕಾತಿ ಖಚಿತಪಡಿಸಿದೆ. ಮೊದಲ ದಿನದ ಬಗ್ಗೆ ಅವರು ಸಂಪರ್ಕಿಸುತ್ತಾರೆ."), pick=False)
_t("stage.not_now", "Not selected", "reject", "open_path",
   ("Not selected this time", "{org} did not select you for {job_title} this time. Your feedback and a learning path are ready."),
   ("इस बार चयन नहीं हुआ", "इस बार {org} ने आपको {job_title} के लिए नहीं चुना। आपकी प्रतिक्रिया और सीखने का रास्ता तैयार है।"),
   ("ಈ ಬಾರಿ ಆಯ್ಕೆ ಆಗಿಲ್ಲ", "ಈ ಬಾರಿ {job_title} ಗೆ {org} ನಿಮ್ಮನ್ನು ಆಯ್ಕೆ ಮಾಡಿಲ್ಲ. ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆ ಮತ್ತು ಕಲಿಕೆಯ ದಾರಿ ಸಿದ್ಧವಾಗಿದೆ."), pick=False)
_t("stage.withdrawn", "You withdrew", "stage", None,
   ("You withdrew", "You withdrew your application for {job_title}."),
   ("आपने आवेदन वापस लिया", "आपने {job_title} के लिए अपना आवेदन वापस ले लिया।"),
   ("ನೀವು ಅರ್ಜಿ ಹಿಂಪಡೆದಿರಿ", "{job_title} ಗಾಗಿ ನಿಮ್ಮ ಅರ್ಜಿಯನ್ನು ನೀವು ಹಿಂಪಡೆದಿದ್ದೀರಿ."), pick=False)
_t("reveal", "Name visible", "stage", None,
   ("{org} can now see your name", "{org} can now see your name and contact details for {job_title}."),
   ("{org} अब आपका नाम देख सकता है", "{job_title} के लिए {org} अब आपका नाम और संपर्क विवरण देख सकता है।"),
   ("{org} ಈಗ ನಿಮ್ಮ ಹೆಸರು ನೋಡಬಹುದು", "{job_title} ಗಾಗಿ {org} ಈಗ ನಿಮ್ಮ ಹೆಸರು ಮತ್ತು ಸಂಪರ್ಕ ವಿವರ ನೋಡಬಹುದು."), pick=False)
_t("offer_accepted", "You accepted", "offer", None,
   ("You accepted the offer", "You accepted the offer for {job_title}. {org} will confirm your hire."),
   ("आपने ऑफ़र स्वीकार किया", "आपने {job_title} का ऑफ़र स्वीकार किया। {org} आपकी नियुक्ति पक्की करेगा।"),
   ("ನೀವು ಆಫರ್ ಒಪ್ಪಿದ್ದೀರಿ", "{job_title} ಆಫರ್ ಅನ್ನು ನೀವು ಒಪ್ಪಿದ್ದೀರಿ. {org} ನಿಮ್ಮ ನೇಮಕಾತಿ ಖಚಿತಪಡಿಸುತ್ತದೆ."), pick=False)
_t("offer_declined", "You declined", "offer", None,
   ("You declined the offer", "You declined the offer for {job_title}. Thank you for letting {org} know."),
   ("आपने ऑफ़र मना किया", "आपने {job_title} का ऑफ़र मना किया। {org} को बताने के लिए धन्यवाद।"),
   ("ನೀವು ಆಫರ್ ನಿರಾಕರಿಸಿದ್ದೀರಿ", "{job_title} ಆಫರ್ ಅನ್ನು ನೀವು ನಿರಾಕರಿಸಿದ್ದೀರಿ. {org} ಗೆ ತಿಳಿಸಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದ."), pick=False)
_t("offer_withdrawn", "Offer withdrawn", "offer", None,
   ("{org} withdrew the offer", "{org} withdrew the offer for {job_title}. Reason: {note}"),
   ("{org} ने ऑफ़र वापस लिया", "{org} ने {job_title} का ऑफ़र वापस ले लिया। कारण: {note}"),
   ("{org} ಆಫರ್ ಹಿಂಪಡೆದಿದೆ", "{job_title} ಆಫರ್ ಅನ್ನು {org} ಹಿಂಪಡೆದಿದೆ. ಕಾರಣ: {note}"), pick=False)
_t("schedule_cancelled", "Interview cancelled", "slot", None,
   ("Interview cancelled", "{org} cancelled the interview for {job_title}. They will send new times if needed."),
   ("इंटरव्यू रद्द", "{org} ने {job_title} का इंटरव्यू रद्द कर दिया। ज़रूरत हुई तो नया समय भेजेंगे।"),
   ("ಸಂದರ್ಶನ ರದ್ದು", "{job_title} ಸಂದರ್ಶನವನ್ನು {org} ರದ್ದು ಮಾಡಿದೆ. ಬೇಕಾದರೆ ಹೊಸ ಸಮಯ ಕಳುಹಿಸುತ್ತಾರೆ."), pick=False)
_t("interview_done", "Interview finished", "stage", None,
   ("Interview done: thank you", "Your interview with {org} for {job_title} is marked done. You will hear about the next step here."),
   ("इंटरव्यू पूरा: धन्यवाद", "{job_title} के लिए {org} के साथ आपका इंटरव्यू पूरा हुआ। अगला कदम यहीं बताया जाएगा।"),
   ("ಸಂದರ್ಶನ ಮುಗಿದಿದೆ: ಧನ್ಯವಾದ", "{job_title} ಗಾಗಿ {org} ಜೊತೆ ನಿಮ್ಮ ಸಂದರ್ಶನ ಮುಗಿದಿದೆ. ಮುಂದಿನ ಹೆಜ್ಜೆ ಇಲ್ಲೇ ತಿಳಿಸುತ್ತೇವೆ."), pick=False)

LINK_OF = {"start_interview": "/l/interview?app={app_id}", "open_path": "/l/applications?id={app_id}#feedback",
           "pick_slot": "/l/applications?id={app_id}#schedule", "answer_offer": "/l/applications?id={app_id}#offer"}


def _fill(text, v):
    out = re.sub(r"\{(\w+)\}", lambda m: str(v.get(m.group(1), "") if v.get(m.group(1)) is not None else ""), text or "")
    out = re.sub(r"[ \t]+([,.:])", r"\1", out)          # "Hello ," -> "Hello," when the name is hidden
    out = re.sub(r"\n{3,}", "\n\n", out)
    return out.strip()


def _first_name(lid):
    with db.conn() as c:
        r = c.execute("SELECT display_name FROM learners WHERE id=?", (lid,)).fetchone()
    return ((r["display_name"] if r else "") or "").split(" ")[0]


def custom(org_id, key, lang):
    if not org_id:
        return None
    with db.conn() as c:
        r = c.execute("SELECT name, body FROM templates WHERE org_id=? AND key=? AND lang=? ORDER BY id DESC", (org_id, key, lang)).fetchone()
    if not r:
        return None
    d = db.loads(r["body"]) if (r["body"] or "").startswith("{") else {"body": r["body"]}
    return {"name": r["name"], "title": d.get("title"), "body": d.get("body")}


def variables(app_id=None, base=None, lang="en"):
    """Template variables for one application. {name} is the first name only once the org revealed the person:
    before that the greeting has no name, so neither the recruiter preview nor the stored copy carries it."""
    v = dict(base or {})
    if app_id:
        try:
            row = core.app_row(app_id)
        except core.HireError:
            row = None
        if row:
            job = core._job_brief(row["job_id"])
            v.setdefault("job_title", job["title"])
            if row["org_id"]:
                v.setdefault("org", core.org(row["org_id"])["name"])
            v.setdefault("name", _first_name(row["learner_id"]) if core.is_revealed(app_id) else "")
            v.setdefault("link", "/l/applications?id=" + app_id)
            if "skill_gap" not in v:
                rows = ((row["report"].get("skills") or {}).get("rows") or [])
                gaps = [f"{x.get('name')} {x.get('min_level')}" for x in rows if x.get("status") != "met"][:3]
                v["skill_gap"] = ", ".join(gaps)
    v.setdefault("name", "")
    v.setdefault("first_name_or_alias", v.get("name", ""))
    return v


def render(key, lang="en", v=None):
    """(title, body) for a template in a language, the org's own copy first. None for an unknown key."""
    lang = lang if lang in LANGS else "en"
    v = dict(v or {})
    if v.get("app_id") and (not v.get("link") or "{" in str(v.get("link"))):
        act = (T.get(key) or {}).get("action")
        v["link"] = (LINK_OF.get(act) or "/l/applications?id={app_id}").format(app_id=v["app_id"])
    v.setdefault("name", "")
    v.setdefault("first_name_or_alias", v["name"])
    cu = custom(v.get("org_id"), key, lang)
    base = T.get(key)
    if not base and not cu:
        return None
    title = (cu or {}).get("title") or (base[lang][0] if base else "")
    body = (cu or {}).get("body") or (base[lang][1] if base else "")
    return _fill(title, v)[:200], _fill(body, v)


def in_app(text, link, lang="en"):
    """In the app the message carries its own action button, so the bare link path is dropped from the text.
    "Start here: /l/..." becomes "Start here." and a lone "Details: /l/..." line goes away. WhatsApp and SMS keep it."""
    if not text or not link:
        return text
    end = "।" if lang == "hi" else "."
    lines = [ln for ln in text.split("\n") if not re.fullmatch(r"\s*[^\s:]{1,24}:\s*" + re.escape(link) + r"\s*", ln)]
    out = re.sub(r"[ \t]*:[ \t]*" + re.escape(link), end, "\n".join(lines)).replace(link, "")
    out = re.sub(r"([.।])[ \t]*[.।]", r"\1", out)
    return re.sub(r"\n{3,}", "\n\n", out).strip()


def _hook(key, lang, v):
    """core.RENDER: pipeline messages in the learner's language, org copies first."""
    vv = dict(v or {})
    if vv.get("app_id") and "name" not in vv:
        vv = variables(vv["app_id"], vv, lang)
    got = render(key, lang, vv)
    if got:
        got = (got[0], in_app(got[1], vv.get("link"), lang))
    return got


core.RENDER = _hook


def learner_lang(lid):
    with db.conn() as c:
        r = c.execute("SELECT lang FROM learners WHERE id=?", (lid,)).fetchone()
    return (r["lang"] if r else None) or "en"


def send(cx, learner_id, *, app_id=None, job_id=None, key="note", vars=None, title=None, body=None, kind=None, action=None,
         lang=None, at=None, channel="in_app", sender="recruiter", append=""):
    """One message to a learner in their language (or the given one). Returns the message id."""
    lang = lang or learner_lang(learner_id)
    v = variables(app_id, vars, lang) if app_id else dict(vars or {})
    org_id = cx["org_id"] if cx else (core.app_row(app_id)["org_id"] if app_id else None)
    v["org_id"], v["app_id"] = org_id, app_id
    if cx:
        v.setdefault("org", cx["org_name"])
    got = render(key, lang, v) or ("", "")
    t_, b_ = title or got[0], body or got[1]
    if channel == "in_app" and not body:
        b_ = in_app(b_, v.get("link"), lang)
    if append and key != "note":
        b_ = (b_ + "\n\n" + append.strip())[:4000]
    tpl = T.get(key) or {}
    act = action if action is not None else ({"type": tpl["action"], "ref": app_id} if tpl.get("action") and app_id else None)
    kv = {k: v.get(k) for k in ("org", "job_title", "slot_time", "skill_gap", "reply_by") if v.get(k)}
    mid = core.notify_learner(learner_id, org_id=org_id, app_id=app_id, job_id=job_id, kind=kind or tpl.get("kind") or "note",
                              title=t_ or (tpl.get("name") or "Message"), body=b_, action=act, template_key=None, lang=lang,
                              sender_kind=sender if cx else "system", sender_id=cx["user_id"] if cx else None, channel=channel,
                              vars=kv, at=at, event_key=key)
    with db.conn() as c:   # template_key kept for analytics; notify_learner skips RENDER when we pass None above
        c.execute("UPDATE messages SET template_key=? WHERE id=?", (key, mid))
    return mid


# ---------------------------------------------------------------- relationship rule (5.16)
def related(org_id, learner_id):
    if core.has_application(org_id, learner_id) or core.in_pool(org_id, learner_id):
        return True
    with db.conn() as c:
        if c.execute("SELECT 1 FROM invites WHERE org_id=? AND learner_id=?", (org_id, learner_id)).fetchone():
            return True
        if c.execute("SELECT 1 FROM drive_students s JOIN drives d ON d.id=s.drive_id WHERE d.org_id=? AND s.learner_id=?",
                     (org_id, learner_id)).fetchone():
            return True
    return False


def demo_number(learner_id):
    """Mock phone number for deep links (never a real contact)."""
    h = int(hashlib.sha1(learner_id.encode()).hexdigest()[:8], 16)
    return "9190000" + str(10000 + h % 89999)


def deeplink(channel, learner_id, text):
    num = demo_number(learner_id)
    if channel == "whatsapp":
        return f"https://wa.me/{num}?text={quote(text)}"
    if channel == "sms":
        return f"sms:+{num}?body={quote(text)}"
    return None


def _need_mover(cx):
    if not core.can_move(cx):
        raise core.Forbidden("Your team role cannot message candidates")


# ---------------------------------------------------------------- routes
@router.get("/templates")
def templates(cx=Depends(core.member)):
    with db.conn() as c:
        own = {}
        for r in c.execute("SELECT key, lang, name, body, updated_at FROM templates WHERE org_id=? ORDER BY id", (cx["org_id"],)):
            d = db.loads(r["body"]) if (r["body"] or "").startswith("{") else {"body": r["body"]}
            own.setdefault(r["key"], {})[r["lang"]] = {"title": d.get("title"), "body": d.get("body"), "name": r["name"], "at": r["updated_at"]}
    items = []
    for k, tpl in T.items():
        o = own.get(k, {})
        items.append({"key": k, "name": tpl["name"], "kind": tpl["kind"], "action": tpl["action"], "pick": tpl["pick"],
                      "custom": sorted(o), "langs": {l: {"title": (o.get(l) or {}).get("title") or tpl[l][0],
                                                          "body": (o.get(l) or {}).get("body") or tpl[l][1],
                                                          "system": {"title": tpl[l][0], "body": tpl[l][1]}, "custom": l in o}
                                                      for l in LANGS}})
    return {"items": items, "vars": ["first_name_or_alias", "job_title", "org", "link", "slot_time", "skill_gap", "reply_by", "note"]}


class TemplateIn(BaseModel):
    lang: str = "en"
    title: str = Field(default="", max_length=200)
    body: str = Field(default="", max_length=2000)
    name: str = Field(default="", max_length=80)
    reset: bool = False


@router.put("/templates/{key}")
def put_template(key: str, b: TemplateIn, cx=Depends(core.member)):
    _need_mover(cx)
    if key not in T:
        raise core.NotFound("unknown template")
    if b.lang not in LANGS:
        raise core.Bad("Pick en, hi or kn")
    with db.conn() as c:
        c.execute("DELETE FROM templates WHERE org_id=? AND key=? AND lang=?", (cx["org_id"], key, b.lang))
        if not b.reset:
            if len(b.body.strip()) < 10:
                raise core.Bad("Write at least a short message")
            c.execute("INSERT INTO templates(org_id,key,name,lang,channel,body,updated_at) VALUES(?,?,?,?,?,?,?)",
                      (cx["org_id"], key, b.name or T[key]["name"], b.lang, "in_app",
                       db.dumps({"title": b.title.strip() or None, "body": b.body.strip()}), core.now()))
    core.audit(cx, "template.edit" if not b.reset else "template.reset", subject=key, detail={"lang": b.lang})
    return next(x for x in templates(cx)["items"] if x["key"] == key)


class PreviewIn(BaseModel):
    template_key: str = "note"
    lang: str = "en"
    app_id: str | None = None
    body: str = Field(default="", max_length=2000)
    vars: dict = {}


@router.post("/messages/preview")
def preview(b: PreviewIn, cx=Depends(core.member)):
    v = dict(b.vars or {})
    if b.app_id:
        core.can_app(cx, b.app_id)
        v = variables(b.app_id, v, b.lang)
    v.update({"org": cx["org_name"], "org_id": cx["org_id"], "app_id": b.app_id, "note": b.body or v.get("note", "")})
    v.setdefault("job_title", "")
    got = render(b.template_key, b.lang, v)
    if not got:
        raise core.NotFound("unknown template")
    body = got[1] + ("\n\n" + b.body.strip() if b.template_key != "note" and b.body.strip() else "")
    return {"title": got[0], "body": body, "lang": b.lang}


class SendIn(BaseModel):
    app_ids: list[str] = []
    learner_aliases: list[str] = []
    template_key: str = "note"
    body: str = Field(default="", max_length=2000)
    lang: str | None = None
    channel: str = "in_app"
    vars: dict = {}


@router.post("/messages")
def send_messages(b: SendIn, cx=Depends(core.member)):
    """Send to applications (app_ids) or to people by alias. Per item results; in-app always; WhatsApp or SMS
    returns a deep link to open (mock hand-off) and needs reveal + the learner's opt-in."""
    _need_mover(cx)
    if b.channel not in CHANNELS:
        raise core.Bad("Unknown channel")
    if b.template_key not in T or not T[b.template_key]["pick"]:
        raise core.Bad("Pick a message template")
    if b.template_key == "note" and len(b.body.strip()) < 2:
        raise core.Bad("Write a message")
    if not b.app_ids and not b.learner_aliases:
        raise core.Bad("Pick at least one person")
    if len(b.app_ids) + len(b.learner_aliases) > 100:
        raise core.Bad("At most 100 people at once")
    targets = []
    for aid in b.app_ids:
        targets.append(("app", aid))
    for a in b.learner_aliases:
        targets.append(("alias", a))
    out = []
    for kind, ref in targets:
        try:
            if kind == "app":
                row = core.can_app(cx, ref)
                lid, app_id, job_id = row["learner_id"], ref, row["job_id"]
            else:
                lid = core.learner_of(cx["org_id"], ref)
                app_id = job_id = None
                if not related(cx["org_id"], lid):
                    raise core.Forbidden("No relationship with this person: they did not apply, are not in a pool, a drive or an invite")
            if b.channel != "in_app":
                if not app_id or not core.is_revealed(app_id):
                    raise core.Bad("Contact details are hidden in blind review: in-app works")
                if not core.consented(lid, "contact_whatsapp"):
                    raise core.Bad("The candidate has not opted in to WhatsApp or SMS: in-app works")
            v = {**(b.vars or {}), "note": b.body.strip()}
            mid = send(cx, lid, app_id=app_id, job_id=job_id, key=b.template_key, vars=v, lang=b.lang or learner_lang(lid), append=b.body)
            res = {"ref": ref, "ok": True, "message_id": mid}
            if b.channel != "in_app":
                with db.conn() as c:
                    m = c.execute("SELECT * FROM messages WHERE id=?", (mid,)).fetchone()
                text = m["title"] + "\n\n" + m["body"].replace("/l/applications", PUBLIC_URL + "/l/applications").replace("/l/interview", PUBLIC_URL + "/l/interview")
                link = deeplink(b.channel, lid, text)
                core.notify_learner(lid, org_id=cx["org_id"], app_id=app_id, job_id=job_id, kind=m["kind"], title=m["title"], body=m["body"],
                                    lang=m["lang"], sender_kind="recruiter", sender_id=cx["user_id"], channel=b.channel)
                with db.conn() as c:
                    c.execute("UPDATE messages SET status='handed_off' WHERE learner_id=? AND channel=? AND status='sent'", (lid, b.channel))
                res["deeplink"] = link
            core.audit(cx, "message.send", job_id=job_id, app_id=app_id, subject=None if app_id else ref,
                       detail={"template": b.template_key, "channel": b.channel})
            out.append(res)
        except core.HireError as e:
            out.append({"ref": ref, "ok": False, "detail": e.detail, "status": e.status})
    if len(out) == 1 and not out[0]["ok"]:
        raise {400: core.Bad, 403: core.Forbidden, 404: core.NotFound}.get(out[0]["status"], core.Bad)(out[0]["detail"])
    return {"results": out, "sent": sum(1 for r in out if r["ok"])}


def _scrub_for(cx, row):
    """While blind, learner text is shown with contact details and names hidden."""
    if core.is_revealed(row["id"]):
        return lambda s: s
    words = jobs._identity_words(row["learner_id"])
    return lambda s: jobs.redact(s, words)


def thread(app_id, viewer="recruiter", cx=None):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT * FROM messages WHERE app_id=? AND channel='in_app' ORDER BY at, id", (app_id,))]
        handed = [dict(r) for r in c.execute("SELECT id, channel, status, at FROM messages WHERE app_id=? AND channel<>'in_app' ORDER BY at", (app_id,))]
    who = {m["user_id"]: m["name"] for m in core.members(cx["org_id"])} if cx else {}
    scrub = _scrub_for(cx, core.app_row(app_id)) if viewer == "recruiter" else (lambda s: s)
    items = []
    for r in rows:
        mine = r["sender_kind"] == "learner"
        act = db.loads(r["action_json"]) or {}
        items.append({"id": r["id"], "from": r["sender_kind"], "by": (who.get(r["sender_id"]) if viewer == "recruiter" else None),
                      "kind": r["kind"], "title": r["title"], "body": scrub(r["body"]) if mine else r["body"], "lang": r["lang"],
                      "template_key": r["template_key"], "action": {k: act.get(k) for k in ("type", "ref")} if act.get("type") else None,
                      "status": r["status"], "at": r["at"], "read_at": r["read_at"]})
    return {"items": items, "handed_off": handed}


@router.get("/apps/{aid}/messages")
def app_messages(aid: str, cx=Depends(core.member)):
    row = core.can_app(cx, aid)
    with db.conn() as c:   # the recruiter opened the thread: learner replies are read
        c.execute("UPDATE messages SET status='read', read_at=? WHERE app_id=? AND sender_kind='learner' AND status='sent'", (core.now(), aid))
    out = thread(aid, "recruiter", cx)
    out["revealed"] = core.is_revealed(aid)
    out["whatsapp_ok"] = out["revealed"] and core.consented(row["learner_id"], "contact_whatsapp")
    out["alias"] = core.alias(row["org_id"], row["learner_id"])
    return out


# ---------------------------------------------------------------- seed
def seed_demo(ctx):
    """Message threads for about 10 applications (invite, reminder, a learner reply) and WhatsApp opt-in for the demo
    learners. Stage messages already exist from the base seed (they were rendered by this module's hook)."""
    ago = ctx["ago"]
    apps = ctx.get("apps") or {}
    cx = (ctx.get("cx") or {}).get("rao")
    if not cx:
        return
    for lid in ("L031", "F001"):
        core.set_consent(lid, "contact_whatsapp", True, at=ago(30))
    ids = [apps.get(k) for k in ("asha_interview", "top", "second", "stuffer", "shortlisted_revealed", "shortlisted_blind", "offer_waiting",
                                  "offer_accepted", "reapplied")] + list((apps.get("panel") or [])[:2])
    ids = [x for x in dict.fromkeys(ids) if x]
    for i, aid in enumerate(ids[:10]):
        row = core.app_row(aid)
        if row["org_id"] != cx["org_id"]:
            continue
        lid = row["learner_id"]
        send(cx, lid, app_id=aid, job_id=row["job_id"], key="reminder", at=ago(2 + i % 3, hours=i))
        if i % 2 == 0:
            with db.conn() as c:
                c.execute("INSERT INTO messages(org_id,job_id,app_id,learner_id,sender_kind,sender_id,channel,template_key,kind,title,body,lang,"
                          "action_json,status,at,read_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                          (row["org_id"], row["job_id"], aid, lid, "learner", lid, "in_app", None, "reply", "Reply from the candidate",
                           ["Thank you. I will do it this week.", "Can I take the interview in Kannada?", "Yes, I am available after 4 pm.",
                            "Thank you for the update.", "I proved SQL again yesterday."][i // 2 % 5], "en", None,
                           "sent" if i % 4 == 0 else "read", ago(1 + i % 2, hours=i), None))
    if apps.get("asha_interview"):
        with db.conn() as c:
            c.execute("UPDATE messages SET read_at=NULL, status='sent' WHERE app_id=? AND sender_kind<>'learner'", (apps["asha_interview"],))
