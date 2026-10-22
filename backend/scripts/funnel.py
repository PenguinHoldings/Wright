"""Print the funnels from analytics_events — "where do people drop."

Run (from backend/):
    .venv/Scripts/python -m scripts.funnel                         # the original design-flow funnel
    .venv/Scripts/python -m scripts.funnel --units                 # the unit-page experiment, per compound/unit/language
    .venv/Scripts/python -m scripts.funnel --units --since 2026-10-21 --until 2026-11-21 --by compound

Reads the configured database (DATABASE_URL / dev SQLite), same as the app.
"""
import argparse
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import select  # noqa: E402

import models  # noqa: E402
from db import SessionLocal  # noqa: E402
from services.analytics import funnel_summary  # noqa: E402

# The unit-page experiment (docs/goal-unit-page.md §7), top to bottom.
UNIT_STEPS = ["landing_view", "picker_view", "compound_view", "unit_view", "tier_change", "room_open", "view_3d", "swap", "list_open", "share", "share_open", "lead_submit"]


def unit_funnel(db, since: datetime | None, until: datetime | None, by: str) -> dict[str, dict[str, int]]:
    """Distinct sessions per step, grouped by a prop (compound, unit, lang) — 'all' for one row."""
    q = select(models.AnalyticsEvent.name, models.AnalyticsEvent.session_id, models.AnalyticsEvent.props).where(models.AnalyticsEvent.name.in_(UNIT_STEPS))
    if since:
        q = q.where(models.AnalyticsEvent.created_at >= since)
    if until:
        q = q.where(models.AnalyticsEvent.created_at < until)
    sessions: dict[str, dict[str, set[str]]] = defaultdict(lambda: defaultdict(set))
    for name, sid, props in db.execute(q):
        props = props or {}
        key = "all" if by == "all" else (f"{props.get('compound', '—')}/{props.get('unit', '—')}" if by == "unit" else str(props.get(by, "—")))
        sessions[key][name].add(sid)
    return {k: {step: len(v.get(step, ())) for step in UNIT_STEPS} for k, v in sessions.items()}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--units", action="store_true", help="the unit-page funnel")
    ap.add_argument("--by", default="all", choices=["all", "compound", "unit", "lang"], help="group the unit funnel")
    ap.add_argument("--since", help="YYYY-MM-DD, inclusive")
    ap.add_argument("--until", help="YYYY-MM-DD, inclusive")
    args = ap.parse_args()
    day = lambda s: datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=timezone.utc)  # noqa: E731
    with SessionLocal() as db:
        if not args.units:
            s = funnel_summary(db)
            print(f"\nFunnel - {s['total_sessions']} sessions, {s['total_events']} events\n")
            for step in s["steps"]:
                pct = f"{step['pct_of_top']:5.1f}%" if step["pct_of_top"] is not None else "   — "
                bar = "#" * int((step["pct_of_top"] or 0) / 4)
                print(f"  {step['name']:16} {step['sessions']:6}  {pct}  {bar}")
            print()
            return
        groups = unit_funnel(db, day(args.since) if args.since else None, day(args.until) + timedelta(days=1) if args.until else None, args.by)
    if not groups:
        print("No unit-page events in that range.")
        return
    for key, steps in sorted(groups.items()):
        top = max(steps.values()) or 1
        print(f"\n{key}")
        for step in UNIT_STEPS:
            n = steps[step]
            print(f"  {step:14} {n:6}  {100 * n / top:5.1f}%  {'#' * int(25 * n / top)}")
    print()


if __name__ == "__main__":
    main()
