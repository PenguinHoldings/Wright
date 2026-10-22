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
        return int(os.environ.get(name, str(default)).strip())
    except ValueError:
        return default


def _env_flag(name: str, default: bool) -> bool:
    """A boolean env var, read forgivingly.

    `QUOTAS_ENABLED != "0"` looked exact and correct and was neither: on Windows cmd,
    `set QUOTAS_ENABLED=0 && uvicorn ...` assigns the string "0 " -- the space before the &&
    is part of the value -- so the flag silently stayed ON and the daily cap kept firing with
    no way to tell from the outside. Strip, lowercase, and accept the obvious spellings.
    """
    raw = os.environ.get(name)
    if raw is None:
        return default
    v = raw.strip().lower()
    if v in ("0", "false", "no", "off"):
        return False
    if v in ("1", "true", "yes", "on"):
        return True
    return default


# --- Deploy-time config (Stage B: config, not constants) --------------------------------
# Everything a host sets differs per environment, so nothing here is hardcoded. Local dev
# gets working defaults; production overrides via env.

APP_ENV = os.environ.get("APP_ENV", "development")  # "development" | "production"

# CORS allowlist. Comma-separated origins; NEVER a wildcard once auth cookies exist. Local
# dev defaults to the Vite dev server; production passes its real origin(s).
ALLOWED_ORIGINS = _env_list("ALLOWED_ORIGINS", "http://localhost:3000")

# Resolver provider. OpenRouter in practice (see CLAUDE.md); default fixed here so a deploy
# that forgets to set LLM_PROVIDER doesn't fall back to the ignored Anthropic path.
DEFAULT_PROVIDER = os.environ.get("LLM_PROVIDER", "openrouter")

# Persistence (Stage B). Defaults to a local SQLite file so `make dev` and the test suite run
# with zero setup; production sets DATABASE_URL to its managed Postgres.
DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{BACKEND_DIR / 'wright.db'}")

# Supabase — auth token verification fetches the project's public JWKS (ECC/RS signing keys),
# so no secret is needed. Empty in dev, where auth short-circuits to a local user.
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")

# Fallback vision model for image turns, used ONLY when the default model cannot read
# images. Empty by default because the default IS multimodal (see resolver/providers/
# openrouter.py) -- one model for the whole session, no mid-conversation switch.
#
# Set it to an OpenRouter id to re-enable routing if you pin a text-only default. It used to
# default to google/gemini-2.5-flash, which measured 0/2 on the co-editing check: it moved a
# piece the user had positioned by hand, both runs, while scoring 100% on everything else.
# Since a pinned reference stays in history, that model was handling EVERY later turn of a
# reference-led session -- at $0.30/$2.50 per M against the default's $0.03/$0.13.
VISION_MODEL = os.environ.get("VISION_MODEL", "")

# --- Stage C: per-user quotas + rate limits ------------------------------------------
# The one hard gate before a public URL: bound each user's spend on the paid APIs. Counts
# come from usage_events, so no extra store is needed. Defaults are generous (a real design
# session stays well under them); tune per env. Set QUOTAS_ENABLED=0 to disable entirely.
QUOTAS_ENABLED = _env_flag("QUOTAS_ENABLED", True)
# Rolling 24h cap per metered action.
# Service-wide daily caps (all users together) — the ceiling on what a traffic spike can spend.
GLOBAL_PER_DAY = {
    "render": _env_int("GLOBAL_RENDER_PER_DAY", 400),
    "resolver": _env_int("GLOBAL_RESOLVER_PER_DAY", 20000),
}

QUOTA_PER_DAY = {
    "resolver": _env_int("QUOTA_RESOLVER_PER_DAY", 300),
    "render": _env_int("QUOTA_RENDER_PER_DAY", 50),
    "index": _env_int("QUOTA_INDEX_PER_DAY", 150),
    "sam3d": _env_int("QUOTA_SAM3D_PER_DAY", 30),
    # "Make this real" requests from one visitor in a day (branch `app`).
    "lead": _env_int("QUOTA_LEAD_PER_DAY", 5),
    # Pictures uploaded (a shared room's picture, a capture for a render), links shared, pages fetched.
    "upload": _env_int("QUOTA_UPLOAD_PER_DAY", 60),
    "share": _env_int("QUOTA_SHARE_PER_DAY", 40),
    "fetch": _env_int("QUOTA_FETCH_PER_DAY", 40),
}
# Burst limit across all metered actions, per rolling minute (0 disables).
RATE_PER_MIN = _env_int("RATE_PER_MIN", 30)

# --- The room designer's allowance (pricing model: docs/archive/REWORK.md §0) -----------------------
# The designer's model calls are the one part of Wright that costs money per use, so the free
# tier is counted for the life of the account (not per day): a few rooms designed and a number
# of changes in words. Swaps and the package are computed in code and are never counted.
# There is no paid entitlement yet — raise these per environment for buyer tests.
FREE_ROOM_DESIGNS = _env_int("FREE_ROOM_DESIGNS", 2)
FREE_ROOM_CHANGES = _env_int("FREE_ROOM_CHANGES", 15)
# A guest's first room is the real designer's (the app asks for sign-in only after it has shown
# what it does); past these, a guest is asked to sign in. A guest id can be rotated, so these stay
# small and the day's budget below is the backstop.
FREE_GUEST_ROOM_DESIGNS = _env_int("FREE_GUEST_ROOM_DESIGNS", 1)
FREE_GUEST_ROOM_CHANGES = _env_int("FREE_GUEST_ROOM_CHANGES", 3)
# With this off, guests count against the account allowance above like anyone else.
DESIGNER_REQUIRES_SIGNIN = _env_flag("DESIGNER_REQUIRES_SIGNIN", True)
# The most the designer may spend across all users in a rolling day, in US dollars. Past it the
# route answers "no model" and the app lays out its plain stand-in room.
DESIGNER_BUDGET_USD_PER_DAY = float(os.environ.get("DESIGNER_BUDGET_USD_PER_DAY") or 20)
# List price per million tokens (in, out), used when the provider doesn't report a cost.
DESIGNER_USD_PER_M_IN = float(os.environ.get("DESIGNER_USD_PER_M_IN") or 3)
DESIGNER_USD_PER_M_OUT = float(os.environ.get("DESIGNER_USD_PER_M_OUT") or 15)

# Public share links are bearer capabilities, so every link gets a finite lifetime at issue
# time.  The value is copied into `share_links.expires_at`; changing this setting affects only
# future links and never revives or shortens an existing one.
# A shared room is posted where it stays up (TikTok, Instagram): links last a year.
SHARE_LINK_TTL_SECONDS = max(60, _env_int("SHARE_LINK_TTL_SECONDS", 365 * 24 * 60 * 60))

# Private-object delivery is deliberately short-lived.  Callers should persist an object key
# (not this URL) and ask the storage layer for a fresh URL when they need to display it.
PRIVATE_OBJECT_URL_TTL_SECONDS = max(60, _env_int("PRIVATE_OBJECT_URL_TTL_SECONDS", 15 * 60))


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

# Senior designers who sign off the designer agent's rooms (routes/reviews.py). Anyone in development.
REVIEWER_EMAILS = _env_list("REVIEWER_EMAILS", "")
