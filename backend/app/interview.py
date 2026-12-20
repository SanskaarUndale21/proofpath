"""Agentic, adaptive AI interview (spoken by the avatar in the frontend).

1. PLAN (every interview, built fresh): topics from the target job (application job, or the learner's target role),
   the learner's resume (claims not yet proven), their best project (title, kind, stack, files, page text) and
   current proven levels. Categories: warmup -> job -> resume -> project -> wrap (behavioral). The LLM words each
   planned question with the candidate's own specifics; templates in en/hi/kn are the offline fallback.
2. EACH TURN: the answer is scored on the public rubric (scorer, separate from the conversation). In parallel an
   interviewer agent (LLM, capped at ~6 s) reads the plan, the transcript, the rubric signal and the time left and
   picks an action: deeper, example, reasoning, check, challenge, easier or next_topic, says WHY, and words the
   next question. Hard rules wrap the agent: at most 2 follow-ups per topic, every planned topic gets asked.
   No model or a timeout -> the explicit rule policy below (same actions, same reasons stored).
3. Evidence per topic = rubric score of all the learner's answers for that topic combined. Transcript keeps the
   category, the action and the reason for every question (explainability).
"""
import concurrent.futures as cf
import json
import re
import uuid

from . import config, data, db, items, llm, scorer

MAX_TURNS = 7
AGENT_TIMEOUT = 6.0
PLAN_TIMEOUT = 9.0
MAX_FOLLOWUPS = 2

# Interviewer personas. Ids stay stable (stored in old interviews); names are what the candidate sees and hears.
PERSONAS = {
    "meera": {"g": "f", "en": "Anna Brooks", "hi": "एना ब्रूक्स", "kn": "ಅನಾ ಬ್ರೂಕ್ಸ್", "role": "HR lead", "first": "Anna"},
    "kavya": {"g": "f", "en": "Sarah Mitchell", "hi": "सारा मिशेल", "kn": "ಸಾರಾ ಮಿಚೆಲ್", "role": "Technical lead", "first": "Sarah"},
    "arjun": {"g": "m", "en": "Lucas Reed", "hi": "लूकस रीड", "kn": "ಲೂಕಸ್ ರೀಡ್", "role": "Hiring manager", "first": "Lucas"},
}
LENGTHS = {"short": 4, "standard": 7, "long": 10}
STYLES = ("supportive", "standard", "demanding")
CATS = ("warmup", "job", "resume", "project", "wrap")
CAT_LABEL = {"warmup": "Warm-up", "job": "Job", "resume": "Resume", "project": "Project", "wrap": "Wrap-up"}

SAY = {
    "hello": {"en": "Hi {name}, I am {iv}, your interviewer today. There are no trick questions. Answer in your own words, by voice or typing. Let's begin.",
              "hi": "नमस्ते {name}, मैं {iv} हूँ, आज आपका इंटरव्यू {lunga}। कोई चालाकी वाले सवाल नहीं हैं। अपने शब्दों में, बोलकर या लिखकर जवाब दीजिए। शुरू करते हैं।",
              "kn": "ನಮಸ್ಕಾರ {name}, ನಾನು {iv}, ಇಂದು ನಿಮ್ಮ ಸಂದರ್ಶನ ಮಾಡುತ್ತೇನೆ. ತಂತ್ರದ ಪ್ರಶ್ನೆಗಳಿಲ್ಲ. ನಿಮ್ಮದೇ ಮಾತುಗಳಲ್ಲಿ, ಮಾತನಾಡಿ ಅಥವಾ ಬರೆದು ಉತ್ತರಿಸಿ. ಶುರು ಮಾಡೋಣ."},
    "neutral": {"en": "Okay.", "hi": "ठीक है।", "kn": "ಸರಿ."},
    "next": {"en": "Thanks. Let's move on.", "hi": "धन्यवाद। आगे बढ़ते हैं।", "kn": "ಧನ್ಯವಾದ. ಮುಂದೆ ಹೋಗೋಣ."},
    "good": {"en": "Good answer.", "hi": "अच्छा जवाब।", "kn": "ಒಳ್ಳೆಯ ಉತ್ತರ."},
    "ok": {"en": "Okay, that's a start.", "hi": "ठीक है, यह शुरुआत है।", "kn": "ಸರಿ, ಇದು ಒಳ್ಳೆಯ ಆರಂಭ."},
    "soft": {"en": "No problem, let me ask it another way.", "hi": "कोई बात नहीं, मैं दूसरे तरीके से {puchu}।",
             "kn": "ಪರವಾಗಿಲ್ಲ, ಬೇರೆ ರೀತಿಯಲ್ಲಿ ಕೇಳುತ್ತೇನೆ."},
    "bye": {"en": "That's all. Thank you {name}. Your results and feedback are ready.",
            "hi": "बस इतना ही। धन्यवाद {name}। आपके नतीजे और सुझाव तैयार हैं।",
            "kn": "ಇಷ್ಟೇ. ಧನ್ಯವಾದ {name}. ನಿಮ್ಮ ಫಲಿತಾಂಶ ಮತ್ತು ಸಲಹೆ ಸಿದ್ಧವಾಗಿದೆ."},
}

