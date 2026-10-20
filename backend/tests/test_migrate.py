"""scripts/migrate.py: fresh, tracked and untracked (pre-Alembic) databases all reach head."""
import os
import subprocess
import sys
from pathlib import Path

import sqlalchemy as sa

BACKEND = Path(__file__).resolve().parent.parent
# The newest revision (scripts/migrate.py CHAIN).
HEAD = "a8c4e6f0b2d9"


def _run(url: str, code: str) -> subprocess.CompletedProcess:
    env = {**os.environ, "DATABASE_URL": url, "APP_ENV": "production"}
    return subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=env, capture_output=True, text=True)


def _migrate(url: str) -> subprocess.CompletedProcess:
    r = _run(url, "from scripts.migrate import main; main()")
    assert r.returncode == 0, r.stderr[-2000:]
    return r


def _state(url: str):
    eng = sa.create_engine(url)
    insp = sa.inspect(eng)
    with eng.connect() as c:
        version = c.execute(sa.text("select version_num from alembic_version")).scalar()
    cols = {c["name"] for c in insp.get_columns("share_links")}
    return version, set(insp.get_table_names()), cols


def test_fresh_database(tmp_path):
    url = f"sqlite:///{tmp_path / 'fresh.db'}"
    _migrate(url)
    version, tables, cols = _state(url)
    assert version == HEAD and "analytics_events" in tables and "design_reviews" in tables and "expires_at" in cols


def test_untracked_full_schema_is_stamped_not_recreated(tmp_path):
    url = f"sqlite:///{tmp_path / 'legacy.db'}"
    # Tables made by create_all (as the Supabase DB was), with a row that must survive.
    r = _run(url, "import models; from db import Base, engine; Base.metadata.create_all(engine)\n"
                  "from sqlalchemy import text\n"
                  "with engine.begin() as c: c.execute(text(\"insert into users (id, email, created_at) values ('u1','a@b.c', CURRENT_TIMESTAMP)\"))")
    assert r.returncode == 0, r.stderr[-2000:]
    out = _migrate(url).stdout
    assert "stamping it" in out and HEAD in out
    version, _, _ = _state(url)
    assert version == HEAD
    with sa.create_engine(url).connect() as c:
        assert c.execute(sa.text("select count(*) from users")).scalar() == 1


def test_untracked_partial_schema_upgrades_the_rest(tmp_path):
    url = f"sqlite:///{tmp_path / 'partial.db'}"
    # Only the tables up to share_links, share_links without expires_at: stamp 8e5f361dad91.
    r = _run(url, "import models; from db import Base, engine\n"
                  "import sqlalchemy as sa\n"
                  "md = sa.MetaData()\n"
                  "for name in ('users','projects','scene_versions','usage_events','jobs'):\n"
                  "    if name in Base.metadata.tables: Base.metadata.tables[name].to_metadata(md)\n"
                  "sl = Base.metadata.tables['share_links'].to_metadata(md)\n"
                  "sl._columns.remove(sl.c.expires_at)\n"
                  "sl._columns.remove(sl.c.design)\n"
                  "for ix in list(sl.indexes):\n"
                  "    if 'expires_at' in ix.name: sl.indexes.remove(ix)\n"
                  "md.create_all(engine)")
    assert r.returncode == 0, r.stderr[-2000:]
    out = _migrate(url).stdout
    assert "8e5f361dad91" in out
    version, tables, cols = _state(url)
    assert version == HEAD and "analytics_events" in tables and "design_reviews" in tables and "expires_at" in cols


def test_tracked_database_is_left_to_alembic(tmp_path):
    url = f"sqlite:///{tmp_path / 'tracked.db'}"
    _migrate(url)
    assert "stamping" not in _migrate(url).stdout
