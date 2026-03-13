# Wright — Project Context

## What is Wright
Wright is a domain-agnostic AI-powered creative workspace. The core
thesis: references are the primary creative language, text is the
skeleton and the scalpel. The designer directs. The model produces.

Wright starts with interior design — designers upload references to
define their aesthetic, generate interior scenes, and explore output
in a navigable 3D viewer. Future domains include architecture, fashion
design, hardware and physical making, graphic design, and any creative
field where something is being built. Each domain gets a workspace
native to how that field thinks — 3D room for interior design, CAD-like
interface for hardware, and so on.

---

## Stack
- **Frontend**: React + Tailwind CSS + `@react-three/fiber`
- **Backend**: FastAPI (Python)
- **Generation**: FAL.ai — FLUX model
- **Image-to-3D**: FAL.ai — TripoSR
- **Style extraction**: DINOv2 (primary), Gemini Embedding 2 (experiment)
- **State**: Browser localStorage only — no database
- **Hosting**: Vercel (frontend) + Railway (backend)

---

## MVP Features

### In
- Reference image upload onto a spatial board
- Drag and arrange references freely on the board
- Minimal inspiration library — 30–50 hand-curated images, browsable by mood or material
- Style Profile extraction from board
- Style Profile saving and loading
- Text prompt input
- Reference-guided image generation
- Chat refinement on the canvas
- Image-to-3D reconstruction via TripoSR
- 3D viewer — orbit, pan, zoom
- Dual output — flat render (downloadable) + 3D viewer

### Out — Future Iterations
- Pinterest / Behance import
- Sliders
- User authentication
- Room scanning
- Object placement in 3D
- Export to Revit / SketchUp
- Architecture domain workspace
- Fashion design domain workspace
- Hardware / physical making domain workspace (CAD-like interface)
- Graphic design domain workspace

---

## Build Order

| Week | Focus | Checkpoint |
|------|-------|------------|
| 1 | AI Core — FAL.ai integration, reference upload, two-panel layout, chat refinement | Generate an image visibly influenced by references |
| 2 | Studio — spatial board, inspiration library, Style Profile extraction + saving | Style Profile shifts generation output meaningfully |
| 3 | 3D Workspace — TripoSR image-to-3D, Three.js viewer, dual output | Orbit around a generated room |
| 4 | Polish — UI pass, loading states, error handling, demo flow | Show to 3 designers |

---

## Key Technical Decisions
- Chat refinement is re-generation with an appended instruction prompt — not inpainting
- Style extraction: embed references with DINOv2, weight by spatial position on board, aggregate into a Style Profile vector. Test Gemini Embedding 2 in parallel (accepts multiple images + text in one request)
- 3D fidelity does not need to be perfect at MVP — the experience of orbiting a generated space is the point
- No database at MVP — localStorage is sufficient for Style Profile saving
- FAL.ai is the generation API. Trial and error on model quality is part of the work

---

## Design Language

Wright is premium and minimal — think Apple and Anthropic.

- **Feeling**: refined, intentional, nothing unnecessary. Every element earns its place.
- **Color**: near-black backgrounds (`#0D0D0D`), white text, warm gold accent (`#B5966D`). No loud colors.
- **Typography**: clean, well-spaced. Use Inter or a similarly refined sans-serif.
- **Space**: generous whitespace. Density is the enemy. Let things breathe.
- **Interactions**: subtle and smooth. Transitions exist but never perform.
- **Reference**: study Anthropic's Claude interface and Apple's product pages before building any UI.

---

## Current Status
- [ ] Week 1 — AI Core
- [ ] Week 2 — Studio
- [ ] Week 3 — 3D Workspace
- [ ] Week 4 — Polish

**Currently building**: Week 1 — start with FAL.ai integration.

---

## Session Log
_Update this at the end of every session._

| Date | What was built | What's next |
|------|---------------|-------------|
| | | |