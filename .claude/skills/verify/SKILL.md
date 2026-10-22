---
name: verify
description: Launch and drive Wright locally to verify a change end-to-end.
---

# Verifying Wright (the unit pages)

## Launch (two background processes, via the preview tools in `.claude/launch.json`)

- `wright-api-standin` — the API on :8000 with blank paid keys (deterministic fakes, no spend).
- `wright-app` — `next dev` on :3000, for looking around; or `wright-app-prod` for anything timed:
  `npm run build`, then copy `app/.next/static` and `app/public` into `app/.next/standalone/app/`
  (the launch entry runs `node app/server.js` there).
- Stop every server before `npm run check` (the engine's timing tests fail beside one).

## Drive

- `node e2e/app-walk.mjs <outDir> http://127.0.0.1:3000 chromium --phone` — the whole flow (landing →
  area → compound → unit → tier → room → swap → list → share → friend view → lead) in English and
  Arabic, timed, failing on page errors, sideways scroll or tap targets under 44 px. Also `… webkit`.
- `node e2e/unit-shots.mjs http://127.0.0.1:3000 <width>` — screenshots of every screen in both
  languages into `docs/verification/unit-page/` (git-ignored, local only).
- On Windows use `127.0.0.1`, not `localhost` (+~200 ms per connection); set `CHROMIUM_PATH` to
  Playwright's `chromium-1234/chrome-win64/chrome.exe`.

## Gotchas

- A change to `next.config.ts` or a missed file-watch on OneDrive needs a dev-server restart.
- Timings mean something only on the production build, on mains power and a normal power plan.
- The lead step posts to the local API; never to production.
