"""Shared config + catalog data loaders. The backend is stateless — it holds no scene."""
import json
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

BACKEND_DIR = Path(__file__).parent
DATA_DIR = BACKEND_DIR / "data"

ALLOWED_ORIGINS = ["http://localhost:5173"]
DEFAULT_PROVIDER = os.environ.get("LLM_PROVIDER", "anthropic")


def load_profiles() -> list[dict]:
    return json.loads((DATA_DIR / "profiles.json").read_text())


def load_assets() -> list[dict]:
    return json.loads((DATA_DIR / "assets.json").read_text())


def load_sources() -> dict[str, list[dict]]:
    """Curated product map: asset_key -> list of real, buyable SKUs. Ships empty; the
    catalog is filled in by hand later, so a missing/empty file must never error."""
    path = DATA_DIR / "sources.json"
    if not path.exists():
        return {}
    return json.loads(path.read_text() or "{}")


def get_profile(profile_id: str) -> dict:
    profiles = load_profiles()
    return next((p for p in profiles if p["id"] == profile_id), profiles[0])
