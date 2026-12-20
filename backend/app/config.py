"""Settings from environment / .env (see .env.example)."""
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")

LLM_PROVIDER = os.getenv("LLM_PROVIDER", "gemini").lower()
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
OPENAI_TTS_MODEL = os.getenv("OPENAI_TTS_MODEL", "gpt-4o-mini-tts")
GEMINI_TTS_MODEL = os.getenv("GEMINI_TTS_MODEL", "gemini-2.5-flash-preview-tts")
GEMINI_VOICE = os.getenv("GEMINI_VOICE", "Kore")

DATABASE_URL = os.getenv("DATABASE_URL", "")  # Supabase Postgres; empty = local SQLite
# Serverless (Vercel): only /tmp is writable
_TMP = Path("/tmp") if os.getenv("VERCEL") else ROOT / "backend"
DB_PATH = Path(os.getenv("DB_PATH", _TMP / "proofpath.db"))
KEYS_DIR = Path(os.getenv("KEYS_DIR", _TMP / "keys"))
ISSUER_KEY_PEM = os.getenv("ISSUER_KEY_PEM", "")  # set in hosting so the signing key never changes
PUBLIC_URL = os.getenv("PUBLIC_URL", "http://localhost:5173")
ISSUER_NAME = "HireUp (demo issuer)"

MAX_ITEMS = int(os.getenv("MAX_ITEMS", "16"))
TARGET_SE = float(os.getenv("TARGET_SE", "0.5"))
FAST_MS = 3000  # correct answers faster than this get an integrity flag


def llm_ready() -> bool:
    if LLM_PROVIDER == "offline":   # LLM_PROVIDER=offline: rule-based questions, scoring and parsing only (demo safety switch)
        return False
    if LLM_PROVIDER == "openai":
        return bool(OPENAI_API_KEY)
    return bool(GEMINI_API_KEY)

# Voice and real-time avatar
NEURAL_TTS = os.getenv("NEURAL_TTS", "1") != "0"                     # free neural voices (edge-tts)
SIMLI_API_KEY = os.getenv("SIMLI_API_KEY", "")                       # simli.com real-time human avatar
SIMLI_FACES = {                                                        # override any with SIMLI_FACE_<PERSONA>
    "meera": os.getenv("SIMLI_FACE_MEERA", "14c60d62-6ebf-424d-b626-1f4f91c33b04"),
    "kavya": os.getenv("SIMLI_FACE_KAVYA", "f735e62c-dce7-4c0b-8e85-1c7e21774c45"),
    "arjun": os.getenv("SIMLI_FACE_ARJUN", "a36d66df-a23d-4569-996b-d0e990019857"),
}

# Accounts: Supabase Auth (email + password). Empty URL or anon key = Supabase sign-in off, demo login only.
SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "") or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "")              # legacy HS256 projects only (optional)
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")  # optional: lets account deletion remove the auth user too
DEMO_LOGIN = os.getenv("DEMO_LOGIN", "1") != "0"        # handle + PIN for the seeded demo accounts
# handle + PIN sign-up for new accounts: only when Supabase sign-in is off (offline / local), unless set explicitly
PIN_SIGNUP = os.getenv("PIN_SIGNUP", "0" if (SUPABASE_URL and SUPABASE_ANON_KEY) else "1") != "0"
# browsers allowed to call the API directly (comma separated). The web app itself calls through its own /api proxy.
CORS_ORIGINS = [o.strip().rstrip("/") for o in os.getenv(
    "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,https://proofpath-cb26.netlify.app,https://proofpath-chi.vercel.app"
).split(",") if o.strip()]
RATE_LIMIT = os.getenv("RATE_LIMIT", "1") != "0"
# POST /api/demo/reset rebuilds the pinned demo data; only when DEMO_LOGIN is on and this token is set and matches
DEMO_RESET_TOKEN = os.getenv("DEMO_RESET_TOKEN", "")

# Realtime speech to text (Sarvam saaras:v4 over WebSocket, proxied by /api/stt/stream). On when the key is set.
SARVAM_API_KEY = os.getenv("SARVAM_API_KEY", "")
SARVAM_STT_WS_URL = os.getenv("SARVAM_STT_WS_URL", "wss://api.sarvam.ai/speech-to-text-realtime/ws")
SARVAM_STT_MODEL = os.getenv("SARVAM_STT_MODEL", "saaras:v4")
SARVAM_STT_STREAM_TYPE = os.getenv("SARVAM_STT_STREAM_TYPE", "fast")      # fast | balanced
SARVAM_STT_SILENCE_MS = int(os.getenv("SARVAM_STT_SILENCE_MS", "800"))   # pause that ends an utterance (final)
# serverless hosts (Vercel) cannot hold WebSockets: off there unless forced
STT_STREAM = os.getenv("STT_STREAM", "0" if os.getenv("VERCEL") else "1") != "0"
STT_MAX_SESSION_S = int(os.getenv("STT_MAX_SESSION_S", "900"))     # one socket at most 15 min (client reconnects)
STT_IDLE_S = int(os.getenv("STT_IDLE_S", "60"))                    # no audio and no ping for this long: close
STT_MAX_CONCURRENT = int(os.getenv("STT_MAX_CONCURRENT", "2"))     # open sessions per user
STT_SESSIONS_PER_MIN = int(os.getenv("STT_SESSIONS_PER_MIN", "12"))
STT_DAILY_SECONDS = int(os.getenv("STT_DAILY_SECONDS", "7200"))    # audio seconds per user per day
