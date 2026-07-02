# Architecture Expansion Research
_Sonnet — June 2026_

---

## Context

Wright's thesis is a domain-agnostic AI creative workspace — starting in interior design and expanding into architecture, fashion, fabrication, and beyond. This document researches the feasibility of the architecture expansion specifically, including whether the civil/structural engineering layer could be meaningfully automated.

The prompt for this research: architects are visibly using Gemini image models in production (faster and higher quality than traditional renders), which suggests real traction. The question is what it would actually take to build into this, and whether the "civil engineering is a solved problem" intuition holds.

---

## 1. Current AI Traction in Architecture

The traction is real, not hype.

- 46% of architects already use AI tools in production. 23% plan adoption in the near term. That's a 20% year-on-year jump.
- Adoption is concentrated in **concept and visualization phases** — exactly where Wright operates. The use case (faster, higher-quality concept renders using image models) is the dominant entry point.
- **Autodesk Forma** (formerly Spacemaker) dominates schematic design: site planning, sun/wind/noise analysis, in seconds instead of overnight batch runs. This is the closest existing analogue to what Wright would build.
- **Veras** is the leading AI rendering tool with direct integration into Revit, SketchUp, Rhino, Vectorworks, ArchiCAD, Forma, and AllPlan. Pure visualization play.
- **GPT-4V and Gemini Vision** are being used for PDF/image interpretation, sketch-to-plan conversion, and design exploration. Not yet production-critical but growing fast.
- 7% of Midjourney queries are architecture-related — a meaningful signal of where designers are exploring.
- **TestFit** generates parking and unit configurations in real time. **Hypar** encodes design standards into reusable parametric templates. **Speckle** is the open-source data layer connecting BIM tools.

The gap: none of these tools carry a persistent aesthetic identity across a firm's work. No Style Profile equivalent exists. This is Wright's differentiator.

---

## 2. Civil and Structural Engineering: Is It a Solved Problem?

The intuition is half-right.

### What is solved (or tractable)

- **FEA computation** is genuinely automated. Recent research achieved 100% success across 432 CAD-to-FEA configurations with zero mesh failures. The FEA software market is $7.82B in 2026, projected to $14.72B by 2031.
- **Standard structural analysis** (load paths, gravity loads, lateral systems for conventional buildings) follows well-defined code formulas. Software like SAP2000, ETABS, and SkyCiv handles this reliably.
- **Early-stage code checking** (setbacks, floor area ratio, occupancy classification, egress requirements) is increasingly automatable using semantic BIM data.
- Automation can reduce structural drafting time 40–60% on conventional projects.

### What is not solved

**Code compliance complexity.** Building codes vary by jurisdiction: IBC in the US, Eurocodes in the EU, plus local amendments in every jurisdiction. A compliance check for a building in NYC is different from one in LA, which is different from one in Germany. There is no single model that covers this. It's a lookup and interpretation problem per project location.

**Connection design.** How structural members connect — embed plates, moment frames, shear connections — is where most structural failures originate. This requires judgment about fabrication tolerance, site conditions, and failure mode analysis that doesn't reduce to a formula.

**Novel structures.** Standard residential and commercial construction follows well-documented precedent. Anything with long spans, unusual geometry, new materials, or atypical loading requires genuine structural engineering judgment. The automation assumptions break here.

**PE stamp liability.** This is the hard wall. In every US jurisdiction, a licensed Professional Engineer must sign and seal structural drawings. The engineer assumes personal legal liability for the design. No AI tool can bear this liability. This is not a technical limitation — it's a legal one that won't change soon. Professional certification frameworks have not adapted to define what "AI-assisted structural design" means for PE licensing.

**The practical consequence:** You can automate the computation. You cannot automate the certification. A building's structural design always ends with a human engineer signing their name to it.

### The right framing

Civil/structural engineering is not a solved problem for *end-to-end automation*. It is a solved problem for *the calculation layer*, with a mandatory human judgment and certification layer on top. The automation opportunity is real (40–60% drafting time reduction) but bounded (the last 10% of decisions carries 100% of the liability and cannot be delegated).

---

## 3. Architecture Workflow and Where AI Fits

Architectural projects move through roughly four phases:

| Phase | Description | AI feasibility |
|---|---|---|
| **Concept / massing** | Massing studies, site response, design language | High — fully tractable |
| **Schematic design** | Floor plate generation, test fits, spatial layout | High — Forma's core value |
| **Design development** | System coordination, facade resolution, code compliance | Medium — AI as filter/alert, human resolves |
| **Construction documents** | Stamped drawings, trade coordination, specifications | Low — PE stamp required, multi-discipline negotiation |

Wright's pipeline (Resolver → Mutator → Scene → Render) maps directly to concept and schematic phases. The value is fastest in the phase where the design language is still being formed — before the building locks into a system. This is also where aesthetic identity matters most, which is exactly where the Style Profile adds leverage.

Design development and construction documents are where architectural work becomes regulated, multi-discipline, and liability-bearing. AI works best here as a checker and alerter — not as a generator.

---

## 4. What the Expansion Would Actually Require

### Scene IR: from room to building

Wright's current scene IR (rooms, walls, zones, slabs, doors, windows) would need to extend upward in scale:

- **Site**: footprint, setbacks, orientation, neighboring context
- **Massing**: floor plates, floor-to-floor heights, building envelope
- **Structural grid**: column grid, bay dimensions, core location
- **Facade systems**: curtain wall, masonry, rain screen, fenestration pattern
- **Occupancy / code classification**: Type II-B, R-2, mixed-use, etc.

