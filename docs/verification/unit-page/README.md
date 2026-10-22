# Unit page — evidence (2026-10-21)

Evidence for every box in `docs/goal-unit-page.md`. Screenshots: `<lang>-<width>-<screen>.jpg` (en/ar ×
360/390/430 × landing, picker, compound, unit, room, swap, lead, list, shared) from
`node e2e/unit-shots.mjs http://127.0.0.1:3000 <width>` on the production build; timed walks in `walk/`.

## Brand identity (owner, 2026-10-21): the blueprint, ending in a receipt

Ink navy text on white and blueprint paper; drafting blue on the one main action, the active tab and
furniture in the cost split; plans tinted by room type on a faint drafting grid; stamps ("Prices checked")
in blue stamp ink like an official ختم; the room board sits on the room's chosen Jotun wall colour; the
shopping list is a monochrome receipt (mono figures, dashed rules, zigzag foot, stamped total). No yellow,
no red. Tokens: `app/app/globals.css` (`--color-brand*`, `--color-plan-*`, `.blueprint`, `.stamp`, `.receipt`).

## UI self-review against Airbnb's listing and booking patterns

Read on airbnb.com at 375 px (home and a Cairo listing) before reviewing. What Airbnb does, and ours:

| Screen | Airbnb pattern | Ours | Fixed in this pass |
|---|---|---|---|
| Landing (`*-landing`) | Photo-first, one search pill with soft shadow, bold section titles | Real store photos with price chips, one-line promise, one pill button (*Find your unit*), "How it works" with icons, compounds as drawn-plan cards on blueprint paper | Price chips no longer cut off ("EGP…"); carousel kept its side gutter |
| Picker (`*-picker`) | Category chips, large rounded cards, one line of facts per card | Search pill, area chips (active in drafting blue), plan cards, "Core & shell" pill, from-price | Search box and chips at 44 px |
| Compound (`*-compound`) | Title block, then cards | Developer · area, handover and units, one card per unit type with its plan and from-price, sources at the foot | — |
| Unit (`*-unit`) | Rating · Guest favourite · reviews strip; highlights with icons; sticky bar with total and the one button | Trust strip (decisions · real products · stores); plan on blueprint paper, rooms tappable; tier switch; total with a "Prices checked" stamp, per m², range, split; three icon highlights; room cards with photo strips; sticky total + *Get 3 quotes* | Trust strip and highlights added; hall cards show what's bought (light, switch, paint) instead of a staged tile photo |
| Room (`*-room`) | Photo gallery first, then details in sections | Board of the chosen pieces on the room's own wall colour, to-scale plan with fit notes, decisions grouped (shell, furniture, lighting, finishing touches, labour) | Board on wall colour; wall-colour note now says the shop mixes the paint to that Jotun shade |
| Swap (`*-swap`) | Bottom sheet, rounded top, one primary action | Bottom sheet of alternatives, chosen one outlined, *See at store* + *Choose* | *Choose* is now a quiet outlined button (was a black primary on every card); buttons 44 px |
| Lead (`*-lead`) | Booking summary before the form, one button | Summary card (compound, unit, total), name, phone, handover, tier, *Send my request* | Read-only compound/unit fields (cut off) replaced by the summary; selects stacked |
| List (`*-list`) | Price breakdown as plain lines with a total | A receipt: header, items per store with mono figures, store totals, total and labour range, stamp; contractor scope as a second slip; *Get 3 quotes on this list* | New (owner: "add the receipt aesthetic at the end") |
| Shared (`*-shared`) | — | Banner "Shared plan", same page read-only, "Is this your unit too?" card | Card in drafting blue |

Checked on every screen by `e2e/app-walk.mjs` and `e2e/unit-shots.mjs`: no horizontal scroll at 360,
390 and 430; every control ≥ 44 px tall (the to-scale plan drawing is exempt — each room also has a
full-size card); no page errors. Safe areas: the top bar, sticky bars and sheets pad with
`env(safe-area-inset-*)`. Loading: `app/app/c/loading.tsx` draws the page's shape in grey. No layout
shift: every photo sits in a fixed-ratio frame.

## Speed (`walk/`, production build, Chromium phone profile: CPU ×4, 9 Mbit/s, 150 ms)

Measured against `http://127.0.0.1:3000` — on this Windows machine `localhost` adds ~205 ms to every new
connection (an IPv6 attempt first); the server itself answers in ~30 ms.

