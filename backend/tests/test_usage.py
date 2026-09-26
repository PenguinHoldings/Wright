"""Usage-event recording — appends a row, and never raises out of the request path."""
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import models
from db import Base
from services.usage import record_usage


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


def test_records_an_event(session):
    s, user = session
    record_usage(s, user.id, "resolver", cost_usd=0.01, meta={"provider": "openrouter"})
    events = list(s.scalars(select(models.UsageEvent)))
    assert len(events) == 1
    assert events[0].kind == "resolver"
    assert events[0].user_id == user.id


def test_best_effort_never_raises(session):
    s, user = session
    # A non-JSON-serializable meta forces a commit failure; record_usage must swallow it.
    record_usage(s, user.id, "index", meta={"bad": {1, 2}})  # a set can't be JSON-encoded
    assert list(s.scalars(select(models.UsageEvent))) == []  # rolled back, nothing persisted