PROBE = {
    "example": {"en": "Can you give me a real example, maybe from something you built or saw?",
                "hi": "क्या आप एक असली उदाहरण दे सकते हैं, शायद कुछ जो आपने बनाया या देखा हो?",
                "kn": "ನೀವು ಮಾಡಿದ ಅಥವಾ ನೋಡಿದ ಯಾವುದಾದರೂ ನಿಜವಾದ ಉದಾಹರಣೆ ಕೊಡಬಹುದೇ?"},
    "reasoning": {"en": "Why would you do it that way? Walk me through your thinking.",
                  "hi": "आप ऐसा क्यों करेंगे? अपनी सोच कदम दर कदम बताइए।",
                  "kn": "ನೀವು ಹಾಗೇಕೆ ಮಾಡುತ್ತೀರಿ? ನಿಮ್ಮ ಯೋಚನೆಯನ್ನು ಹಂತ ಹಂತವಾಗಿ ಹೇಳಿ."},
    "tradeoff_or_check": {"en": "What could go wrong with that, and how would you check it worked?",
                          "hi": "इसमें क्या गलत हो सकता है, और आप कैसे जाँचेंगे कि यह काम कर गया?",
                          "kn": "ಅದರಲ್ಲಿ ಏನು ತಪ್ಪಾಗಬಹುದು, ಮತ್ತು ಅದು ಕೆಲಸ ಮಾಡಿತು ಎಂದು ಹೇಗೆ ಪರಿಶೀಲಿಸುತ್ತೀರಿ?"},
}
TWIST = {
    "P1": {"en": "Nice. Now the shop has lakhs of orders and owners add new ones every minute. Would you index every column? Why or why not?",
           "hi": "बढ़िया। अब दुकान में लाखों ऑर्डर हैं और हर मिनट नए आते हैं। क्या आप हर कॉलम पर इंडेक्स लगाएँगे? क्यों या क्यों नहीं?",
           "kn": "ಚೆನ್ನಾಗಿದೆ. ಈಗ ಅಂಗಡಿಯಲ್ಲಿ ಲಕ್ಷಾಂತರ ಆರ್ಡರ್‌ಗಳಿವೆ, ಪ್ರತಿ ನಿಮಿಷ ಹೊಸವು ಬರುತ್ತವೆ. ಎಲ್ಲ ಕಾಲಮ್‌ಗಳಿಗೂ ಇಂಡೆಕ್ಸ್ ಹಾಕುತ್ತೀರಾ? ಏಕೆ?"},
    "P2": {"en": "Suppose the data shows the drop is only on mobile phones, only in one city. What do you check now?",
           "hi": "मान लीजिए डेटा बताता है कि गिरावट सिर्फ़ मोबाइल पर, सिर्फ़ एक शहर में है। अब आप क्या जाँचेंगे?",
           "kn": "ಕುಸಿತ ಮೊಬೈಲ್‌ನಲ್ಲಿ ಮಾತ್ರ, ಒಂದೇ ನಗರದಲ್ಲಿ ಮಾತ್ರ ಎಂದು ಡೇಟಾ ತೋರಿಸಿದರೆ, ಈಗ ಏನು ಪರಿಶೀಲಿಸುತ್ತೀರಿ?"},
    "P3": {"en": "If you rebuilt that project today, what one thing would you design differently, and why?",
           "hi": "अगर आप वह प्रोजेक्ट आज फिर से बनाएँ, तो कौन सी एक चीज़ अलग डिज़ाइन करेंगे, और क्यों?",
           "kn": "ಆ ಪ್ರಾಜೆಕ್ಟ್ ಅನ್ನು ಇಂದು ಮತ್ತೆ ಮಾಡಿದರೆ, ಯಾವ ಒಂದು ವಿಷಯವನ್ನು ಬೇರೆ ರೀತಿ ವಿನ್ಯಾಸ ಮಾಡುತ್ತೀರಿ, ಏಕೆ?"},
    "P4": {"en": "The developer replies 'works on my phone'. What extra details would you add so they can reproduce it?",
           "hi": "डेवलपर कहता है 'मेरे फ़ोन पर चलता है'। आप कौन सी अतिरिक्त जानकारी जोड़ेंगे ताकि वह बग दोहरा सके?",
           "kn": "ಡೆವಲಪರ್ 'ನನ್ನ ಫೋನ್‌ನಲ್ಲಿ ಕೆಲಸ ಮಾಡುತ್ತದೆ' ಎನ್ನುತ್ತಾರೆ. ಅವರು ಬಗ್ ಮರುಸೃಷ್ಟಿಸಲು ಯಾವ ಹೆಚ್ಚಿನ ವಿವರ ಸೇರಿಸುತ್ತೀರಿ?"},
    "P5": {"en": "You fixed it, but it happens again next week for three other users. What do you do differently?",
           "hi": "आपने ठीक किया, पर अगले हफ़्ते तीन और यूज़र्स के साथ फिर हुआ। अब आप क्या अलग करेंगे?",
           "kn": "ನೀವು ಸರಿಪಡಿಸಿದಿರಿ, ಆದರೆ ಮುಂದಿನ ವಾರ ಇನ್ನೂ ಮೂವರಿಗೆ ಮತ್ತೆ ಆಯಿತು. ಈಗ ಏನು ಬೇರೆ ಮಾಡುತ್ತೀರಿ?"},
    "P6": {"en": "Good. What should the function return for an empty list, and how would you tell the caller?",
           "hi": "अच्छा। खाली सूची के लिए फ़ंक्शन क्या लौटाए, और आप कॉल करने वाले को कैसे बताएँगे?",
           "kn": "ಒಳ್ಳೆಯದು. ಖಾಲಿ ಪಟ್ಟಿಗೆ ಫಂಕ್ಷನ್ ಏನು ಹಿಂತಿರುಗಿಸಬೇಕು, ಕರೆ ಮಾಡುವವರಿಗೆ ಹೇಗೆ ತಿಳಿಸುತ್ತೀರಿ?"},
    "P7": {"en": "The owner says 'just make it like WhatsApp'. How do you find out what they really need?",
           "hi": "मालिक कहते हैं 'बस WhatsApp जैसा बना दो'। आप कैसे पता करेंगे कि उन्हें असल में क्या चाहिए?",
           "kn": "ಮಾಲೀಕರು 'WhatsApp ತರ ಮಾಡಿ' ಎನ್ನುತ್ತಾರೆ. ಅವರಿಗೆ ನಿಜವಾಗಿ ಏನು ಬೇಕು ಎಂದು ಹೇಗೆ ತಿಳಿಯುತ್ತೀರಿ?"},
}
EASY = {
    "P1": {"en": "Think of the index page at the back of a textbook. How does it help you find a topic? Now connect that to a database.",
           "hi": "किताब के पीछे वाले इंडेक्स पेज के बारे में सोचिए। वह विषय ढूँढने में कैसे मदद करता है? अब इसे डेटाबेस से जोड़िए।",
           "kn": "ಪಠ್ಯಪುಸ್ತಕದ ಹಿಂದಿನ ಸೂಚಿ ಪುಟದ ಬಗ್ಗೆ ಯೋಚಿಸಿ. ವಿಷಯ ಹುಡುಕಲು ಅದು ಹೇಗೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ? ಈಗ ಅದನ್ನು ಡೇಟಾಬೇಸ್‌ಗೆ ಹೋಲಿಸಿ."},
    "P2": {"en": "If your own small shop sold less this month, what is the very first thing you would look at?",
           "hi": "अगर आपकी अपनी छोटी दुकान इस महीने कम बिकी, तो सबसे पहले आप क्या देखेंगे?",
           "kn": "ನಿಮ್ಮದೇ ಸಣ್ಣ ಅಂಗಡಿ ಈ ತಿಂಗಳು ಕಡಿಮೆ ಮಾರಾಟ ಮಾಡಿದರೆ, ಮೊದಲು ಏನನ್ನು ನೋಡುತ್ತೀರಿ?"},
    "P3": {"en": "It can be small, even a college assignment or helping a friend. What did YOU do in it?",
           "hi": "छोटा भी चलेगा, कॉलेज असाइनमेंट या दोस्त की मदद भी। उसमें आपने खुद क्या किया?",
           "kn": "ಚಿಕ್ಕದಾದರೂ ಪರವಾಗಿಲ್ಲ, ಕಾಲೇಜು ಅಸೈನ್‌ಮೆಂಟ್ ಅಥವಾ ಸ್ನೇಹಿತರಿಗೆ ಸಹಾಯ. ಅದರಲ್ಲಿ ನೀವೇ ಏನು ಮಾಡಿದಿರಿ?"},
    "P4": {"en": "Just tell me: what did you do, what did you expect, and what happened instead?",
           "hi": "बस बताइए: आपने क्या किया, आपको क्या उम्मीद थी, और असल में क्या हुआ?",
           "kn": "ಹೇಳಿ: ನೀವು ಏನು ಮಾಡಿದಿರಿ, ಏನು ನಿರೀಕ್ಷಿಸಿದಿರಿ, ಮತ್ತು ಬದಲಿಗೆ ಏನಾಯಿತು?"},
    "P5": {"en": "What is the first thing you would say to calm the customer down?",
           "hi": "ग्राहक को शांत करने के लिए आप सबसे पहले क्या कहेंगे?",
           "kn": "ಗ್ರಾಹಕರನ್ನು ಶಾಂತಗೊಳಿಸಲು ಮೊದಲು ಏನು ಹೇಳುತ್ತೀರಿ?"},
    "P6": {"en": "Hint: what is len([])? What happens when you divide by that?",
           "hi": "संकेत: len([]) कितना है? उससे भाग देने पर क्या होता है?",
           "kn": "ಸುಳಿವು: len([]) ಎಷ್ಟು? ಅದರಿಂದ ಭಾಗಿಸಿದರೆ ಏನಾಗುತ್ತದೆ?"},
    "P7": {"en": "Imagine you are the tailor. What would you want the app to do for you every day?",
           "hi": "मान लीजिए आप दर्ज़ी हैं। आप रोज़ ऐप से क्या करवाना चाहेंगे?",
           "kn": "ನೀವೇ ಟೈಲರ್ ಎಂದುಕೊಳ್ಳಿ. ಪ್ರತಿದಿನ ಆ್ಯಪ್ ನಿಮಗಾಗಿ ಏನು ಮಾಡಬೇಕು?"},
}

