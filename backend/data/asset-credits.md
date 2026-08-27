# 3D asset credits

Web-sourced proxy models used in the viewport. These are **proxies** — stand-in geometry for
layout — bound to real buyable products for price/link (pillar B). Each carries an `attribution`
field in `assets.json`. CC-BY requires visible credit, so surface this list in the app (e.g. an
"About / credits" link) before shipping these publicly.

## Poly Pizza (CC-BY 3.0 — https://poly.pizza)

| Asset | Model | Author | License |
|-------|-------|--------|---------|
| `wardrobe.web_modern` | Large Wardrobe | Zsky | CC-BY |
| `desk.web_writing` | Writing Desk | Doug North Cook | CC-BY |
| `floor_lamps.web_modern` | Floor Lamp | Zsky | CC-BY |
| `lamp.web_table` | Table Lamp | Zsky | CC-BY |
| `shelf.web_bookcase` | Bookcase with Books | Quaternius | CC0 (Public Domain) |

Attribution is only strictly required for the CC-BY models, but we credit all of them.

## Notes
- GLB files live in `frontend/public/assets/` locally and are served from R2 in production
  (via `VITE_ASSET_BASE_URL`; the repo gitignores the asset trees). All five web pulls are
  Draco-optimized and uploaded to R2 (2026-08-27) — verified live at
  `${R2_PUBLIC_BASE_URL}/assets/{web_wardrobe,web_writing_desk,web_floor_lamp,web_table_lamp,web_bookcase}.glb`.
  To add more: `npm run optimize:assets` then `python scripts/upload_assets_r2.py` (resumable).
- To add more: find a model on poly.pizza, read its `model-viewer` `src` for the `{uuid}.glb.br`
  URL, `curl` it (curl auto-decompresses the Brotli into a valid GLB), drop it in
  `frontend/public/assets/`, register it in `assets.json` with the right `category` + real
  dimensions (metres) + `generated:false` + `attribution`, and add a row here.
