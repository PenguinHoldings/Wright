# Competitive Landscape — AI Spatial Design & Staging

_Due-diligence research, June 2026. Companion to `due-diligence-memo.md`._

**Purpose:** Map who is actually in this space, how they're priced, who they
sell to, and where the genuine white space is. Written to be argued against —
if a claim here is wrong, the strategy built on it is wrong.

---

## 1. The market is real and growing, but the easy segment is already taken

The virtual-staging / AI-interior market is not speculative:

- Virtual-staging market sized **$0.57B–$1.33B in 2026** depending on definition,
  growing **13.5%–26% CAGR** to **$4.7B–$10.8B** by the early 2030s. ([instantinteriorai](https://instantinteriorai.com/blog/virtual-staging-statistics-2026-market-size-costs-roi-real-estate-trends), [marketgrowthreports](https://www.marketgrowthreports.com/market-reports/virtual-staging-solution-market-100477))
- **68% of realtors** already use AI tools in workflow (2025). Staged homes sell
  **~73% faster** (52 → ~30 days). AI staging is **$1–$15/photo** vs. 95–99% cheaper
  than physical staging. ([instantinteriorai](https://instantinteriorai.com/blog/virtual-staging-statistics-2026-market-size-costs-roi-real-estate-trends))

**The catch:** that growth is concentrated in the *commodity photo-restyle* segment,
and that segment is already won. The unit economics are a race to $1/photo. Wright
should not enter here.

---

## 2. The four competitor clusters

### Cluster A — Photo-restyle (stateless diffusion on a photo)
The mass market. Upload a room photo → restyled photo. No scene state, no geometry,
no editability beyond re-rolling the prompt.

| Tool | Buyer | Price | Notable |
|------|-------|-------|---------|
| **REimagineHome** (Styldod) | Realtors, photographers | $29–99/mo | **1.5M users**; already does **shoppable** with IKEA/West Elm/Target/Wayfair ([toolchase](https://toolchase.com/tool/reimagine-home/)) |
| **Spacely AI** | Designers w/ 3D models | $15–120/mo, credit-based | Positions on SketchUp/Revit → photoreal ([spacely](https://www.spacely.ai/), [morphed](https://morphed.app/blog/spacely-ai-interior-design)) |
| **Collov AI** | Staging empty units | from $16/mo, free tier | Virtual-staging focused ([saasworthy](https://www.saasworthy.com/product/collov-ai)) |
| InteriorAI, ArchiVinci, Genroom, +dozens | Mixed | $10–30/mo | Commodity; thin wrappers ([homedesigns.ai](https://homedesigns.ai/go/10-best-ai-interior-design-tools-in-2026-honest-comparison/)) |

**Read:** crowded, cheap, undifferentiated. **REimagineHome already shipped Wright's
"sourcing layer"** (shoppable, real retailers) at 1.5M-user scale. Wright's sourcing
work is *not* a differentiator against this cluster — do not position on it.

### Cluster B — CAD-render (render a 3D model you already built)
Veras, D5 Render, Spacely's Revit path. Buyer already owns a 3D model; the tool
adds photoreal/AI lighting. Veras integrates into Revit/SketchUp/Rhino/Forma/ArchiCAD.
**Gap:** requires you to have *already modeled the scene* — pure visualization, no
authoring, no design iteration from intent.

### Cluster C — Architecture / massing (proptech-adjacent)
Autodesk **Forma** (site analysis, massing, environmental sim — the dominant tool),
**TestFit** (real-estate test fits, unit config), **Hypar** (parametric templates),
**Speckle** (BIM data layer). Developer-facing, optimization-led, **no aesthetic
identity**. (See `architecture-expansion.md` §6.)

### Cluster D — Incumbents / model companies (the co-founder's argument)
- **Adobe Firefly** — *the* serious threat. Firefly 2026 ships **3D-to-image /
  scene-to-image**: upload a block-out, Firefly wraps it in textures + lighting from
  a prompt. Commercially-safe, indemnified, embedded in Photoshop/CC. ([creativebloq](https://www.creativebloq.com/design/design-software/can-adobes-new-custom-firefly-models-finally-tame-ai), [adobe](https://www.adobe.com/products/firefly/discover/generative-ai-in-architecture.html))
- **Autodesk** — owns the BIM workflow; AI features arriving via Forma.
- **Google/OpenAI** — Gemini/Nano-Banana image models that Wright itself depends on.

This is the strongest form of "the incumbents will do this." It must be answered
head-on, not waved away (see §4 and `moat-stress-test.md`).

---

## 3. The white space — what literally no one owns

Across all four clusters, **nobody combines**:

1. A **persistent, editable scene** (retained IR) you mutate by intent — not a
   one-shot photo restyle you re-roll.
2. **Consistency under iteration** — "move that sofa, keep everything else identical,
   now show me the same room at dusk" — which stateless diffusion *cannot* guarantee.
3. A **persistent Style Profile** — a firm's/buyer's aesthetic identity that carries
   across sessions. (`architecture-expansion.md` §6 confirms: *every* competitor
   starts from zero each session.)
4. Aimed at a buyer who **iterates** rather than one-shot stages.

Cluster A has #nothing of this. Cluster B requires you to pre-build the model.
Cluster C has no aesthetic layer. Cluster D (Firefly) has the render but **still no
persistent editable named scene** — it restyles a block-out statelessly each time.

**The opening is the editing loop + symbol layer + style profile — not the render.**
The render is commoditizing fast (that's Adobe/Google's game); Wright should treat the
renderer as swappable and own the layer above it.

---

## 4. Honest competitive risks

| Risk | Severity | Note |
|------|----------|------|
| Adobe Firefly 3D-to-image eats the render step | **High** | Mitigation: don't compete on render. Own the IR + edit loop; swap Firefly *in* as a renderer if it's better. |
| REimagineHome / Spacely move "up" into editable scenes | Medium | Their stateless-photo architecture makes this a rebuild, not a feature. Time-boxed lead, not a permanent moat. |
| Commodity restyle is "good enough" for most buyers | **High** | True for realtors. False for iterating buyers (off-plan config, designers). This is why buyer choice is everything. |
| Wright's sourcing layer is already commoditized | Medium | REimagineHome shipped it at scale. Reposition sourcing as a *conversion feature for developers*, not a differentiator. |

---

## 5. Bottom line

- The market is real; the **commodity segment is lost** (don't enter Cluster A).
- The **white space is the editable scene + style profile for an iterating buyer** —
  unoccupied across all four clusters.
- **Adobe is the real threat, and only to the render step.** That validates the
  thesis's own claim (render strictly downstream, renderer swappable) — *provided*
  Wright actually owns the IR + edit loop and doesn't drift into being a restyler.
- The buyer who iterates, in this region, is the **off-plan customizer / developer
  finish-config** use case — see `due-diligence-memo.md` and `customer-discovery-nawy.md`.

### Sources
- Market size/ROI — [instantinteriorai](https://instantinteriorai.com/blog/virtual-staging-statistics-2026-market-size-costs-roi-real-estate-trends), [marketgrowthreports](https://www.marketgrowthreports.com/market-reports/virtual-staging-solution-market-100477), [businessresearchinsights](https://www.businessresearchinsights.com/market-reports/virtual-staging-solution-market-113888)
- Competitors — [REimagineHome/toolchase](https://toolchase.com/tool/reimagine-home/), [Spacely](https://www.spacely.ai/), [Spacely review/morphed](https://morphed.app/blog/spacely-ai-interior-design), [Collov/saasworthy](https://www.saasworthy.com/product/collov-ai), [homedesigns.ai roundup](https://homedesigns.ai/go/10-best-ai-interior-design-tools-in-2026-honest-comparison/)
- Incumbents — [Adobe Firefly/creativebloq](https://www.creativebloq.com/design/design-software/can-adobes-new-custom-firefly-models-finally-tame-ai), [Adobe Firefly architecture](https://www.adobe.com/products/firefly/discover/generative-ai-in-architecture.html)
