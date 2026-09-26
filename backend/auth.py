"""Current-user dependency — provider-agnostic (Stage B).

Real verification (Supabase-issued JWTs) slots into `_verify_token`; until the provider is
wired, production requests are rejected there on purpose rather than trusting anything. Dev
and test short-circuit to a stable local user so the app runs with no auth provider at all.

Every user-scoped route depends on `get_current_user` and then filters by the returned
user's id — that filtering is the ownership guard (§04 IDOR), not this function.
"""
import uuid
from functools import lru_cache

from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

import models
from config import APP_ENV, SUPABASE_URL
from db import get_session

DEV_EMAIL = "dev@wright.local"


def _get_or_create(
    db: Session,
    email: str,
    name: str | None = None,
    provider: str | None = None,
    subject: str | None = None,
) -> models.User:
    user = db.scalar(select(models.User).where(models.User.email == email))
    if user is None:
        user = models.User(email=email, name=name, auth_provider=provider, auth_subject=subject)
        db.add(user)
        db.commit()
        db.refresh(user)
    return user


@lru_cache(maxsize=1)
def _jwks_client():
    import jwt

    if not SUPABASE_URL:
        raise HTTPException(status_code=500, detail="SUPABASE_URL not configured")
    return jwt.PyJWKClient(f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json")


def _verify_token(token: str) -> dict:
    """Verify a Supabase-issued JWT against the project's JWKS and return normalized claims.

    Supabase signs with ECC (ES256) / RS256; the public keys are fetched from the JWKS
    endpoint (cached), so no shared secret is stored. Any verification failure -> 401.
    """
    import jwt

    try:
        signing_key = _jwks_client().get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
        )
    except HTTPException:
        raise
    except Exception:  # noqa: BLE001 — any decode/JWKS failure is an auth failure
        raise HTTPException(status_code=401, detail="invalid auth token")
    meta = claims.get("user_metadata") or {}
    return {
        "email": claims.get("email"),
        "sub": claims.get("sub"),
        "name": meta.get("full_name") or meta.get("name"),
    }


def get_current_user(
    authorization: str | None = Header(default=None),
    x_dev_user: str | None = Header(default=None),
    db: Session = Depends(get_session),
) -> models.User:
    # Dev/test: no auth provider needed. A stable local user, or a named one via X-Dev-User
    # (lets tests simulate multiple accounts).
    if APP_ENV != "production":
        return _get_or_create(db, x_dev_user or DEV_EMAIL, name="Dev User")

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="missing bearer token")
    claims = _verify_token(authorization[len("Bearer ") :])
    email = claims.get("email")
    if not email:
        raise HTTPException(status_code=401, detail="token has no email")
    return _get_or_create(
        db, email, name=claims.get("name"), provider="supabase", subject=claims.get("sub")
    )


def get_optional_user(
    authorization: str | None = Header(default=None),
    x_dev_user: str | None = Header(default=None),
    db: Session = Depends(get_session),
) -> models.User | None:
    """Like get_current_user but never raises — returns None for anonymous callers. Used by the
    analytics endpoint, whose top-of-funnel events (a stranger opening a share link) have no
    session. Any auth failure degrades to anonymous rather than a 401."""
    try:
        if APP_ENV != "production":
            return _get_or_create(db, x_dev_user, name="Dev User") if x_dev_user else None
        if not authorization or not authorization.startswith("Bearer "):
            return None
        claims = _verify_token(authorization[len("Bearer ") :])
        email = claims.get("email")
        if not email:
            return None
        return _get_or_create(
            db, email, name=claims.get("name"), provider="supabase", subject=claims.get("sub")
        )
    except Exception:  # noqa: BLE001 — analytics must never break on auth; fall back to anonymous
        return None


ANON_DOMAIN = "anon.wright.local"


def _anon_user(db: Session, anon_id: str | None) -> models.User:
    """A per-browser anonymous actor. Wright is free and asks for sign-in only at save, so the
    designer and renders run for strangers too. Spend stays bounded by the per-actor quotas
    and, since a client can rotate its id, by the service-wide daily caps (enforce_global)."""
    try:
        key = str(uuid.UUID(anon_id or ""))
    except ValueError:
        raise HTTPException(status_code=401, detail="missing session id")
    return _get_or_create(db, f"{key}@{ANON_DOMAIN}", name="Guest", provider="anonymous", subject=key)


def get_actor(
    authorization: str | None = Header(default=None),
    x_dev_user: str | None = Header(default=None),
    x_wright_anon: str | None = Header(default=None),
    db: Session = Depends(get_session),
) -> models.User:
    """Who is spending: the signed-in user when a bearer token is sent, else a guest."""
    if APP_ENV != "production" or (authorization and authorization.startswith("Bearer ")):
        return get_current_user(authorization, x_dev_user, db)
    return _anon_user(db, x_wright_anon)
