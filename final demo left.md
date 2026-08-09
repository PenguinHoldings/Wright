# Final demo — what's done, what's left, how to record

_Verified live 2026-08-10 against the running app. Everything marked ✅ was driven
end-to-end in a browser this session, not inferred from code._

---

## 1. The headline

**The whole arc works from one prompt.** Verified this session:

Floor plan in → one instruction → wall removed, full MEP laid out, apartment furnished
against a budget, six construction drawings generated. Bill landed at **~EGP 155k** under
a 250k budget.

That single run produced:

| | |
|---|---|
| Demolition | 1 wall removal (living/kitchen divider) |
| Power | 16 outlets, 7 switches, 3 AC units |
| Lighting | 7 light points |
| Plumbing | 3 supply points, 3 drainage points |
| Furniture | 20 real priced products |
| Drawings | 6 sheets (A-101, A-102, A-103, E-201, E-202, P-301) |

The transcript stayed clean — four activity groups (`annotate construction`,
`design services`, `Apartment scheme — 8 lines`, `set budget`) plus an Undo checkpoint.
No tool spam.

---

## 2. Done ✅

| Thing | Commit | Verified how |
|---|---|---|
| Drawing set — 6 sheets from the IR | `9eb83fe`, `91ec1e8` | Rendered + rasterised + eyeballed |
| Drawings stage tab | `8dc39b8` | Live: all 6 sheets switch, schedule pulls real catalog |
| Demo floor plan (11×8 m, 88 m², closed kitchen) | `1a71e06` | Live |
| Floor-plan import + confirm gate | `3d804cd` | Live: plan in → 6 rooms → workspace |
| W7 construction annotations | `2514422` | Live: resolver emits them correctly |
| Asset optimise (1.1 GB → 211 MB, normals computed) | working tree | Script output |
| Full demo compile from one prompt | — | Live this session |

**Repo state:** all code committed through `3d804cd`. The 93 optimised GLBs in
`frontend/public/assets` are still **uncommitted** — they're regenerable and large, so
decide deliberately whether they go in git.

---

## 3. Not done ❌

### W5 render-from-viewport — **the known weak beat**
`backend/render/fal.py` is still text-only `fal-ai/flux/dev` built from a scene
*description*. It renders *an* apartment, not *your* apartment. It will visibly disagree
with the room you just built.

**For the recording: do not show the Render button.** It's the one thing that would make
a partner distrust everything else on screen. Your application already says the render is
being "iterated on to reach professional quality" — that sentence survives fine without a
render in the video.

Plan when you pick it back up: capture the walk-view canvas → upload → send with product
photos to `fal-ai/nano-banana-2/edit`. ~1 day.

### Textured hero meshes
SAM 3D returns `POSITION + COLOR_0` — no textures, no UVs. The optimiser now computes
normals (fixes the faceted look) but the furniture still has no material detail.
`fetch-polyhaven.mjs` pulls CC0 models with real PBR sets; map them onto the existing
priced catalog rows. **Name/price/retailer stay as scraped** — only the mesh is a
visualisation proxy. That's normal practice and keeps the Bill honest.

### Dashed lines in the viewport — **undiagnosed, needs you**
Thin dashed lines along wall bases and mid-air in the walk view. I could not diagnose it:
this environment's browser pane won't composite the WebGL canvas (stuck at 300×150 — the
wedge HANDOFF documents), so the viewport is not visually inspectable here.
**Send a zoomed crop and it's a quick fix.**

### Resolved, not bugs
- **Orange cast** — `scene.timeOfDay` overrides the lighting preset entirely
  (`SceneCanvas.tsx:936`) and swaps the HDRI to `brown_photostudio`. `DEMO_SCENE` ships
  `midday` with `timeOfDay` unset, so a fresh import is already correct. Confirm on a hard
  reload before touching any lighting constants.
- **Gold ellipse on the sofa** — that's `SelectionRing` (`SceneCanvas.tsx:655`), the
  hover cue. Move the mouse off furniture before filming.

---

## 4. The honesty line

One thing to hold to, because it's the only claim in the demo the code can't back:

**The floor-plan extractor is not implemented.** `stagedExtractor` ignores the image and
returns the prepared demo flat. It's fine to import a plan on camera and say *"we import
the floor plan"* — the plan is real, the apartment is real, the geometry is real. It is
not fine to say or imply it works on any plan, because dropping a second plan disproves
it in one move. `frontend/src/floorplan/extract.ts` says this at the top of the file.

