"""Object-storage seam (Stage B).

Today a pass-through that returns the source URL unchanged; the real implementation
downloads the asset and re-uploads it to Cloudflare R2, returning a stable URL. Named now
because FAL's returned URLs are **ephemeral** — a stored render or a share link would 404
once FAL expires the URL. Copying output into our own storage on job completion is a Stage B
blocker; this is where it lands once R2 credentials exist.
"""
import os


def persist_external_url(source_url: str, key_prefix: str = "") -> str:
    """Copy an external (FAL) URL into our own bucket and return the durable URL.

    Until R2 is configured (R2_BUCKET unset), this passes the source URL through so dev works
    end-to-end. TODO(Stage B R2): stream `source_url` -> R2 under `key_prefix/<hash>`, return
    the public/signed R2 URL.
    """
    if not os.environ.get("R2_BUCKET"):
        return source_url
    return source_url  # placeholder until the R2 client is wired
