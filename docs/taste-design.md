# Taste — detailed design (for owner review, 2026-09-26)

_Implements `REWORK.md` §3. Nothing here is built yet. Constraint: **no paid spend** — reading
reference photos (vision) waits for the later testing budget; everything else is free._

## 1. What taste has to achieve

A buyer opens Wright and, within ~4 minutes, sees **their own apartment designed the way they
like** — not one of four presets — and can tell *why* each choice was made. A couple can do it
together without one person's taste silently winning. Later, the AI designer edits this taste
("warmer", "more like the third photo") rather than individual products.

**Success = three measurable things**
1. **Prediction:** shown two designs Wright hasn't used for learning, Wright predicts which one
   the person prefers ≥ 75% of the time.
2. **Recognition:** ≥ 7 of 10 real buyers say the first full design "feels like me".
3. **Speed:** first full design in < 4 minutes on a phone; each "which one" choice < 10 s.

## 2. The structural change taste needs

Today each look offers **2 options per slot per grade** — taste would have nothing to choose
from. So:

- **One shared pool.** Every catalog entry (768 today) plus every IKEA product with a model
  (999) lives in one pool, each **tagged with the vocabulary below**. Looks stop owning option
  lists.
- **Looks become profiles.** Sand & Linen, Quiet Luxury, Neo-Classic and Boho become named
  points in taste space — starting positions and names for regions, not the only destinations.
- **Recipe colours come from the profile.** Procedural pieces (where no real product fits) take
  their colours from the profile's palette instead of a look's fixed palette.
- **Regression guard:** compiling each look's profile must reproduce today's designs closely
  (same families of finishes and pieces), so nothing we've tuned is lost.

## 3. The vocabulary (the profile's dimensions)

Each dimension is a score with an uncertainty (how sure Wright is). Scales are −1…+1 unless
listed as a set.

**Palette**
| Dimension | −1 ↔ +1 / values |
|---|---|
| Lightness | dark, moody ↔ light, airy |
| Temperature | cool ↔ warm |
| Saturation | muted ↔ rich |
| Contrast | tonal (one family) ↔ high contrast |
| Neutral family | white · greige · beige/sand · grey · cream |
| Accent family | none · green/sage · blue/navy · terracotta/clay · mustard/ochre · black |

**Materials**
| Dimension | values |
|---|---|
| Wood tone | none · pale (oak, birch, ash) · mid (natural oak, teak) · dark (walnut, wenge) |
| Wood presence | little ↔ lots |
| Stone | none · veined marble · travertine/limestone · terrazzo · dark stone |
| Metal | brass/gold · bronze · black · chrome/nickel |
| Textiles | linen · bouclé · velvet · leather · rattan/cane/jute (multi-select) |
| Finish sheen | matte ↔ gloss/polished |

**Form**
| Dimension | −1 ↔ +1 |
|---|---|
| Line | rectilinear ↔ curved |
| Visual weight | light, leggy ↔ grounded, heavy |
| Ornament | none ↔ detailed (mouldings, carving, tufting) |
| Formality | relaxed, low ↔ upright, formal |

**Composition**
| Dimension | −1 ↔ +1 |
|---|---|
| Pattern | plain ↔ layered pattern |
| Density | minimal ↔ collected |
| Symmetry | relaxed ↔ symmetrical |

**Architecture (finishing — where the money is)**
| Dimension | values |
|---|---|
| Floor preference | stone-look porcelain · wood/parquet · marble · terrazzo |
| Ceiling | flat · cove/shadow gap · stepped · coffered · beams/slats |
| Walls | paint · limewash/texture · panelling/mouldings · stone feature |
| Doors | flush · panelled · arched openings |

**Vetoes** (hard "never"): grey · gold · dark wood · black · gloss · pattern · marble · rattan ·
bright colour · velvet · … (chips; each removes matching options entirely).