This is a meaningfully larger scene representation but structurally similar to the existing one — hierarchical, typed, mutable.

### Tool surface: different vocabulary, same architecture

The Resolver's tool vocabulary changes completely:

| Interior design | Architecture |
|---|---|
| `setMaterial(wallId, "terracotta")` | `setFloorToFloor(level, 4.0)` |
| `placeObject(zone, "sofa")` | `applyFacadeSystem(elevation, "curtain-wall")` |
| `setLightingPreset("warm")` | `setStructuralBay(grid, [8.0, 8.0])` |
| `changeMaterialPalette("earthy")` | `setOccupancy("Type-II-B")` |

Same resolver pattern — small LLM with a precise tool surface, Style Profile as context — but different tools. The model doesn't change; the tool surface does.

### Style Profile in architecture

The Style Profile concept translates directly. An architectural identity includes:

- **Structural expression**: exposed concrete vs. concealed structure, tectonic honesty
- **Materiality palette**: board-formed concrete, weathering steel, reclaimed timber, glass-to-solid ratio
- **Massing language**: monolithic vs. articulated, cantilever vs. grounded
- **Fenestration rhythm**: punched openings vs. strip windows vs. full curtain wall
- **Site relationship**: elevated from grade, carved into site, dialogue with context

Ando vs. Hadid vs. Piano is as legible and learnable as minimalist vs. maximalist in interiors. A firm's architectural identity is as persistent and valuable as a studio's interior design voice. No existing tool encodes this.

### Render target

Interior design renders: room perspective, first-person interior view.

Architecture renders: exterior perspective, courtyard view, section perspective, site plan render, interior-of-atrium. The same photoreal generation pipeline applies — just different viewpoints and different conditioning on the scene state.

---

## 5. Should Wright Integrate the Civil/Structural Side?

**No, as automation. Yes, as a feedback layer.**

The PE liability wall makes full automation a dead end — both technically and legally. Every AI tool that has tried to cross this line either added mandatory human-in-the-loop gates or was dropped by professional firms.

The right model:

1. Wright generates massing, floor plates, and preliminary design.
2. Wright surfaces early-stage code flags as warnings, not hard constraints — setbacks, occupancy limits, egress distances, FAR calculations. These are informational, not certifications.
3. Wright exports cleanly to Rhino, SketchUp, or Revit for downstream structural review.
4. Wright does not attempt to produce stamped structural drawings or claim structural compliance.

This is identical to how Forma, TestFit, and Hypar position themselves. They provide speed and iteration in the creative phases, hand off to licensed engineers for the certification phases. The firms using these tools don't want AI to replace the engineer — they want AI to reduce the time before the engineer starts working.

Wright's value in this model: the fastest path from a design brief to a credible, aesthetically coherent massing concept — styled to the firm's identity, iterable without regenerating everything from scratch.

---

## 6. Competitive Landscape in Architecture AI

| Tool | What it does | Gap |
|---|---|---|
| Autodesk Forma | Site analysis, massing, environmental performance | No aesthetic identity, no Style Profile |
| Veras | AI rendering inside BIM tools | Visualization only, no design iteration |
| TestFit | Real estate test fits, unit configuration | No design language, pure optimization |
| Hypar | Parametric design templates | Developer-facing, requires technical setup |
| Midjourney / Stable Diffusion | Concept image generation | No scene state, no iteration, no identity |
| Speckle | Open-source BIM data interop | Infrastructure layer, not a product |

The shared gap: none encode a firm's aesthetic identity. Every session starts from zero. A junior architect at a firm and a senior partner get the same blank input. Wright's Style Profile is the differentiator that doesn't exist in the current landscape.

---

## 7. Strategic Read

### Feasibility verdict

**Architecture expansion is high-feasibility at the concept and visualization layer.** The pipeline (Resolver → Mutator → Scene → Render) maps directly. The scene IR is larger but structurally similar. The Style Profile concept is arguably *more* valuable in architecture than interior design — firms have stronger aesthetic identities and longer project timelines where identity drift is more costly.

**Civil/structural integration is a constraint to respect, not a problem to solve.** Surface early-stage warnings, enable clean export, don't touch the certification layer.

### The harder question: sequence

Interior design is **creative-primary** — no regulatory weight, pure aesthetic value, immediate individual output. Architecture is **regulatory-weighted** — compliance constraints, multi-discipline coordination, firm-level decision-making, 12-18 month project timelines.

That's a harder sell to a different buyer (architecture firms vs. individual interior designers). The product, sales motion, and pricing are all different.

The right sequence is probably: go deep on interior design first, prove the Style Profile thesis with a user base, then extend the scene IR upward to building scale with a pilot program targeting small architecture firms doing concept-stage work. The technical foundation is the same — don't rebuild, extend.

### The traction signal

The user has seen firsthand that architects are using Gemini image models because they're faster and higher quality than traditional renders. That's the entry signal. Wright's architecture module starts there — better concept renders, styled to the firm's identity, iterable without re-prompting from scratch — and earns the right to expand into massing and schematic design as trust builds.

---

_Research conducted June 2026. Sources: Autodesk Forma documentation, Chaos blog AI architecture roundup, Monograph AI tools survey, ArchilAbs Gemini 3 analysis, OpenReview FEA automation paper, SkyCiv design automation, Structure Magazine AI articles, MDPI Applied Sciences BIM/AI survey, Sumer Innovations PE stamp guide, ArXiv papers on generative BIM and floor plan generation._
