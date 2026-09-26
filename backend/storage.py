"""Object storage (Stage B) — copy generated output off ephemeral hosts into our own R2.

FAL's returned URLs expire, so a stored render or a share link would 404 without this
copy-on-completion step (a Stage B blocker). Here we stream the source into Cloudflare R2
(zero egress) under a content-hashed key and return the durable public URL.

R2 is optional: if it isn't configured (R2_BUCKET unset), `persist_external_url` passes the
source URL straight through, so dev works end-to-end with no cloud account. All credentials
come from env — no secret is ever hardcoded.
"""
import hashlib
from pathlib import Path
import mimetypes
import os
import secrets

import httpx


def _config(*, require_public: bool = True) -> dict | None:
    """R2 settings from env, or None when not fully configured (-> pass-through).

    Public catalog/render delivery needs ``R2_PUBLIC_BASE_URL``.  Private objects are served
    through S3 presigned URLs and therefore need only the bucket endpoint and credentials.
    """
    bucket = os.environ.get("R2_BUCKET")
    endpoint = os.environ.get("R2_ENDPOINT")
    key_id = os.environ.get("R2_ACCESS_KEY_ID")
    secret = os.environ.get("R2_SECRET_ACCESS_KEY")
    public_base = os.environ.get("R2_PUBLIC_BASE_URL")
    if not all((bucket, endpoint, key_id, secret)) or (require_public and not public_base):
        return None
    return {
        "bucket": bucket,
        "endpoint": endpoint,
        "key_id": key_id,
        "secret": secret,
        "public_base": public_base.rstrip("/") if public_base else None,
    }


def _client(cfg: dict):
    """Lazy S3 client for R2. boto3 is imported here so the module loads without it when R2
    is unused (dev/tests)."""
    import boto3
    from botocore.config import Config

    return boto3.client(
        "s3",
        endpoint_url=cfg["endpoint"],
        aws_access_key_id=cfg["key_id"],
        aws_secret_access_key=cfg["secret"],
        region_name="auto",
        config=Config(signature_version="s3v4"),
    )


def _extension(url: str, content_type: str | None) -> str:
    if content_type:
        ext = mimetypes.guess_extension(content_type.split(";")[0].strip())
        if ext:
            return ".jpg" if ext == ".jpe" else ext
    path = url.split("?", 1)[0]
    dot = path.rfind(".")
    return path[dot:] if 0 <= dot and len(path) - dot <= 5 else ".bin"


def store_bytes(data: bytes, content_type: str | None, key_prefix: str = "") -> str | None:
    """Put raw bytes into R2 under a content-addressed key and return the durable public URL,
    or None when R2 isn't configured (dev). Content-addressing (sha256) makes the key
    non-enumerable — you can't guess it without already holding the exact bytes — which is how
    user photos on our bucket stay private-by-obscurity while remaining durable (references and
    renders must outlive any short signed-URL TTL). We own the object, so it is also deletable
    (`delete_stored`), unlike a third-party upload."""
    cfg = _config()
    if cfg is None:
        return None
    digest = hashlib.sha256(data).hexdigest()
    ext = _extension("", content_type)
    key = f"{key_prefix.strip('/')}/{digest}{ext}" if key_prefix else f"{digest}{ext}"
    _client(cfg).put_object(
        Bucket=cfg["bucket"],
        Key=key,
        Body=data,
        ContentType=content_type or "application/octet-stream",
    )
    return f"{cfg['public_base']}/{key}"


def store_private_bytes(
    data: bytes,
    content_type: str | None,
    key_prefix: str = "objects",
    expires_in: int | None = None,
) -> dict | None:
    """Store a private customer artifact and return its key plus a short-lived GET URL.

    Private keys always live under ``private/`` and include fresh randomness.  They are not
    content-addressed public URLs: two customers uploading identical bytes must not share a
    deletable object or gain an enumerable capability.  The returned ``url`` is a convenience
    for an immediate provider hand-off; callers must persist ``key`` and mint a fresh URL on
    every later read.

    The function is intentionally a storage seam only.  Ownership/database registration belongs
    to the route that knows the authenticated user and project; no external object is deleted
    here implicitly.
    """
    cfg = _config(require_public=False)
    if cfg is None:
        return None
    prefix = key_prefix.strip("/") or "objects"
    # Keep callers from accidentally placing private material in the public catalog namespaces.
    if (
        ".." in prefix.split("/")
        or prefix in {"assets", "textures", "catalog"}
        or prefix.startswith(("assets/", "textures/", "catalog/"))
    ):
        raise ValueError("private objects cannot use a public catalog prefix")
    digest = hashlib.sha256(data).hexdigest()
    ext = _extension("", content_type)
    key = f"private/{prefix}/{secrets.token_hex(16)}{ext}"
    _client(cfg).put_object(
        Bucket=cfg["bucket"],
        Key=key,
        Body=data,
        ContentType=content_type or "application/octet-stream",
        CacheControl="private, no-store",
    )
    return {
        "key": key,
        "sha256": digest,
        "content_type": content_type or "application/octet-stream",
        "size_bytes": len(data),
        "url": signed_private_url(key, expires_in=expires_in),
    }


