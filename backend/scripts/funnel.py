"""Print the consumer funnel from analytics_events — "where do people drop."

Run:  backend/.venv/Scripts/python.exe -m scripts.funnel   (from backend/)
Reads the configured database (DATABASE_URL / dev SQLite), same as the app.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from db import SessionLocal  # noqa: E402
from services.analytics import funnel_summary  # noqa: E402


def main() -> None:
    with SessionLocal() as db:
        s = funnel_summary(db)
    print(f"\nFunnel - {s['total_sessions']} sessions, {s['total_events']} events\n")
    for step in s["steps"]:
        pct = f"{step['pct_of_top']:5.1f}%" if step["pct_of_top"] is not None else "   — "
        bar = "#" * int((step["pct_of_top"] or 0) / 4)
        print(f"  {step['name']:16} {step['sessions']:6}  {pct}  {bar}")
    print()


if __name__ == "__main__":
    main()
