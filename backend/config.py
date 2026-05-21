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


def get_profile(profile_id: str) -> dict:
    profiles = load_profiles()
    return next((p for p in profiles if p["id"] == profile_id), profiles[0])
