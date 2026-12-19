# Vercel entry for the API project (repo root). Local dev still uses: uvicorn app.main:app --app-dir backend
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / "backend"))
from app.main import app  # noqa: E402,F401
