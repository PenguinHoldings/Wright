"""Backend tests import from backend/ root (same layout uvicorn uses).

The suite is hermetic: it must never read a developer's real backend/.env — that file can hold
a production DATABASE_URL and paid API keys. Values set here win because load_dotenv() never
overrides variables already in the environment.
"""
import os
import sys
import tempfile
from pathlib import Path

_TEST_ENV = {
    "APP_ENV": "development",
    "DATABASE_URL": f"sqlite:///{Path(tempfile.gettempdir()) / 'wright-tests.db'}",
    "SUPABASE_URL": "",
    "OPENROUTER_API_KEY": "",
    "FAL_KEY": "",
    "GEMINI_API_KEY": "",
    "R2_BUCKET": "",
    "R2_ENDPOINT": "",
    "R2_ACCESS_KEY_ID": "",
    "R2_SECRET_ACCESS_KEY": "",
    "R2_PUBLIC_BASE_URL": "",
}
os.environ.update(_TEST_ENV)

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