# Extra career fields: follow-ups live with each task in content/tasks.json.
for _tid, _task in data.content_tasks().items():
    TWIST[_tid] = _task["twist"]
    EASY[_tid] = _task["easy"]



# Planned questions built from the candidate's own job, resume and projects. Offline wording in three languages.
DYN = {
    "warmup": {"en": "Let's start easy. Tell me a little about yourself and why you want to work as a {role}. What does a normal day look like for you right now?",
               "hi": "आसान शुरुआत करते हैं। अपने बारे में थोड़ा बताइए और आप {role} के रूप में काम क्यों करना चाहते हैं। अभी आपका एक आम दिन कैसा होता है?",
               "kn": "ಸುಲಭವಾಗಿ ಶುರು ಮಾಡೋಣ. ನಿಮ್ಮ ಬಗ್ಗೆ ಸ್ವಲ್ಪ ಹೇಳಿ, ಮತ್ತು ನೀವು {role} ಆಗಿ ಏಕೆ ಕೆಲಸ ಮಾಡಲು ಬಯಸುತ್ತೀರಿ. ಈಗ ನಿಮ್ಮ ಒಂದು ಸಾಮಾನ್ಯ ದಿನ ಹೇಗಿರುತ್ತದೆ?"},
    "claim": {"en": "Your resume says: \"{line}\". Tell me about one time you actually used {skill}. What did you do, why that way, and how did you check it worked?",
              "hi": "आपके रिज़्यूमे में लिखा है: \"{line}\"। कोई एक बार बताइए जब आपने सच में {skill} इस्तेमाल किया। आपने क्या किया, ऐसे क्यों किया, और कैसे जाँचा कि काम हुआ?",
              "kn": "ನಿಮ್ಮ ರೆಸ್ಯೂಮೆಯಲ್ಲಿ ಹೀಗಿದೆ: \"{line}\". ನೀವು ನಿಜವಾಗಿ {skill} ಬಳಸಿದ ಒಂದು ಸಂದರ್ಭ ಹೇಳಿ. ಏನು ಮಾಡಿದಿರಿ, ಏಕೆ ಹಾಗೆ, ಮತ್ತು ಸರಿಯಾಯಿತು ಎಂದು ಹೇಗೆ ಪರಿಶೀಲಿಸಿದಿರಿ?"},
    "skill": {"en": "This {role} job needs {skill}. Walk me through how you would handle a real task that uses {skill}, step by step.",
              "hi": "इस {role} नौकरी में {skill} चाहिए। {skill} वाला एक असली काम आप कैसे करेंगे, कदम दर कदम बताइए।",
              "kn": "ಈ {role} ಕೆಲಸಕ್ಕೆ {skill} ಬೇಕು. {skill} ಬಳಸುವ ಒಂದು ನಿಜವಾದ ಕೆಲಸವನ್ನು ನೀವು ಹೇಗೆ ಮಾಡುತ್ತೀರಿ, ಹಂತ ಹಂತವಾಗಿ ಹೇಳಿ."},
    "project": {"en": "Let's talk about your {kind} \"{title}\"{stack}. Which part did you build yourself, what was the hardest problem in it, and how did you solve it?",
                "hi": "आपके {kind} \"{title}\"{stack} की बात करते हैं। उसका कौन सा हिस्सा आपने खुद बनाया, सबसे मुश्किल समस्या क्या थी, और आपने उसे कैसे हल किया?",
                "kn": "ನಿಮ್ಮ {kind} \"{title}\"{stack} ಬಗ್ಗೆ ಮಾತನಾಡೋಣ. ಅದರ ಯಾವ ಭಾಗ ನೀವೇ ಮಾಡಿದಿರಿ, ಅತಿ ಕಷ್ಟದ ಸಮಸ್ಯೆ ಏನು, ಅದನ್ನು ಹೇಗೆ ಬಗೆಹರಿಸಿದಿರಿ?"},
    "wrap": {"en": "One last question. Tell me about a time something went wrong, at college, at work or at home. What did you do, and what would you do differently now?",
             "hi": "आख़िरी सवाल। कोई ऐसा समय बताइए जब कुछ गलत हो गया, कॉलेज, काम या घर पर। आपने क्या किया, और अब आप क्या अलग करेंगे?",
             "kn": "ಕೊನೆಯ ಪ್ರಶ್ನೆ. ಕಾಲೇಜು, ಕೆಲಸ ಅಥವಾ ಮನೆಯಲ್ಲಿ ಏನಾದರೂ ತಪ್ಪಾದ ಒಂದು ಸಂದರ್ಭ ಹೇಳಿ. ನೀವು ಏನು ಮಾಡಿದಿರಿ, ಈಗ ಏನು ಬೇರೆ ಮಾಡುತ್ತೀರಿ?"},
    "twist": {"en": "Good. Now suppose it failed on the day it mattered most. What would you check first, and why?",
              "hi": "अच्छा। अब मान लीजिए सबसे ज़रूरी दिन यह फ़ेल हो गया। आप सबसे पहले क्या जाँचेंगे, और क्यों?",
              "kn": "ಒಳ್ಳೆಯದು. ಅತಿ ಮುಖ್ಯ ದಿನವೇ ಇದು ವಿಫಲವಾಯಿತು ಎಂದುಕೊಳ್ಳಿ. ಮೊದಲು ಏನು ಪರಿಶೀಲಿಸುತ್ತೀರಿ, ಏಕೆ?"},
    "challenge": {"en": "Help me be sure this was your own work. Tell me one detail about it that only the person who built it would know.",
                  "hi": "मुझे पक्का करने दीजिए कि यह आपका अपना काम है। इसके बारे में एक ऐसी बात बताइए जो सिर्फ़ बनाने वाला ही जानता हो।",
                  "kn": "ಇದು ನಿಮ್ಮದೇ ಕೆಲಸ ಎಂದು ನನಗೆ ಖಚಿತಪಡಿಸಿ. ಅದನ್ನು ಮಾಡಿದವರಿಗೆ ಮಾತ್ರ ಗೊತ್ತಿರುವ ಒಂದು ವಿವರ ಹೇಳಿ."},
}
DYN_EASY = {
    "warmup": {"en": "No pressure. Just tell me what you are studying or doing these days, and one thing you enjoy about it.",
               "hi": "कोई दबाव नहीं। बस बताइए आजकल आप क्या पढ़ या कर रहे हैं, और उसमें आपको क्या अच्छा लगता है।",
               "kn": "ಒತ್ತಡವಿಲ್ಲ. ಈಗ ನೀವು ಏನು ಓದುತ್ತಿದ್ದೀರಿ ಅಥವಾ ಮಾಡುತ್ತಿದ್ದೀರಿ, ಅದರಲ್ಲಿ ನಿಮಗೆ ಇಷ್ಟವಾದ ಒಂದು ವಿಷಯ ಹೇಳಿ."},
    "resume": {"en": "It can be small, even a class assignment or helping a friend. What exactly did you do with it?",
               "hi": "छोटा भी चलेगा, क्लास असाइनमेंट या दोस्त की मदद भी। आपने उसमें असल में क्या किया?",
               "kn": "ಚಿಕ್ಕದಾದರೂ ಪರವಾಗಿಲ್ಲ, ತರಗತಿ ಅಸೈನ್‌ಮೆಂಟ್ ಅಥವಾ ಸ್ನೇಹಿತರಿಗೆ ಸಹಾಯ. ಅದರಲ್ಲಿ ನೀವು ನಿಜವಾಗಿ ಏನು ಮಾಡಿದಿರಿ?"},
    "project": {"en": "Let's keep it simple. What does it do, and what is one thing you added to it yourself?",
                "hi": "आसान रखते हैं। यह क्या करता है, और इसमें आपने खुद कौन सी एक चीज़ जोड़ी?",
                "kn": "ಸರಳವಾಗಿ ಹೇಳಿ. ಅದು ಏನು ಮಾಡುತ್ತದೆ, ಮತ್ತು ಅದರಲ್ಲಿ ನೀವೇ ಸೇರಿಸಿದ ಒಂದು ವಿಷಯ ಯಾವುದು?"},
    "job": {"en": "Think of the very first step you would take on day one. What is it, and why that first?",
            "hi": "पहले दिन आप सबसे पहला कदम क्या उठाएँगे? और वही पहले क्यों?",
            "kn": "ಮೊದಲ ದಿನ ನೀವು ಇಡುವ ಮೊದಲ ಹೆಜ್ಜೆ ಏನು? ಅದನ್ನೇ ಮೊದಲು ಏಕೆ?"},
    "wrap": {"en": "Even a small thing is fine, like missing a deadline. What happened and what did you learn?",
             "hi": "छोटी बात भी चलेगी, जैसे कोई डेडलाइन छूट जाना। क्या हुआ और आपने क्या सीखा?",
             "kn": "ಚಿಕ್ಕ ವಿಷಯವೂ ಸರಿ, ಡೆಡ್‌ಲೈನ್ ತಪ್ಪಿದಂತೆ. ಏನಾಯಿತು, ಏನು ಕಲಿತಿರಿ?"},
}
TRANSITION = {"en": "Thanks. Let's move on.", "hi": "धन्यवाद। आगे बढ़ते हैं।", "kn": "ಧನ್ಯವಾದ. ಮುಂದೆ ಹೋಗೋಣ."}


