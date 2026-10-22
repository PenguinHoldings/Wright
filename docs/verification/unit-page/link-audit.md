# Link audit — every product the unit pages show

Run 2026-10-21 with `backend/scripts/link_audit.py` (named client, robots.txt, 2 s between requests).
415 links: 414 ok, 1 not checked (robots.txt).

Price drift is the live price against the price we show, for links that open and name the product.

Drift: median +0.0%, within ±10% for 405 of 405.

## Not checked by the script, or to fix

| Status | Store | Product | Shown | Live | Link |
|---|---|---|---|---|---|
| not checked (robots.txt) | Carrefour Egypt | Philips GU10 Essential LED lamp, warm light (50 W equivalent | 80 | — | https://www.carrefouregypt.com/mafegy/en/other-bulbs/philips-essential-led-3-2-50w-gu10/p/523194 |

## What the audit found and what was fixed (2026-10-21)

- **IKEA pages are drawn in the browser**, so their HTML names no product and no price; the first run's
  IKEA results were meaningless. IKEA is now read through its public search API (the one
  `sourcing/adapters/ikea.py` uses), by item number, falling back to the product's name for
  combinations.
- **IKEA had raised prices since the July snapshot:** 56 of 223 items by more than 10% (up to 3.5×, the
  Vihals coffee table 1,795 → 6,295), none cheaper. `--apply` wrote the live prices into
  `backend/data/prices/ikea_eg.json` with each row's own `checked` date; `npm run data` rebuilt. New
  picks were audited in turn until none were left (four rounds).
- **No longer sold at IKEA Egypt (19), dropped** (marked out of stock, so never picked or offered):
  POÄNG Rocking-chair; HEMNES Coffee table 90x90 cm; FJÄLLBO Coffee table 90x46 cm; LISABO Side table 45x45 cm; ÄSPERÖD Side table 45 cm; HATTÅSEN Bedside table/shelf unit; LISTERBY Side table 50 cm; HEMNES Bedside table 46x35 cm; KLIMPFJÄLL Dining table 240x95 cm; NACKANÄS Table 80 cm; PINNTORP Chair; MALM Bed frame, high 160x200 cm; MALM Bed frame, high, w 2 storage boxes 140x200 cm; HEMNES Bed frame with 2 storage boxes 90x200 cm; IDANÄS Bookcase 81x39x211 cm; LAGKAPTEN / SPÄND Desk 120x60 cm; TIDTABELL Rug, flatwoven 133x195 cm; VEDBÄK Rug, low pile 170x230 cm; HILJA Curtains, 1 pair 145x300 cm.
- **Checked by hand in the browser** (robots.txt keeps scripts off): Carrefour's Philips GU10 lamp,
  EGP 80, as shown. B.TECH's structured data says 19,000 for the Tornado 1.5 hp AC while its page
  shows 19,890 LE; we show the page's price.
- **Every product on the unit pages is now dated 2026-10-21**, and each page says the oldest date of
  the prices it shows.
