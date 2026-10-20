"""Print the "make it real" leads, newest first: python -m scripts.leads [--status new] [--csv]

Reads DATABASE_URL like the API (production: the Supabase pooler URL from Render's settings).
"""
import argparse
import csv
import sys

from sqlalchemy import select

import models
from db import SessionLocal


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--status", default=None, help="only leads with this status (new, called, passed, closed)")
    ap.add_argument("--csv", action="store_true", help="CSV for a spreadsheet")
    args = ap.parse_args()
    q = select(models.Lead).order_by(models.Lead.created_at.desc())
    if args.status:
        q = q.where(models.Lead.status == args.status)
    with SessionLocal() as db:
        leads = list(db.scalars(q))
    cols = ["created_at", "name", "phone", "area", "wants", "timing", "status", "id"]
    if args.csv:
        w = csv.writer(sys.stdout)
        w.writerow(cols)
        for lead in leads:
            w.writerow([getattr(lead, c) for c in cols])
        return
    for lead in leads:
        print(f"{lead.created_at:%Y-%m-%d %H:%M}  {lead.name:<24} {lead.phone:<18} {lead.area:<20} {lead.wants:<10} {lead.timing:<16} {lead.status}")
    print(f"{len(leads)} lead(s)")


if __name__ == "__main__":
    main()