def signed_private_url(key: str, expires_in: int | None = None) -> str | None:
    """Mint a bounded presigned GET URL for a registered private key.

    Rejecting non-``private/`` keys is a hard boundary: this helper cannot be used to mint
    bearer URLs for the public catalog or arbitrary bucket paths.
    """
    if not key.startswith("private/") or ".." in key.split("/"):
        return None
    cfg = _config(require_public=False)
    if cfg is None:
        return None
    try:
        requested = int(expires_in) if expires_in is not None else None
    except (TypeError, ValueError):
        requested = None
    if requested is None:
        from config import PRIVATE_OBJECT_URL_TTL_SECONDS

        requested = PRIVATE_OBJECT_URL_TTL_SECONDS
    # S3 presigned URLs should never become long-lived bearer credentials.  The upper bound is
    # an application invariant even if an operator accidentally sets a huge env value.
    ttl = max(1, min(requested, 60 * 60))
    return _client(cfg).generate_presigned_url(
        "get_object",
        Params={"Bucket": cfg["bucket"], "Key": key},
        ExpiresIn=ttl,
    )


def delete_private_key(key: str) -> bool:
    """Delete one explicitly-owned private key; never accept public/catalog paths."""
    if not key.startswith("private/") or ".." in key.split("/"):
        return False
    cfg = _config(require_public=False)
    if cfg is None:
        return False
    try:
        _client(cfg).delete_object(Bucket=cfg["bucket"], Key=key)
        return True
    except Exception:  # noqa: BLE001 — deletion audit records failure without retrying blindly
        return False


def delete_stored(url: str) -> bool:
    """Delete an object we previously stored, addressed by its public URL. Returns True on a
    real deletion, False if R2 is unconfigured or the URL isn't ours (never raises). The
    deletion path §04 asks for so a user's reference/capture can actually be removed. Only
    application-owned mutable prefixes are accepted; public catalog assets are immutable and
    cannot be removed through this helper."""
    cfg = _config()
    if cfg is None:
        return False
    prefix = cfg["public_base"] + "/"
    if not url.startswith(prefix):
        return False
    key = url[len(prefix):]
    if not key.startswith(("user-content/", "renders/", "private/")):
        return False
    try:
        _client(cfg).delete_object(Bucket=cfg["bucket"], Key=key)
        return True
    except Exception:  # noqa: BLE001 — deletion is best-effort
        return False


def persist_external_url(source_url: str, key_prefix: str = "") -> str:
    """Copy an external URL into R2 and return the durable public URL. Content-addressed:
    identical bytes reuse the same key, so retries never duplicate. Best-effort — on any
    failure the source URL is returned unchanged so a render is never lost to a storage hiccup.
    """
    cfg = _config()
    if cfg is None:
        return source_url  # R2 not configured (dev) — pass through the source URL
    try:
        resp = httpx.get(source_url, follow_redirects=True, timeout=60)
        resp.raise_for_status()
        content_type = (resp.headers.get("content-type") or "").split(";")[0].strip() or None
        stored = store_bytes(resp.content, content_type, key_prefix)
        return stored or source_url
    except Exception:  # noqa: BLE001 — storage must not lose a render; fall back to source
        return source_url


# ─── Local development store ──────────────────────────────────────────────────
# With neither R2 nor FAL configured (a laptop, CI, the sandbox), uploads land on local disk and
# are served by the API under /api/uploads/. Never used in production.
LOCAL_UPLOADS = Path(__file__).resolve().parent / ".uploads"


def store_local(data: bytes, content_type: str | None, key_prefix: str = "") -> str | None:
    if os.environ.get("APP_ENV", "development") == "production":
        return None
    digest = hashlib.sha256(data).hexdigest()
    ext = _extension("", content_type)
    rel = f"{key_prefix.strip('/')}/{digest}{ext}" if key_prefix else f"{digest}{ext}"
    target = LOCAL_UPLOADS / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return f"/api/uploads/{rel}"
