# 3D asset credits

Web-sourced proxy models used in the viewport. These are **proxies** — stand-in geometry for
layout — bound to real buyable products for price/link (pillar B). Each carries an `attribution`
field in `assets.json`. CC-BY requires visible credit, so surface this list in the app (e.g. an
"About / credits" link) before shipping these publicly.

## Poly Pizza (CC-BY 3.0 — https://poly.pizza)

| Asset | Model | Author |
|-------|-------|--------|
| `wardrobe.web_modern` | Large Wardrobe | Zsky |
| `desk.web_writing` | Writing Desk | Doug North Cook |

## Notes
- GLB files live in `frontend/public/assets/` locally and MUST be uploaded to R2 for production
  (assets are served from R2 via `VITE_ASSET_BASE_URL`; the repo gitignores the asset trees).
  Files to upload: `web_wardrobe.glb`, `web_writing_desk.glb`.
- To add more: find a model on poly.pizza, read its `model-viewer` `src` for the `{uuid}.glb.br`
  URL, `curl` it (curl auto-decompresses the Brotli into a valid GLB), drop it in
  `frontend/public/assets/`, register it in `assets.json` with the right `category` + real
  dimensions (metres) + `generated:false` + `attribution`, and add a row here.