**Hero pieces** (optional): specific things they love ("a big curved sofa", "a marble dining
table") — pinned into the design where they fit the grade and room.

**Lifestyle** (changes layouts and practical choices, not looks):
household (couple / young kids / teens / extended family) · reception (formal guests often /
rarely) · separate family living (yes/no) · cooking (heavy daily cooking → closed kitchen,
durable worktop / light) · helper's room · work from home · pets.

**Genre names** (derived, for the summary card only): warm minimal, Japandi, quiet luxury,
modern classic, neo-classic, boho, Mediterranean, mid-century, contemporary Arabic — each a
region of the space above, so Wright can say "Warm minimal, leaning Japandi".

## 4. Tagging the pool

Every product and finish gets a vector on the same vocabulary, done **offline once**:

- **Finishes (264, authored by us):** hand-tagged in `looks-src` authoring — they are few and
  they matter most. ~1 day.
- **IKEA (≈1,000):** automatic, free:
  - colour → neutral/accent/lightness/temperature from the colourway in the URL (already parsed);
  - material → wood tone, stone, metal, textile from title and product name words ("oak
    veneer", "walnut effect", "rattan", "velvet", "bouclé", "black metal");
  - form → partly from type names ("wing chair", "tufted", "round") and IKEA's own style
    families; the rest (line, ornament) **hand-tagged for the ~200 products actually shortlisted**,
    or by vision when the budget exists.
- **Every tag carries its source** (authored / parsed / hand / vision) so weak tags can be
  weighted less and fixed later.

## 5. The flow on a phone

_One screen, one decision. Every screen works one-handed._

**S1 — Who's designing?** "Just me" / "Me and my partner" (partner gets a link later).

**S2 — How you live** (5 quick taps, lifestyle §3). Skippable; defaults are sensible.

**S3 — A starting point** — nine full-bleed room images in a grid; "tap the ones you'd live in"
(pick 2–4). These are **our own renders** of the pool (free, pre-tagged), chosen to span the
space — not the four looks. Gives a rough profile in ~20 seconds.
_Later (with budget): "or add photos you love" — Pinterest, Instagram, screenshots._

**S4 — Which feels more like home?** The core. Their **reception, in their own apartment**,
shown as two versions (A/B, tap or swipe to flip, both full-screen, same camera). Each pair
differs in the one or two dimensions Wright is least sure about, everything else held equal.
Answers: A · B · "both" · "neither". 6–10 rounds; stops early when confident. Then 2–3 rounds
in the master bedroom (bedrooms are calmer — learns the room-role split). Each pair is rendered
from the live 3D (the snapshot pipeline we already use for renders), so it costs nothing.

**S5 — Never** — veto chips ("anything you never want?"). Optional.

**S6 — Your style** — a card: name ("Warm minimal, leaning Japandi"), palette swatches with
proportions, three material chips, and "what we learned" in plain words ("You like warm wood and
soft curves; you avoid grey and gloss"). Two buttons: **Build my home** · **Adjust** (a few
plain-language sliders: lighter ↔ darker, calmer ↔ bolder, warmer ↔ cooler).

**Then** the whole apartment compiles in < 1 s and opens in the configurator. Every piece and
finish has "Why this?" ("Walnut + curved arms — you picked both in rounds 2 and 5").

**Partner flow:** partner opens the link, does S2–S5 on their own phone (~3 minutes). Then **S7
— Where you agree**: "You both love warm wood and plain fabrics. You differ on colour: Omar
leans navy, Sara leans all-neutral." Choose how to resolve: **blend**, **by room** (e.g. study
navy, everything else neutral — Wright proposes the split), or **one tie-break round** shown to
both. Resolution is recorded in the design, visible to both.

## 6. How learning works (free maths, no model calls)

- **Profile** = for each dimension, a best guess and an uncertainty.
- **Seed (S3):** average the tags of picked images, weighted; uncertainty starts high.
- **Pairwise (S4):** a choice of A over B is evidence that the person prefers A's side on the
  dimensions where A and B differ. Update with a standard preference model (Bradley–Terry /
  logistic on the tag differences). "Both" = weak evidence the dimension matters little;
  "neither" = both directions are off → widen and shift toward the unexplored side.
- **Choosing the next pair:** pick the one or two most uncertain dimensions that *matter for the
  current room* (a ceiling style question in a bedroom is wasted); build A and B by compiling the
  profile nudged ± along them, holding everything else fixed.
- **Stop** when the key dimensions are confident enough or after 10 rounds.
- **Vetoes** are hard filters, never learned away.
- Everything is deterministic and replayable: the profile is the list of answers, so a design can
  be rebuilt, audited and explained.

## 7. The style compiler (profile → whole apartment)

Pure engine code, deterministic, < 1 s for a full apartment.

1. **Filter** the pool: slot/surface type, fits every placement it may go in, grade band,
   vetoes, lifestyle rules (heavy cooking → durable worktops; kids → no glass coffee tables).
2. **Score** each option = how well its tags match the profile, weighted by the profile's
   confidence per dimension, plus a bonus for pinned hero pieces.
3. **Compose, don't just rank** — the best individual pieces can clash. Decide in order of
   visual weight, carrying constraints forward:
   floors → walls → ceilings → kitchen & bath finishes → big furniture (sofa, bed, dining) →
   secondary pieces → accents. A small beam search (keep the best ~5 partial designs) respects:
   - **palette roles** 60 / 30 / 10: base (walls, floor, big upholstery) · secondary (wood,
     secondary upholstery) · accent (a few pieces, cushions later);
   - **one metal family** per home (two at most, never in one room);
   - **wood tones** within a tolerance of each other;
   - **pattern budget**: at most one bold pattern per room;
   - **room roles**: reception makes a statement (formality +, contrast +), bedrooms calmer
     (saturation −, density −), wet rooms practical.
4. **Grade and budget** apply on top (existing `fitBudget`, now over the tagged pool).
5. **Explain:** every pick stores the top two reasons, traced to the answers that produced them.

## 8. References (later, with the testing budget)

Photos in → one vision call per photo (well under $0.001): elements with boxes and tags on the
same vocabulary. The person taps what they like in each ("this sofa", "the arches", "these
colours") — likes and dislikes both count. Wright keeps what's **consistent across photos**
(five of seven show warm wood → strong; one blue sofa → noise) and translates aspiration to the
grade ("this marble at Lux is marble-look porcelain"). References feed the same profile as S3/S4
— one learning system, several ways in.

## 9. Testing it

- **Offline:** synthetic buyers (hidden target profiles) answer S4 honestly; measure how many
  rounds until the compiled design matches their hidden taste. Tunes pair selection and stopping.
- **Regression:** each look's profile compiles back to (close to) today's look designs.
- **With people:** 10 buyers, 5 of them couples. Measures: held-out pair prediction (≥ 75%),
  "feels like me" (≥ 7/10), time to first design (< 4 min), and for couples, whether both feel
  represented.

## 10. Build order (each step shippable and tested)

| Step | What | Done when |
|---|---|---|
| T1 | Vocabulary + tagging (finishes by hand, IKEA parsed, shortlist hand-tagged) | every pool entry has tags + sources |
| T2 | Style compiler with "why"; looks as profiles | the four looks compile back to today's designs; unit tests on coherence rules |
| T3 | Flow S1–S6 with pairwise learning on the live 3D | a solo buyer reaches a full design in < 4 min; offline synthetic test passes |
| T4 | Households (partner link, S7 resolution) | a couple's merged design records who won what, per room |
| T5 | References via vision | waits for the testing budget |
| T6 | AI designer edits the profile ("warmer", "less busy") | agent tools act on the profile, not only on slots |

## 11. Owner answers (2026-09-27)

1. **S3 images:** generated with **GPT Image 2** (through the owner's Codex subscription, so no
   API spend), guided by reference photos. Each image is prompted from a **target profile
   vector**, so its tags are known by construction (source `authored`) — no vision tagging
   needed. The prompts and target vectors live in the repo; the images are produced offline.
2. **Control:** the three plain sliders (lighter ↔ darker, calmer ↔ bolder, warmer ↔ cooler)
   plus "Why this?" swaps. No per-dimension controls.
3. **Couples:** offer all three — blend, by room (Wright proposes the split), or one tie-break
   round; the couple chooses and the choice is recorded.
4. **Catalog breadth:** IKEA-only thinness at the quiet-luxury / neo-classic end is acceptable
   for the first tests; be honest where options are thin. A second source comes after testing.

### The original questions

1. **S3 images:** our own renders of the pool (free, consistent, shows *buildable* rooms) — or
   real interior photography (more aspirational, needs licensing and tagging)?
2. **How much control:** after S6, should people be able to adjust individual dimensions, or
   only the three plain sliders and "Why this?" swaps (simpler, harder to break)?
3. **Couples:** is "by room" resolution culturally right (e.g. the reception follows the wife's
   taste, the study the husband's), or should Wright always blend?
4. **Catalog breadth:** taste is capped by what's buildable. With IKEA only, the warm-minimal and
   Scandinavian end is rich; quiet luxury and neo-classic are thin. Is that acceptable for the
   first tests, or should a second furniture source come before real buyers see it?
