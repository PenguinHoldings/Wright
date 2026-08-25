"""Shared config + catalog data loaders. The backend is stateless — it holds no scene."""
import json
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

BACKEND_DIR = Path(__file__).parent
DATA_DIR = BACKEND_DIR / "data"


def _env_list(name: str, default: str) -> list[str]:
    """Comma-separated env var → list, blanks stripped. Deploy config, not constants."""
    return [item.strip() for item in os.environ.get(name, default).split(",") if item.strip()]


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, str(default)))
    except ValueError:
        return default


# --- Deploy-time config (Stage B: config, not constants) --------------------------------
# Everything a host sets differs per environment, so nothing here is hardcoded. Local dev
# gets working defaults; production overrides via env.

APP_ENV = os.environ.get("APP_ENV", "development")  # "development" | "production"

# CORS allowlist. Comma-separated origins; NEVER a wildcard once auth cookies exist. Local
# dev defaults to the Vite dev server; production passes its real origin(s).
ALLOWED_ORIGINS = _env_list("ALLOWED_ORIGINS", "http://localhost:5173")

# Resolver provider. OpenRouter in practice (see CLAUDE.md); default fixed here so a deploy
# that forgets to set LLM_PROVIDER doesn't fall back to the ignored Anthropic path.
DEFAULT_PROVIDER = os.environ.get("LLM_PROVIDER", "openrouter")

# Persistence (Stage B). Defaults to a local SQLite file so `make dev` and the test suite run
# with zero setup; production sets DATABASE_URL to its managed Postgres.
DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{BACKEND_DIR / 'wright.db'}")

# Supabase — auth token verification fetches the project's public JWKS (ECC/RS signing keys),
# so no secret is needed. Empty in dev, where auth short-circuits to a local user.
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")

# Vision-capable model for turns with attached reference images (OpenRouter id). Text-only
# turns keep the cheap default model; this routes ONLY the multimodal turns.
VISION_MODEL = os.environ.get("VISION_MODEL", "google/gemini-2.5-flash")

# --- Stage C: per-user quotas + rate limits ------------------------------------------
# The one hard gate before a public URL: bound each user's spend on the paid APIs. Counts
# come from usage_events, so no extra store is needed. Defaults are generous (a real design
# session stays well under them); tune per env. Set QUOTAS_ENABLED=0 to disable entirely.
QUOTAS_ENABLED = os.environ.get("QUOTAS_ENABLED", "1") != "0"
# Rolling 24h cap per metered action.
QUOTA_PER_DAY = {
    "resolver": _env_int("QUOTA_RESOLVER_PER_DAY", 300),
    "render": _env_int("QUOTA_RENDER_PER_DAY", 50),
    "index": _env_int("QUOTA_INDEX_PER_DAY", 150),
    "sam3d": _env_int("QUOTA_SAM3D_PER_DAY", 30),
}
# Burst limit across all metered actions, per rolling minute (0 disables).
RATE_PER_MIN = _env_int("RATE_PER_MIN", 30)


def load_profiles() -> list[dict]:
    return json.loads((DATA_DIR / "profiles.json").read_text())


def load_assets() -> list[dict]:
    return json.loads((DATA_DIR / "assets.json").read_text(encoding="utf-8"))


def load_finishes() -> list[dict]:
    """Graded finish pricing (economy/standard/premium per material class). Prices are
    flagged `estimate: true` until scraped/distributor numbers replace them — a missing
    file must never error (same rule as sources)."""
    path = DATA_DIR / "finishes.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8") or "[]")


def load_sources() -> dict[str, list[dict]]:
    """Curated product map: asset_key -> list of real, buyable SKUs. Ships empty; the
    catalog is filled in by hand later, so a missing/empty file must never error."""
    path = DATA_DIR / "sources.json"
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8") or "{}")


def load_looks() -> list[dict]:
    """Curated starting points (W2.5): a Look = a name + seed decisions + a render bridge
    (profile_id → render_style_prompt). Hand-curated — no distill."""
    path = DATA_DIR / "looks.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8") or "[]")


def get_profile(profile_id: str) -> dict:
    profiles = load_profiles()
    return next((p for p in profiles if p["id"] == profile_id), profiles[0])
