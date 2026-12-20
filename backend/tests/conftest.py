import os, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
_tmp = tempfile.mkdtemp()
os.environ["DB_PATH"] = os.path.join(_tmp, "test.db")
os.environ["KEYS_DIR"] = os.path.join(_tmp, "keys")
os.environ["DATABASE_URL"] = ""
os.environ["GEMINI_API_KEY"] = ""
os.environ["OPENAI_API_KEY"] = ""
# accounts: no real Supabase project in tests (tests mock JWKS), PIN sign-up on for test users, no rate limits
os.environ["SUPABASE_URL"] = ""
os.environ["SUPABASE_ANON_KEY"] = ""
os.environ["SUPABASE_SERVICE_ROLE_KEY"] = ""
os.environ["PIN_SIGNUP"] = "1"
os.environ["DEMO_LOGIN"] = "1"
os.environ["RATE_LIMIT"] = "0"