def _t(table, lang, **kw):
    s = table.get(lang) or table["en"]
    return s.format(**kw) if kw else s


def _q(task_id, kind, text, code=None, cat=None, why="", title=""):
    return {"task_id": task_id, "kind": kind, "text": text, "code": code, "cat": cat, "why": why, "title": title}


def _load(iid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM interviews WHERE id=?", (iid,)).fetchone()
    if not r:
        raise KeyError("interview not found")
    return dict(r), db.loads(r["state_json"])


def _save(iid, st, status="active"):
    with db.conn() as c:
        c.execute("UPDATE interviews SET state_json=?, status=? WHERE id=?", (db.dumps(st), status, iid))


def _hi_forms(persona):
    f = PERSONAS[persona]["g"] == "f"
    return {"lunga": "लूँगी" if f else "लूँगा", "puchu": "पूछती हूँ" if f else "पूछता हूँ"}


def _task(st, tid):
    return (st.get("dyn") or {}).get(tid) or items.TASKS[tid]


def _cat(st, tid):
    d = (st.get("dyn") or {}).get(tid)
    return d.get("cat", "job") if d else "job"


# ---------------------------------------------------------------- context
def _scrub(text, name):
    """Never send identity to the model: drop the learner's name, emails and phone numbers."""
    t = text or ""
    if name:
        for part in {name, *name.split()}:
            if len(part) > 2:
                t = re.sub(re.escape(part), "the candidate", t, flags=re.I)
    t = re.sub(r"[\w.+-]+@[\w-]+\.[\w.]+", "[email]", t)
    return re.sub(r"\+?\d[\d -]{8,}\d", "[phone]", t)


def _projects(lid):
    """The learner's projects, best first, with what the interviewer can ask about: stack, files, page text."""
    from . import claims
    out = []
    try:
        plist = claims.list_projects(lid)
    except Exception:
        return out
    for p in plist:
        rep = p.get("report") or {}
        files = []
        try:
            with db.conn() as c:
                r = c.execute("SELECT defense_json FROM projects WHERE id=?", (p["id"],)).fetchone()
            files = [f.get("path") for f in ((db.loads(r["defense_json"]) or {}).get("files") or []) if f.get("path")][:4] if r else []
        except Exception:
            pass
        langs = list((rep.get("languages") or {}).keys())[:4] if isinstance(rep.get("languages"), dict) else list(rep.get("languages") or [])[:4]
        flags = [ch.get("detail", "") for ch in rep.get("checks", []) if ch.get("name") == "Red flag"][:3]
        out.append({"id": p["id"], "title": (rep.get("title") or p.get("repo") or p.get("name") or "project")[:80],
                    "name": p.get("name"), "source": p.get("source"), "kind": (rep.get("kind") or ("GitHub repository" if p.get("source") == "github" else "project")),
                    "score": rep.get("score") or 0, "band": rep.get("band"), "languages": langs, "files": files,
                    "description": (rep.get("description") or "")[:300], "context": str(rep.get("context") or "")[:700],
                    "skills": rep.get("skills") or [], "red_flags": flags})
    # a real build (repo or live app) beats a certificate; then the proof score
    rank = lambda x: (x["source"] == "github", "certificate" not in x["kind"].lower(), not x["red_flags"], x["score"])
    return sorted(out, key=rank, reverse=True)


def _context(lid, role_id, app_id):
    """Everything the plan is built from: job, resume claims, projects, proven levels."""
    from . import claims, profile
    sk = data.skills()
    job, rep = None, None
    if app_id:
        from . import jobs
        a = jobs.get_application(app_id)
        if a["learner_id"] != lid:
            raise ValueError("not your application")
        job = jobs.get_job(a["job"]["id"])
        rep = a.get("report")
        role_id = job["role_id"]
    role = data.roles().get(role_id) or data.roles()[next(iter(data.roles()))]
    role_id = role["role_id"]
    if not job:
        job = {"title": role["title"], "org": None, "description": role.get("jd_text", ""), "role_id": role_id,
               "skills": [{"skill_id": s["skill_id"], "name": sk.get(s["skill_id"], {}).get("name", s["skill_id"]), "min_level": s["min_level"]}
                          for s in role["required_skills"]]}
    try:
        levels = profile.levels(lid)
    except Exception:
        levels = {}
    res = claims.latest_resume(lid) or {}
    try:
        cstat = claims.claims_status(lid)
    except Exception:
        cstat = []
    return {"role_id": role_id, "job": job, "report": rep, "levels": levels, "resume": res, "claims": cstat,
            "projects": _projects(lid)}


# ---------------------------------------------------------------- plan
def _fill(table, **kw):
    return {lg: table[lg].format(**kw) for lg in ("en", "hi", "kn")}


def build_plan(ctx, length="standard"):
    """Topics for this interview, in order, from the candidate's own material. Deterministic (offline wording)."""
    job, levels = ctx["job"], ctx["levels"]
    title = job["title"]
    req = job["skills"]
    need = {s["skill_id"] for s in req}
    topics = []
    has_resume, projs = bool(ctx["resume"].get("text")), ctx["projects"]
    # warm-up: only when there is something about the person to open on (a resume or a project)
    if has_resume or projs:
        topics.append({"id": "W1", "cat": "warmup", **_fill(DYN["warmup"], role=title), "skills": [], "keys": [],
                       "why": f"Warm-up: their story and motivation for {title}", "facts": f"Target job: {title}. {job.get('description', '')[:200]}"})
    # job: a workplace scenario from the bank that covers the role's skills
    bank = items.tasks_for_role(ctx["role_id"], limit=2)
    if bank:
        b = bank[0]
        topics.append({"id": b, "cat": "job", "bank": True, "skills": items.TASKS[b]["skills"],
                       "why": f"Job scenario for {title}: covers {', '.join(data.skills()[s]['name'] for s in items.TASKS[b]['skills'] if s in data.skills())[:90]}",
                       "facts": f"Job: {title}. {job.get('description', '')[:300]}"})
    # weakest required skill (application screen first, else proven level vs minimum)
    gaps = sorted(req, key=lambda s: ((levels.get(s["skill_id"]) or 0) - s["min_level"], s["skill_id"]))
    if ctx.get("report"):
        rows = {r["skill_id"]: r for r in ctx["report"].get("skills", {}).get("rows", [])}
        gaps = sorted(req, key=lambda s: (rows.get(s["skill_id"], {}).get("status") == "met", (levels.get(s["skill_id"]) or 0) - s["min_level"]))
    gap = gaps[0] if gaps else None
    # resume: a claim not yet proven. First the ones the adaptive check could not settle (recall questions only, soft
    # skills, no question bank: claims.status_rows route "interview"), then ones the job needs
    claims_ = [c for c in ctx["claims"] if c["status"] != "proven"] or ctx["claims"]
    claims_ = sorted(claims_, key=lambda c: (c.get("route") != "interview" and c.get("outcome") != "partial",
                                             c["skill_id"] not in need, c["status"] == "proven"))
    if claims_:
        c = claims_[0]
        topics.append({"id": "R1", "cat": "resume", **_fill(DYN["claim"], line=c["line"][:110], skill=c["skill"]),
                       "skills": [c["skill_id"]], "keys": re.findall(r"[a-z]{4,}", c["skill"].lower()),
                       "why": f"Resume claims {c['skill']} (level {c['claimed_level']}); proven so far: {c.get('proven_level') if c.get('proven_level') is not None else 'nothing'}",
                       "facts": f"Resume line: \"{c['line'][:160]}\". Claimed {c['skill']} level {c['claimed_level']}, proven {c.get('proven_level')}.",
                       "challenge": c["status"] != "proven"})
    if projs:
        p = projs[0]
        stack = f", built with {', '.join(p['languages'][:3])}" if p["languages"] else ""
        sk = [s for s in p["skills"] if s in need][:2] or ([gap["skill_id"]] if gap else [])
        keys = [x.lower() for x in p["languages"]] + [re.sub(r"\W", "", f.split("/")[-1].split(".")[0]).lower() for f in p["files"]]
        topics.append({"id": "J1", "cat": "project", **{lg: DYN["project"][lg].format(kind=p["kind"].lower(), title=p["title"], stack=stack if lg == "en" else (f" ({', '.join(p['languages'][:3])})" if p["languages"] else "")) for lg in ("en", "hi", "kn")},
                       "skills": sk, "keys": [k for k in keys if k],
                       "why": f"Project deep-dive on \"{p['title']}\" ({p['kind']}, proof {p['score']}/100, {p['band']})",
                       "facts": json.dumps({k: p[k] for k in ("title", "kind", "languages", "files", "description", "band", "score", "red_flags")})[:600]
                                + " Page/README: " + p["context"][:400],
                       "challenge": p["band"] != "verified" or bool(p["red_flags"])})
    n_turns = LENGTHS.get(length, MAX_TURNS)
    if gap and (n_turns >= 10 or not (claims_ and projs)):
        topics.insert(2 if topics and topics[0]["cat"] == "warmup" else 1,
                      {"id": "K1", "cat": "job", **_fill(DYN["skill"], role=title, skill=gap["name"]), "skills": [gap["skill_id"]],
                       "keys": re.findall(r"[a-z]{4,}", gap["name"].lower()),
                       "why": f"Job needs {gap['name']} at level {gap['min_level']}; proven so far: {levels.get(gap['skill_id'], 'nothing')}",
                       "facts": f"Job {title} needs {gap['name']} (level {gap['min_level']})."})
    if len(bank) > 1 and len([t for t in topics if t["cat"] == "job"]) < 2:
        b = bank[1]
        topics.insert(next(i for i, t in enumerate(topics) if t["cat"] == "job") + 1,
                      {"id": b, "cat": "job", "bank": True, "skills": items.TASKS[b]["skills"], "why": f"Second job scenario for {title}", "facts": f"Job: {title}."})
    if n_turns >= 7 and (has_resume or projs):
        topics.append({"id": "B1", "cat": "wrap", **_fill(DYN["wrap"]), "skills": [], "keys": [],
                       "why": "Behavioral close: how they handle things going wrong", "facts": ""})
    # fit the number of topics to the time: keep at least one follow-up slot per two topics
    cap = max(2, n_turns - max(1, n_turns // 3))
    while len(topics) > cap:
        drop = next((i for i in range(len(topics) - 1, -1, -1) if topics[i]["cat"] in ("wrap",) or (topics[i]["cat"] == "job" and sum(t["cat"] == "job" for t in topics) > 1)), len(topics) - 1)
        topics.pop(drop)
    return topics


def _personalize(st, ctx, topics):
    """One model call words every planned question with the candidate's specifics. Falls back silently."""
    if not config.llm_ready():
        return "rules"
    lang = st["lang"]
    P = PERSONAS[st["persona"]]
    res_text = _scrub(ctx["resume"].get("text", ""), st["name"])[:1200]
    sk = [{"id": t["id"], "category": t["cat"], "draft": t.get(lang) or t.get("en") or (items.TASKS[t["id"]].get(lang) or items.TASKS[t["id"]]["en"]),
           "facts": t.get("facts", "")} for t in topics]
    out = llm.complete_json_timed(
        f"You are {P['en']}, {P['role']}, a warm and sharp job interviewer. You prepare a live spoken interview. "
        "Rewrite each draft question so it refers to concrete specifics from the facts and the resume: the job's real duties, "
        "the exact project name, its stack, file names, page content, the exact resume line. Keep each question's intent and category. "
        "Job and project questions should feel like a real interviewer who read the material, e.g. 'In your stock-tracker repo you used Flask; why not Django?'. "
        "Warm-up stays light and personal (about themselves, motivation, a normal day). One or two short spoken sentences each, no lists, "
        f"no markdown, written in language code '{lang}' (en English, hi Hindi in Devanagari, kn Kannada script). Never ask about caste, religion, marks or college name. "
        "Use only facts given here: never invent places, employers or numbers. "
        'Return JSON {"topics": [{"id": "...", "question": "...", "why": "one short English line: why this question for this candidate"}]}',
        json.dumps({"job": {"title": ctx["job"]["title"], "org": ctx["job"].get("org"), "description": (ctx["job"].get("description") or "")[:500],
                            "skills": [s["name"] for s in ctx["job"]["skills"]]},
                    "resume": res_text, "topics": sk}, ensure_ascii=False), timeout=PLAN_TIMEOUT, temperature=0.5)
    got = {x.get("id"): x for x in (out or {}).get("topics", []) if isinstance(x, dict)}
    n = 0
    for t in topics:
        g = got.get(t["id"])
        if g and isinstance(g.get("question"), str) and 10 < len(g["question"]) < 500:
            t["asked"] = g["question"].strip()
            if isinstance(g.get("why"), str) and 5 < len(g["why"]) < 200:
                t["why"] = g["why"].strip()
            n += 1
    return "llm" if n else "rules"


def _text_of(st, t):
    lang = st["lang"]
    if t.get("asked"):
        return t["asked"]
    if "en" not in t and t["id"] in (st.get("dyn") or {}):
        t = st["dyn"][t["id"]]
    if t.get("bank") or ("en" not in t and t["id"] in items.TASKS):
        b = items.TASKS[t["id"]]
        return b.get(lang) or b["en"]
    return t.get(lang) or t["en"]


def _plan_public(st):
    return [{"task_id": t["id"], "cat": t["cat"], "label": CAT_LABEL[t["cat"]], "why": t.get("why", "")} for t in st.get("topics", [])] or \
        [{"task_id": x, "cat": "job", "label": "Job", "why": ((st.get("dyn") or {}).get(x) or {}).get("why", "role scenario")} for x in st["tasks"]]


def _persona_public(persona):
    P = PERSONAS[persona]
    return {"id": persona, "name": P["en"], "first": P["first"], "role": P["role"]}


def start(learner_id, role_id, lang, name, persona="meera", length="standard", style="standard", app_id=None):
    persona = persona if persona in PERSONAS else "meera"
    max_turns = LENGTHS.get(length, MAX_TURNS)
    style = style if style in STYLES else "standard"
    ctx = _context(learner_id, role_id, app_id)
    topics = build_plan(ctx, length)
    max_turns = max(max_turns, len(topics) + 1)
    st = {"lang": lang, "name": name, "persona": persona, "style": style, "max_turns": max_turns, "app_id": app_id,
          "job": {"title": ctx["job"]["title"], "org": ctx["job"].get("org")}, "role_id": ctx["role_id"], "length": length}
    st["agent"] = _personalize(st, ctx, topics)
    st["topics"] = topics
    st["tasks"] = [t["id"] for t in topics]
    st["dyn"] = {t["id"]: {k: v for k, v in t.items() if k not in ("bank",)} for t in topics if not t.get("bank")}
    st["cats"] = {t["id"]: t["cat"] for t in topics}
    first = topics[0]
    q = _q(first["id"], "main", _text_of(st, first), items.TASKS[first["id"]].get("code") if first.get("bank") else None,
           first["cat"], first.get("why", ""), CAT_LABEL[first["cat"]])
    st.update({"ti": 0, "turns": [], "current": q, "used": {first["id"]: ["main"]}})
    iid = "iv_" + uuid.uuid4().hex[:12]
    with db.conn() as c:
        c.execute("INSERT INTO interviews(id,learner_id,role_id,lang,state_json,status,created_at) VALUES(?,?,?,?,?,?,?)",
                  (iid, learner_id, ctx["role_id"], lang, db.dumps(st), "active", db.now()))
    iv = PERSONAS[persona].get(lang) or PERSONAS[persona]["en"]
    hello = _t(SAY["hello"], lang, name=name, iv=iv, **_hi_forms(persona))
    return {"interview_id": iid, "say": hello + " " + q["text"], "hello": hello, "question": q, "turn": 0, "max_turns": max_turns,
            "done": False, "persona": _persona_public(persona), "style": style, "job": st["job"], "plan": _plan_public(st),
            "agent": st["agent"]}


# Proctoring. The browser sends cumulative counters; the server keeps only known numeric fields
# and grades them. Signals are for human review, never an automatic fail.
PROCTOR_FIELDS = ("tab_hidden", "hidden_s", "blur", "blur_s", "fs_exits", "paste_blocked", "copy_blocked", "bulk_insert",
                  "robotic_typing", "devtools", "split_screen", "multi_screen", "no_face_s", "multi_face", "look_away_s", "camera_off", "face_mismatch")
PROCTOR_W = {"tab_hidden": 2, "blur": 1, "fs_exits": 2, "paste_blocked": 2, "bulk_insert": 3, "robotic_typing": 3, "devtools": 3,
             "split_screen": 2, "multi_screen": 3, "multi_face": 3, "face_mismatch": 4}


def proctor_grade(p):
    if not p:
        return None
    p = {k: max(0, int(p.get(k) or 0)) for k in PROCTOR_FIELDS}
    pts = sum(min(p[k], 5) * w for k, w in PROCTOR_W.items())
    pts += p["hidden_s"] // 10 + p["blur_s"] // 15 + p["no_face_s"] // 10 + p["look_away_s"] // 15 + (4 if p["camera_off"] else 0)
    p["points"] = pts
    p["risk"] = "clear" if pts < 4 else "review" if pts < 12 else "high"
    return p



# ---------------------------------------------------------------- adaptive policy
MOVE_OF = {"deeper": "harder", "example": "probe:example", "reasoning": "probe:reasoning", "check": "probe:tradeoff_or_check",
           "challenge": "challenge", "easier": "easier", "next_topic": "next"}


def _rules(st, score, criteria):
    """Explicit fallback policy. Returns (move, reason).
    Style changes only the follow-up order, never the score: demanding pushes depth before simplifying."""
    tid = st["current"]["task_id"]
    used = st["used"].setdefault(tid, [])
    cat = st.get("cats", {}).get(tid, "job")
    t = next((x for x in st.get("topics", []) if x["id"] == tid), {})
    follow = len([u for u in used if u != "main"])
    if follow >= MAX_FOLLOWUPS:
        return "next", f"{MAX_FOLLOWUPS} follow-ups on this topic already, so move on"
    if cat == "warmup":
        if score <= 1 and "easier" not in used:
            return "easier", "warm-up answer was very short, so make it easier to open up"
        return "next", "warm-up done, so move to the job questions"
    tw = tid in TWIST or tid in (st.get("dyn") or {})
    if t.get("challenge") and score >= 2 and not criteria.get("specific", True) and "challenge" not in used:
        return "challenge", "the claim is not proven yet and the answer had no specific detail, so check it is their own work"
    if st.get("style") == "demanding" and score == 2 and "harder" not in used and tw:
        return "harder", "scored 2/4 in a demanding interview, so push for depth"
    if score >= 3 and "harder" not in used and tw:
        return "harder", f"scored {score}/4, so a harder follow-up checks depth"
    if score == 2 and not any(u.startswith("probe") for u in used):
        for k in ("example", "reasoning", "tradeoff_or_check"):
            if not criteria.get(k):
                return "probe:" + k, f"scored 2/4 and the answer had no {k.replace('_', ' ')}, so ask for it"
    if score <= 1 and "easier" not in used and (tid in EASY or cat in DYN_EASY):
        return "easier", f"scored {score}/4, so rephrase more simply with a hint"
    return "next", "enough evidence for this topic"


def _rule_text(st, move, tid):
    lang, cat = st["lang"], st.get("cats", {}).get(tid, "job")
    if move == "harder":
        return _t(TWIST[tid] if tid in TWIST else DYN["twist"], lang)
    if move.startswith("probe:"):
        return _t(PROBE[move.split(":")[1]], lang)
    if move == "challenge":
        return _t(DYN["challenge"], lang)
    if move == "easier":
        return _t(EASY[tid], lang) if tid in EASY else _t(DYN_EASY.get(cat, DYN_EASY["job"]), lang)
    return None


def _agent(st, last, offline, nxt_topic, turns_left, topics_left):
    """The interviewer agent: picks the next action and words the question. None on no model / timeout / bad output."""
    if not config.llm_ready():
        return None
    P = PERSONAS[st["persona"]]
    cur = next((t for t in st["topics"] if t["id"] == last["task_id"]), {})
    used = st["used"].get(last["task_id"], [])
    follow = len([u for u in used if u != "main"])
    hist = [{"category": x.get("cat"), "q": x["question"][:240], "a": x["answer"][:400]} for x in st["turns"][-6:]]
    missing = [k for k, v in (offline.get("criteria") or {}).items() if v is False]
    payload = {
        "job": st.get("job"), "pressure": st.get("style"),
        "current_topic": {"category": cur.get("cat"), "facts": cur.get("facts", "")[:700], "main_question": _text_of(st, cur) if cur else ""},
        "next_planned_topic": ({"category": nxt_topic["cat"], "facts": nxt_topic.get("facts", "")[:600], "draft_question": _text_of(st, nxt_topic)}
                               if nxt_topic else None),
        "transcript_recent": hist,
        "last_answer_rubric": {"score_0_to_4": offline["score"], "missing": missing},
        "followups_used_on_topic": follow, "max_followups": MAX_FOLLOWUPS,
        "turns_left_after_this": turns_left, "planned_topics_not_yet_asked": topics_left,
    }
    sysmsg = (
        f"You are {P['en']}, {P['role']}, running a live spoken job interview. You are an adaptive interviewer agent. "
        "Read the last answer and decide the single best next move:\n"
        "deeper = harder follow-up on the same topic (strong answer, test depth); example = ask for a concrete real example (vague answer); "
        "reasoning = ask why they chose that (no reasoning); check = ask what could go wrong or how they verified it; "
        "challenge = politely test an unproven resume claim or project ownership with a detail only the builder would know; "
        "easier = rephrase simpler with a hint (they struggled or said they do not know); next_topic = move to the next planned topic.\n"
        f"Rules: at most {MAX_FOLLOWUPS} follow-ups per topic. If planned_topics_not_yet_asked >= turns_left_after_this you MUST choose next_topic. "
        "If next_planned_topic is null and you would move on, choose next_topic anyway (the interview ends). "
        "For next_topic, word the next planned topic's question (keep its intent, use its facts). "
        "Every question must use specifics: the candidate's own words from the last answer, the project name, stack or files, the resume line, the job's duties. "
        "Use only facts given or said by the candidate: never invent places, employers or numbers. "
        "Spoken style: one or two short sentences, no lists, no markdown, no score talk. Never judge accent or grammar. "
        f"Write ack and question in language code '{st['lang']}' (hi in Devanagari, kn in Kannada script). "
        "ack is a short natural reaction to what they said (max 10 words), honest: do not praise a weak answer. "
        'Return JSON {"action": "...", "reason": "one English sentence: why this move, citing the answer", "ack": "...", "question": "..."}')
    out = llm.complete_json_timed(sysmsg, json.dumps(payload, ensure_ascii=False), timeout=AGENT_TIMEOUT, temperature=0.6)
    if not out or out.get("action") not in MOVE_OF or not isinstance(out.get("question"), str):
        return None
    if not 8 < len(out["question"]) < 500:
        return None
    return out


def answer(iid, text, mode="text", ms=0, integrity=None):
    row, st = _load(iid)
    if integrity:
        st["integrity"] = proctor_grade(integrity)
    if row["status"] != "active":
        raise ValueError("interview finished")
    q, lang = st["current"], st["lang"]
    tid = q["task_id"]
    cat = st.get("cats", {}).get(tid) or q.get("cat") or "job"
    prior = " ".join(t["answer"] for t in st["turns"] if t["task_id"] == tid)
    combined = (prior + " " + text).strip()
    dyn = (st.get("dyn") or {}).get(tid)
    topics = st.get("topics") or [{"id": x, "cat": _cat(st, x)} for x in st["tasks"]]
    st.setdefault("topics", topics)
    # 1. fast offline rubric signal for the agent; the authoritative rubric runs in parallel
    offline = scorer.offline_open(combined, (dyn or {}).get("keys", [])) if dyn else scorer.offline_score(tid, combined, lang)
    main_q = next((t["question"] for t in st["turns"] if t["task_id"] == tid and t["kind"] == "main"), q["text"])
    last = {"task_id": tid, "question": q["text"], "answer": text, "cat": cat}
    max_turns = st.get("max_turns", MAX_TURNS)
    turns_after = max_turns - (len(st["turns"]) + 1)
    nxt_i = st["ti"] + 1
    nxt_topic = topics[nxt_i] if nxt_i < len(topics) else None
    topics_left = len(topics) - nxt_i
    pool = cf.ThreadPoolExecutor(max_workers=2)
    f_score = pool.submit(lambda: scorer.score_open(dyn.get("en") if not dyn.get("asked") else dyn["asked"], combined, lang, dyn.get("keys", []), dyn.get("facts", ""))
                          if dyn else scorer.score(tid, combined, lang))
    st["turns"].append({**last, "kind": q["kind"]})   # visible to the agent's transcript
    f_agent = pool.submit(_agent, st, last, offline, nxt_topic, turns_after, topics_left) if turns_after > 0 else None
    try:
        sc = f_score.result(timeout=8)
    except Exception:
        sc = {**offline, "offline_score": offline["score"]}
    try:
        ag = f_agent.result(timeout=AGENT_TIMEOUT + 1) if f_agent else None
    except Exception:
        ag = None
    pool.shutdown(wait=False)
    st["turns"].pop()

    used = st["used"].setdefault(tid, [])
    follow = len([u for u in used if u != "main"])
    must_move = topics_left >= turns_after or follow >= MAX_FOLLOWUPS
    source = "rules"
    if ag:
        move, why, source = MOVE_OF[ag["action"]], ag.get("reason") or "", "agent"
        if move != "next" and must_move:
            move, why, source = "next", ("time is short and planned topics remain, so move on" if topics_left >= turns_after
                                         else f"{MAX_FOLLOWUPS} follow-ups on this topic already, so move on"), "rules"
    else:
        move, why = _rules(st, sc["score"], sc.get("criteria", {}))
        if move != "next" and must_move:
            move, why = "next", "time is short and planned topics remain, so move on"
    if turns_after <= 0:
        move, why, source = "next", "That was the last question for this interview length, so the interview ends.", "rules"
    st["turns"].append({"task_id": tid, "kind": q["kind"], "cat": cat, "question": q["text"], "answer": text, "mode": mode,
                        "ms": ms, "score": sc["score"], "criteria": sc.get("criteria", {}), "quotes": sc.get("quotes", []),
                        "reason": sc.get("reason", ""), "scorer": sc.get("scorer"), "move": move, "why": why, "by": source,
                        "asked_why": q.get("why", "")})
    st.setdefault("task_scores", {})[tid] = sc
    hf = _hi_forms(st.get("persona", "meera"))
    if source == "agent" and isinstance(ag.get("ack"), str) and 0 < len(ag["ack"]) < 120:
        react = ag["ack"].strip()
    else:
        react = _t(SAY["good"] if sc["score"] >= 3 else SAY["ok"] if sc["score"] == 2 else SAY["soft"] if move == "easier" else SAY["neutral"], lang, **hf)
        if st.get("style") == "demanding" and sc["score"] >= 2:
            react = _t(SAY["neutral"], lang)
    nxt = None
    if turns_after > 0:
        if move != "next":
            text_n = ag["question"].strip() if source == "agent" else _rule_text(st, move, tid)
            if source != "agent" and move in ("harder", "probe:example", "probe:reasoning", "probe:tradeoff_or_check"):
                text_n = _phrase(st, move, text_n, combined)
            nxt = _q(tid, {"harder": "harder", "easier": "easier", "challenge": "challenge"}.get(move, "probe"), text_n, None, cat, why,
                     CAT_LABEL.get(cat, "Job"))
        elif nxt_topic:
            st["ti"] = nxt_i
            t = nxt_topic
            text_n = ag["question"].strip() if source == "agent" else _text_of(st, t)
            nxt = _q(t["id"], "main", text_n, items.TASKS[t["id"]].get("code") if t.get("bank") else None, t["cat"],
                     t.get("why") or "", CAT_LABEL[t["cat"]])
            if source != "agent":
                react += " " + _t(TRANSITION, lang)
        if nxt:
            st["used"].setdefault(nxt["task_id"], []).append(nxt["kind"])
    st["current"] = nxt
    _save(iid, st)
    done = nxt is None
    say = react + " " + (nxt["text"] if nxt else _t(SAY["bye"], lang, name=st["name"]))
    return {"interview_id": iid, "say": say, "ack": react, "question": nxt, "turn": len(st["turns"]), "max_turns": max_turns,
            "done": done, "plan": _plan_public(st), "topic_index": st["ti"],
            "last": {"score": sc["score"], "move": move, "why": why, "by": source, "task_id": tid, "cat": cat,
                     "criteria": sc.get("criteria", {}), "quotes": sc.get("quotes", []), "reason": sc.get("reason", "")}}


def _phrase(st, move, base_text, answer_text):
    """Rule follow-ups: the model (if any, capped) makes the fixed probe refer to what was just said."""
    if not config.llm_ready():
        return base_text
    out = llm.complete_json_timed(
        f"You are {PERSONAS[st.get('persona', 'meera')]['en']}, a warm, fair job interviewer. "
        "Rewrite the follow-up question so it naturally refers to the candidate's last answer. "
        "Keep the same intent, one or two short sentences, same language as given. "
        'Never judge accent or grammar. Return JSON {"text": "..."}',
        f"Language: {st['lang']}\nCandidate answer: {answer_text[-600:]}\nFollow-up intent ({move}): {base_text}", timeout=4, temperature=0.4)
    t = (out or {}).get("text")
    return t if isinstance(t, str) and 5 < len(t) < 400 else base_text


def finish(iid):
    """Writes interview evidence (one row per topic skill). Idempotent."""
    row, st = _load(iid)
    if row["status"] == "done":
        return st
    with db.conn() as c:
        for tid, sc in st.get("task_scores", {}).items():
            turns = [t for t in st["turns"] if t["task_id"] == tid]
            path = " -> ".join(f"{t['kind']}({t['score']})" for t in turns)
            for s in _task(st, tid).get("skills", []):
                detail = {"text": f"Interview {CAT_LABEL.get(_cat(st, tid), 'Job').lower()} question {tid}: rubric {sc['score']}/4 after {len(turns)} turn(s) [{path}]. {sc.get('reason', '')}",
                          "quotes": sc.get("quotes", []), "scorer": sc.get("scorer"), "interview_id": iid,
                          "criteria": sc.get("criteria", {}), "proctor": st.get("integrity")}
                c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                          (row["learner_id"], s, "interview", sc["score"], db.dumps(detail), db.now()))
    _save(iid, st, "done")
    if st.get("app_id"):
        with db.conn() as c:
            c.execute("INSERT INTO app_interviews(app_id,interview_id,created_at) VALUES(?,?,?)", (st["app_id"], iid, db.now()))
        from . import jobs
        jobs.get_application(st["app_id"], refresh=True)
    return st


def category_scores(st):
    """Per category: mean of the final rubric score of each topic in it (0-4)."""
    out = {}
    for tid, sc in st.get("task_scores", {}).items():
        out.setdefault(st.get("cats", {}).get(tid) or _cat(st, tid), []).append(sc["score"])
    return [{"cat": c, "label": CAT_LABEL[c], "score": round(sum(v) / len(v), 1), "topics": len(v)} for c in CATS if (v := out.get(c))]


def transcript(iid):
    row, st = _load(iid)
    return {"interview_id": iid, "status": row["status"], "lang": st["lang"], "turns": st["turns"],
            "tasks": st["tasks"], "integrity": st.get("integrity"), "job": st.get("job"), "app_id": st.get("app_id"),
            "plan": _plan_public(st), "categories": category_scores(st), "agent": st.get("agent", "rules"),
            "persona": _persona_public(st.get("persona", "meera"))}
