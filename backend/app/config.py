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
ISSUER_NAME = "ProofPath (demo issuer)"

MAX_ITEMS = int(os.getenv("MAX_ITEMS", "16"))
TARGET_SE = float(os.getenv("TARGET_SE", "0.5"))
FAST_MS = 3000  # correct answers faster than this get an integrity flag


def llm_ready() -> bool:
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
