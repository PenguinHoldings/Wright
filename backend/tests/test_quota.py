"""Per-user quotas — daily caps and per-minute burst, both counted from usage_events."""
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import config
import models
from db import Base
from services.quota import enforce_quota


@pytest.fixture()
def session():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine, expire_on_commit=False)()
    user = models.User(email="u@wright.local")
    s.add(user)
    s.commit()
    yield s, user
    s.close()


def _add(s, user_id, kind, n):
    for _ in range(n):
        s.add(models.UsageEvent(user_id=user_id, kind=kind))
    s.commit()


def test_under_the_daily_cap_passes(session, monkeypatch):
    s, u = session
    monkeypatch.setattr(config, "QUOTA_PER_DAY", {"render": 5})
    monkeypatch.setattr(config, "RATE_PER_MIN", 0)
    _add(s, u.id, "render", 4)
    enforce_quota(s, u.id, "render")  # no raise


def test_daily_cap_blocks_with_429(session, monkeypatch):
    s, u = session
    monkeypatch.setattr(config, "QUOTA_PER_DAY", {"render": 5})
    monkeypatch.setattr(config, "RATE_PER_MIN", 0)
    _add(s, u.id, "render", 5)
    with pytest.raises(HTTPException) as e:
        enforce_quota(s, u.id, "render")
    assert e.value.status_code == 429


def test_per_minute_burst_blocks(session, monkeypatch):
    s, u = session
    monkeypatch.setattr(config, "QUOTA_PER_DAY", {})
    monkeypatch.setattr(config, "RATE_PER_MIN", 3)
    _add(s, u.id, "resolver", 3)
    with pytest.raises(HTTPException) as e:
        enforce_quota(s, u.id, "resolver")
    assert e.value.status_code == 429


def test_disabled_is_a_noop(session, monkeypatch):
    s, u = session
    monkeypatch.setattr(config, "QUOTAS_ENABLED", False)
    _add(s, u.id, "render", 100)
    enforce_quota(s, u.id, "render")  # no raise even far over any limit


def test_global_render_cap_applies_across_users(monkeypatch):
    from datetime import datetime, timezone

    from fastapi import HTTPException
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    import config
    import models
    from db import Base
    from services.quota import enforce_global

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    monkeypatch.setattr(config, "QUOTAS_ENABLED", True)
    monkeypatch.setitem(config.GLOBAL_PER_DAY, "render", 2)
    for i, email in enumerate(["a@x", "b@x"]):
        u = models.User(email=email, name=email)
        db.add(u)
        db.flush()
        db.add(models.UsageEvent(user_id=u.id, kind="render", meta={}, created_at=datetime.now(timezone.utc)))
    db.commit()
    import pytest
    with pytest.raises(HTTPException) as raised:
        enforce_global(db, "render")
    assert raised.value.status_code == 429
