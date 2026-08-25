"""Current-user dependency — provider-agnostic (Stage B).

Real verification (Supabase-issued JWTs) slots into `_verify_token`; until the provider is
wired, production requests are rejected there on purpose rather than trusting anything. Dev
and test short-circuit to a stable local user so the app runs with no auth provider at all.

Every user-scoped route depends on `get_current_user` and then filters by the returned
user's id — that filtering is the ownership guard (§04 IDOR), not this function.
"""
from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

import models
from config import APP_ENV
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


def _verify_token(token: str) -> dict:
    """Verify a Supabase auth JWT and return its claims (email, sub, name).

    TODO(Stage B auth): validate the HS256 signature with SUPABASE_JWT_SECRET (or the project
    JWKS), check exp/aud, and map claims. Stubbed until the Supabase project + secret exist;
    production auth is intentionally closed until then rather than trusting an unverified token.
    """
    raise HTTPException(status_code=501, detail="auth provider not configured")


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
