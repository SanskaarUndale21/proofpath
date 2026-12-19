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
