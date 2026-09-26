"""The Postgres URL must resolve to the driver we ship (psycopg2-binary)."""
from sqlalchemy import create_engine

from db import _normalize


def test_supabase_urls_pin_psycopg2():
    for raw in ("postgres://u:p@h:6543/postgres", "postgresql://u:p@h:6543/postgres"):
        url = _normalize(raw)
        assert url == "postgresql+psycopg2://u:p@h:6543/postgres"
        assert create_engine(url).dialect.driver == "psycopg2"


def test_other_urls_untouched():
    assert _normalize("sqlite:///x.db") == "sqlite:///x.db"
    assert _normalize("postgresql+psycopg2://h/db") == "postgresql+psycopg2://h/db"