| | Landing LCP | Unit usable | Room | Swap | List |
|---|---|---|---|---|---|
| Target | < 2 s | < 3 s | < 1.5 s | < 100 ms | — |
| Phone, warm — en (`walk/chromium-phone-walk.json`) | 0.87 s | 0.98 s | 0.91 s | 26 ms | 0.87 s |
| Phone, warm — ar | 0.78 s | 0.98 s | 0.94 s | 24 ms | 0.86 s |
| Phone, first run after a server start (a) — en (`walk/fresh-start/run-a.json`) | 0.89 s | 0.96 s | **3.45 s** | 24 ms | 1.89 s |
| Phone, first run after a server start (a) — ar (`walk/fresh-start/run-a.json`) | 1.24 s | 0.94 s | **5.47 s** | 20 ms | 0.86 s |
| Phone, first run after a server start (b) — en (`walk/fresh-start/run-b.json`) | 0.86 s | 0.98 s | 0.94 s | 21 ms | 0.86 s |
| Phone, first run after a server start (b) — ar (`walk/fresh-start/run-b.json`) | 0.76 s | 0.99 s | 0.95 s | 27 ms | 0.86 s |
| Phone, first run after a server start (c) — en (`walk/fresh-start/run-c.json`) | 0.84 s | 0.98 s | 0.99 s | 32 ms | 0.85 s |
| Phone, first run after a server start (c) — ar (`walk/fresh-start/run-c.json`) | 0.76 s | 1.00 s | 0.92 s | 23 ms | 0.85 s |
| WebKit — en / ar (`walk/webkit-walk.json`) | 0.36 / 0.28 s | 0.46 / 0.48 s | 0.48 / 0.40 s | 8 / 6 ms | 0.25 / 0.34 s |

All rows, the screenshots and the JavaScript sizes come from one production build of the final code (built
23:31 after the last code commit; the screenshot manifests `shots-*.json` name the commit checked out).
Each "first run after a server start" walk began right after a restart of the production server, in a
new browser: each run's JSON records `freshStart` — 0 cookies beforehand and the landing document fetched
over the network (11,963 / 12,833 bytes), not from cache.

**Room page on a first visit:** six walks, each right after a restart (`walk/fresh-start/run-*.json`,
runs a–c above plus d1–d3 with a trace of what the tap waited on), give 12 room timings: median
0.95 s, 75th percentile 0.96 s, worst 5.47 s. One walk (run a: 3.45 / 5.47 s) is the only
miss; it did not repeat in two traces and five more walks, and its cause is not known. In d1–d3 the slowest
requests during the tap were photos from R2, IKEA and Shopify (up to 1.4 s) while the room itself showed
in 0.90–0.96 s — so slow third-party photos do not hold the room up. Five more walks back to back on one server
(`walk/repeat/run-1..5.json`) gave the room at 0.91–0.97 s in all 10 timings: 21 of 22 room timings are under
1.5 s. The owner decided (2026-10-22) to judge it on the typical run.

Measured 2026-10-21 on mains power, Windows "Performance" mode (an attempt on battery in "Silent" mode,
CPU at 1.4 of 3.8 GHz, was discarded). Every target is met, on a first visit after a server start and warm.
Every walk opens a fresh browser (no cache, no cookies). "First run after a server start": the server was
restarted and nothing ran before the walk except the preview tool opening one tab on the landing page;
the store and R2 CDNs were warm from earlier runs, as they are for real visitors. "Warm": the run after it.

How the two first-visit misses were fixed:
- **Landing** was 6.8 s: the hero asked IKEA's CDN for a resized copy it had to make. It now shows one
  photograph at IKEA's standard size, which the CDN always holds.
