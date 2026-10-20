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

# Routes that meter visitors (uploads, shares, page fetches) need the users and usage tables even
# in tests that don't swap in their own database: give the default one a fresh schema each run, so
# counts never carry over from an earlier run.
_default_db = Path(tempfile.gettempdir()) / "wright-tests.db"
_default_db.unlink(missing_ok=True)
import models  # noqa: E402,F401
from db import Base, engine  # noqa: E402

Base.metadata.create_all(engine)
