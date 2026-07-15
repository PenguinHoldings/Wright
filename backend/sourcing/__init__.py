"""Price pipeline — scrapes Egyptian retailers into normalized price snapshots.

Adapters (one per platform, config-driven per retailer) live in `sourcing/adapters/`;
retailer config in `data/retailers.json`; snapshots land in `data/prices/<retailer>.json`.
Refresh from the CLI: `python -m sourcing.refresh [--retailer id]`. The API never scrapes —
it only reads snapshots (see `sourcing/pricebook.py`).
"""
