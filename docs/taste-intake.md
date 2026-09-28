# Taste intake: from quiz to a personal designer (2026-09-28)

_Supersedes the S3 "tap starting points" step of `docs/taste-design.md`. The vocabulary, the style
compiler, the pairs, households and "Why this?" stay; what changes is **how Wright gets to know
someone**, and that what it learns becomes the memory of their own designer._

## The problem

The old flow was nine images, a few A/B rounds and a chip list. It learned coarse numbers and
said nothing back. People felt they were filling in a form, not meeting a designer. A good
designer's first meeting does three things the quiz didn't:

1. **Listens to a life, not a style.** Nobody can name their style. Everyone can describe their
   grandmother's flat in Zamalek, the hotel in Sharm, what drives them mad about where they
   live, how Friday lunch works.
2. **Watches reactions.** Designers flip through a stack of photos with a client and watch what
   makes them lean in — the whole room, and the one detail ("those arches").
3. **Writes it back.** A brief the client reads and says "yes, that's us" — or corrects.

## The pipeline (built)

```
 Talk (≈90 s)         Swipe (≈2 min)             Their home (≤4 rounds)   Brief
 designer interview → adaptive deck of 45 rooms → A/B in their apartment → letter + "what I heard"
        │                    │                           │                     │ corrections
        ▼                    ▼                           ▼                     ▼
      said               swipe (+details)              pair                  said (strength 1)
        └──────────────── evidence[] on the profile ───────────────────────────┘
                                  │  one logistic model, re-fitted after every answer
                                  ▼
                 profile (vocabulary means + how sure) → style compiler → whole apartment
                                  │
                                  └→ brief → the designer agent's memory in the configurator
```

**One learning model** (`engine/src/taste/evidence.ts`). Liking for anything — a room photo, a
detail, their own room — is σ(θ·x + b) over ~60 vocabulary features. Interview statements are a
prior on θ (firm statements, firm prior); swipes and tapped details are logistic observations;
pairs are Bradley–Terry on the difference. MAP by Newton's method, < 1 ms in the browser; the
posterior spread is "how sure Wright is". Every answer is kept, so a profile is replayable and
every belief traces to what the person said or did (`whyToken`: "You said: 'big curved sofas'",
"You loved the travertine coffee table").

**The designer interview** (`backend/taste/interview.py`, `/api/taste/interview`). Warm, one
question per turn, ≤ 6 turns, tap answers for phones. Each turn returns the next question and
what the LAST answer revealed, on the fixed vocabulary only: signals with the person's own words
as quotes, room wishes, places, things they keep, vetoes, lifestyle. Under each answer the app
shows "Heard: light, airy · not dark wood" — learning is visible and correctable. No model →
a fixed script with literal keyword reading, so the flow never breaks.

**The swipe deck** (`data/taste/deck.json`, `app/public/taste/deck/`). 45 photographs of Cairo
compound apartments spanning the space — reception salons, dining for twelve, kitchens, baths,
bedrooms, entrances and material close-ups; warm minimal to gilded classic, contemporary
Arabic, Sahel white, moody, maximalist, deliberately polarising ones. Generated free with GPT
Image through the owner's Codex plan (`scripts/taste/deck-images.mjs`, prompts written by GPT-6
Astra to a coverage brief), then **read by a vision model** onto the vocabulary plus 3–6
nameable details each (`engine/scripts/deck-annotate.ts`). Cards are chosen adaptively (most
informative next, σ′·xᵀΣx), open with rooms they'll probably like, vary room types, stop at 12–24.
Keep / pass / love by button or swipe; tap a detail once to love it, twice for "not for me".

**The brief** (`backend/taste/brief.py`, `/api/taste/brief`; `engine/src/taste/brief.ts`).
Headline, a short letter in second person that echoes what they said, how each room should feel,
**tensions** in their evidence and how the design resolves them, places and kept pieces. Below
it, "What I heard", each belief with its reason and a "Not me" button (a correction is the
strongest evidence). No model → an honest template brief.

**The personal designer.** The brief rides on the design (`profile.brief`) and goes into every
designer-agent turn (`describeDesign` → "Brief: …"); the agent is told to design from it and let
replies show it remembers them.

**Models and cost.** Production: OpenRouter (`TASTE_MODEL`, default DeepSeek V4 Flash), a JSON
schema per call; an interview is ~6 short calls + 1 brief ≈ US$0.002 per buyer. Development:
`TASTE_LLM=opencode|codex` runs the owner's subscriptions through their CLIs (free, 10–25 s a
turn; refused when `APP_ENV=production`).

## Testing it cheaply

- **Synthetic buyers** (`engine/scripts/taste-sim.ts`, free maths): 60 hidden-taste buyers.
  Held-out ranking of unseen rooms after N swipes:

  | cards | random order | adaptive | interview + adaptive |
  |---|---|---|---|
  | 8 | 0.64 | 0.68 | **0.75** |
  | 12 | 0.69 | 0.71 | **0.78** |
  | 20 | 0.73 | 0.75 | **0.79** |

  Three things said in the interview plus 8 swipes ≈ 24 random swipes. Trait recovery doubles
  (corr 0.30 → 0.62 at 8 cards).
- **Simulated people** (`engine/scripts/persona-sim.ts`): a model plays six distinct Cairo
  buyers with life stories through the REAL intake — talking to the API's interviewer, looking at
  each deck photo, tapping details — then rates 10 rooms it never saw (does Wright predict them?)
  and judges its own brief ("feels like me", 1–10, what's wrong), with ablations (interview only
  / deck only / both). Ready; first run was cut short when both dev plans hit their usage caps.
- **E2E:** `e2e/taste.mjs` walks interview → deck → pairs → brief → configurator at phone and
  desktop sizes.
- **Real people** (the gate that matters): 5–10 buyers, the §1 measures of `taste-design.md`.

## Where this goes next (not built)

Ordered by value per effort.

1. **Their own photos** (needs the vision budget, ~$0.001/photo): screenshots, Pinterest,
   Instagram, "the flat we're leaving" → the same deck annotation → `swipe`-like evidence with
   the details they tap. The consistency across photos is the signal.
2. **Voice interview.** Egyptians talk more freely than they type; a phone mic + transcription
   turns the interview into a 2-minute chat. Same endpoint.
3. **Implicit evidence from the configurator.** Every swap, revert and "Why this?" open is a
   pair (chosen over the previous). The designer keeps learning after the intake; the brief
   updates ("you've moved warmer since we met").
4. **Concept boards before the whole home.** Three directions the profile supports — the safe
   one, the signature one, one braver — as moodboards of real swatches and pieces; choosing one
   is the strongest pair of all.
5. **Couples, properly.** Both do the interview; the brief names who wants what and the
   tensions *between* them, and proposes the split (the household machinery exists).
6. **A generated room from the brief.** An image of *their* reception from the brief as a
   "this is where we're going" moment (Codex image generation proved the quality; production
   needs a paid image model or on-device later).
7. **Deck breadth.** Grow to ~150 cards (the pipeline is free, only time); per-room decks for
   kitchens and baths; three missing cards (`dining-limewash-elm`, `salon-ochre-parquet`,
   `detail-terrazzo-chrome`) once the Codex cap resets: `node scripts/taste/deck-images.mjs`
   then `npx tsx engine/scripts/deck-annotate.ts`.
8. **Designer memory beyond the brief:** a running decisions log ("rejected brass twice",
   "keeping the father's desk — study") the agent writes to, so every session starts where the
   last one ended.