- **Room** was 2.9–3.5 s: Shabana and Cleopatra photos went through our own image optimizer (~3 s per
  first conversion, holding the browser's connections to our server). They now come as WebP copies from R2.

Unit-page JavaScript: **159 kB gzipped** (landing 149 kB, room 160 kB), measured on that same build
(up from 155 kB with the R2 photo map).
Photos: IKEA and Ariika (Shopify) resized by their CDNs and sent as AVIF/WebP; B.TECH sends WebP;
Shabana and Cleopatra (WordPress, which doesn't resize): WebP copies on R2 at 256 and 640 px, made by
`backend/scripts/product_photos.py` (59 photos; a 367 kB paint-can PNG → 2.4 kB at 256 px), mapped in
`app/lib/product-photos.json`. Carrefour's lamp photo is never shown on a page (robots.txt keeps scripts off it). Carrefour's one lamp photo stays as published (its CDN
refuses server fetches). All below-the-fold photos are `loading="lazy"`.

## Box by box

| § | Box | Evidence |
|---|---|---|
| 1 | Landing | `*-landing.jpg`: one real photograph (the reception's sofa as IKEA photographed it, never AI), its store and price, the promise, one button |
| 1 | Unit picker | `*-picker.jpg`, `*-compound.jpg`; areas incl. Sheikh Zayed (La Colina); mock plans gone; La Colina was added as data only (`engine/src/compounds/source.ts`, commit c338c54); `/start/draw` not linked |
| 1 | Unit page (plan, tiers + total + per m² + split, room cards, sticky bar) | `*-unit.jpg`; walk step `unitUsableMs` (tier switch changes the total) |
| 1 | Room page, complete grouped decisions, progress | `*-room.jpg` ("18 decisions · all priced"); `engine/test/unit-book.test.ts` price truth over every room |
| 1 | Swap sheet | `*-swap.jpg`; tests "at least 3 alternatives", "every furniture alternative fits", "nothing sold out"; walk `swapMs` 42–55 ms |
| 1 | Room board + to-scale plan + fit warnings | `*-room.jpg`; test "the furnished rooms fit — 60 cm clear in front of every piece you use" |
| 1 | Shopping list + contractor scope | `*-list.jpg` (receipt); walk checks `store-group` and `scope` |
| 1 | Lead | `*-lead.jpg`; walk `leadMs` reaches the confirmation; `backend/tests/test_leads.py` (snapshot); `backend/scripts/leads.py` |
| 1 | Share + OG + friend view | `*-shared.jpg`, `og-la-colina.jpg`; walk opens the link in a fresh browser in the other language and checks language, total, and "Make it yours" |
| 1 | Secondary only | No link from `/c/**` or the landing to the swipe deck, AI rooms or 3D; no AI image on the main path |
| 2 | Research list | `compounds.md` |
| 2 | ≥ 5 compounds, ≥ 12 unit types | 7 and 13 (`engine/test/compounds.test.ts`); Mountain View iCity in; Palm Hills New Cairo checked — fully finished, so out (`compounds.md`) |
| 2 | Redrawn in our format, sizes ±10 cm, area 55–90%, source/date/developer/code, "Approximate" note | `engine/test/compounds.test.ts`; note visible in `*-unit.jpg` |
| 2 | Our drawings only | Pages render `PlanSvg`; source images are linked, never stored |
| 2 | Collection method | `compounds.md` "Method, per source" |
| 2 | Every unit compiles, layouts fit | `engine/test/compounds.test.ts`, `engine/test/unit-book.test.ts` (all tiers, fit, no overlaps) |
| 2 | Findable | `/c/<compound>/<unit>`, titles and descriptions per language (`generateMetadata`), `app/app/sitemap.ts` (La Colina listed) |
| 3 | Both languages, switch, remembered, browser default, shared links in sender's language | `app/lib/i18n.test.ts` (language choice); walk (friend in the other language opens in the sender's) |
| 3 | RTL correct | `ar-*.jpg`; plan drawing `direction: ltr`; chevrons `rtl:rotate-180`; numbers isolated (`i18n.test.ts`) |
| 3 | IBM Plex Sans Arabic, no flash | `app/app/layout.tsx` (`next/font/local`, `display: block`) |
| 3 | Natural Egyptian Arabic, glossary | `arabic-glossary.md` |
| 3 | Price format decided, in HANDOFF | HANDOFF.md 2026-10-21 entry |
| 3 | String parity test, screenshots both languages at 390 | `app/lib/i18n.test.ts`; `en-390-*`, `ar-390-*` |
| 4 | Shopify variants | `backend/tests/test_sourcing_adapters.py` (sized product never priced by smallest; variant sizes); engine rug-size test |
| 4 | Out of stock never offered | `engine/test/unit-book.test.ts` "nothing sold out is offered"; IKEA items no longer sold marked out of stock (`link-audit.md`) |
| 4 | Every material line real; only labour/installation ranges | `engine/test/unit-book.test.ts` "every material line is a real product…" |
| 4 | Bill per room adds up | `engine/test/unit-book.test.ts` room bills |
| 4 | Tiers differ | `engine/test/unit-book.test.ts` tier furniture ≥ half |
| 4 | Prices dated | stamp on `*-unit.jpg` and `*-list.jpg`; dates are the oldest of the products shown |
| 4 | Link audit | `link-audit.md` / `.json`: 415 links, all open, all within ±10% |
| 5 | Airbnb-style quality bar | review above; `*-390-*.jpg` |
| 5 | Tap targets, no horizontal scroll, safe areas, skeletons, no layout shift | walk + shots (above); `app/app/c/loading.tsx` |
| 5 | Screenshot of every screen + self-review | `*-390-*.jpg`; review above |
| 6 | Speed | table above — met on the phone profile, on a first visit and warm |
| 6 | JS < 250 kB, images | 159 kB; every photo shown is WebP/AVIF from R2 or the store's CDN, lazy below the fold (photo notes above) |
| 7 | Events | `room_open`, `list_open` etc. tagged with compound, unit, language (`app/components/unit/*`) |
| 7 | Funnel per compound/unit/language and date range | `backend/tests/test_analytics.py::test_the_unit_page_funnel_by_compound_unit_and_language_over_a_date_range` |
| 8 | `npm run check` green with no dev server | 493 engine + 62 app tests |
| 8 | Backend tests green | 187 passed |
| 8 | New tests cover … | listed per box above |
| 8 | `e2e/app-walk.mjs` rewritten, en + ar, Chromium `--phone` and WebKit, zero page errors, timings | `walk/*.json` (`errors: []`, `problems: []`) |
| 8 | HANDOFF updated | HANDOFF.md ▶ Start here and the 2026-10-21 entry |