Everything else in the demo is real: real Cairo SKUs at scraped prices, real quantities,
real derived drawings.

---

## 5. Recording — exact steps

### Before you press record

```bash
cd backend && ./.venv/Scripts/python.exe -m uvicorn app:app --port 8000
```
```bash
cd frontend && npm run dev
```

Then, in the browser:

1. **Hard reload** (Ctrl+Shift+R). Non-negotiable — Vite HMR breaks the r3f canvas.
2. Open devtools console → `localStorage.clear()` → hard reload again. You want a clean
   Home screen with no prior project.
3. Set the model picker to **DeepSeek V4 Flash** (fastest; it's what the verified run used).
4. **Do one full rehearsal run.** It warms the asset cache, the pricebook, and the
   OpenRouter connection. The second run is visibly faster than the first.
5. Then `localStorage.clear()` + hard reload once more, and record the *third* run.
6. Close every other tab. Hide bookmarks. Full-screen the browser (F11).
7. Record at **1920×1080**. Don't record a 4K screen scaled down — the drawing linework
   goes mushy.

### The take

| # | Do this | Roughly |
|---|---|---|
| 1 | Home screen. Click **Import floor plan**, pick `Floor plans/HydePark_1.png` | 0:00–0:06 |
| 2 | Let the four extraction steps tick. Confirm shows 6 rooms with areas. Click **Open in Wright** | 0:06–0:14 |
| 3 | Orbit dollhouse lands — bare shell. Let it sit ~2 s | 0:14–0:17 |
| 4 | Paste the prompt (below), hit send | 0:17–0:22 |
| 5 | Let it run. Scheme cards tick through, bill climbs in the top bar | 0:22–0:45 |
| 6 | Click **Walk** or the **living** view chip. Move mouse OFF furniture | 0:45–0:52 |
| 7 | Click **Bill** — real IKEA Egypt / Ariika SKUs at real prices | 0:52–1:00 |
| 8 | Click **Drawings**. Step A-101 → A-102 → E-201 → P-301, ~2 s each | 1:00–1:15 |

**The prompt — paste this verbatim, it's the one that was verified:**

> Knock down the wall between the living room and the kitchen, then design and furnish the
> whole apartment — warm minimal, sage and cream, under EGP 250,000.

**Do not** touch the Render button. **Do not** hover furniture during the walk shot.

### If something goes wrong mid-take
Stop and restart the take. Don't try to recover on camera — the agentic loop is
non-deterministic and a recovery attempt reads as a bug even when it isn't.

---

## 6. Voiceover — yes, and record it separately

**Record the screen silent first. Narrate over it afterwards.**

Why voiceover at all: the two things that actually differentiate Wright are invisible on
screen. Nobody watching can tell that the sofa is a real IKEA Egypt SKU at its real
scraped price, or that the drawings were derived from the model rather than drawn. Those
are the whole pitch and they need six words each.

Why separate rather than live: talking while driving makes you slow down for the software
and speed up for the sentence. Both read as hesitation. Recording separately also lets you
cut dead air out of the screen capture without cutting your voice mid-word.

Register: a rehearsed Loom to a smart colleague. **Not** a launch video (no music bed, no
logo animation), **not** a user guide (never say "now I click here"). Your accent is an
asset — it's evidence you're in the market you're describing.

**Narration beats, roughly one per shot:**

1. *"This is a real floor plan from a New Cairo developer. This is how apartments are sold
   here — bare concrete, no kitchen, no bathroom, nothing."*
2. *"Wright turns it into a model it can actually reason about."*
3. *"One instruction."*
4. *"It takes the wall out, lays in the power, lighting and plumbing, and furnishes the
   whole flat to a budget."*
5. *"Every piece is a real product from a Cairo retailer at today's price. The apartment
   prices itself as it's built."*
6. *"And this is what a contractor actually needs. Demolition, power, plumbing — generated
   from the same model, so the drawings can never disagree with the bill."*

Close on the drawings, not the render. Optional 2–3 s end card:
**"Wright. The operating system for apartment fit-out."**

---

## 7. If you have time for exactly one more thing

Fix the dashed lines (needs your screenshot), then swap 4–5 hero meshes to Poly Haven for
the walk shot. That's the highest visual return per hour left.

W5 is a full day and the demo closes fine without it.
