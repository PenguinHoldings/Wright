# Viewport quality baseline — 2026-07-11

Baseline audit for the professional-grade viewport pass. Screenshots taken by Omar
(orbit ×2, three-quarter, walk ×2, Living chip, golden-hour orbit) after fixing the
dead-backend/empty-catalog issue (furniture now renders).

## Reads well already
- Brick set at 1–2 m; plank floor + baseboards at eye height; leather sofa GLB;
  golden-hour warmth on exterior surfaces.

## Punch list (ranked)
1. **Windows are opaque grey slabs** — no environment through glass, no sunlight enters;
   golden hour shows zero light patches indoors. Fix: transmissive/clear glass,
   `castShadow=false` on panes, visible bright env through openings, verify sun shafts
   at 18:00.
2. **Ghost-glass camera-facing walls** — dollhouse hiding renders near walls as
   translucent sheets; visible even in walk mode with a blown highlight blob. Fix:
   fully hide (not ghost) in orbit; never apply in first person.
3. **Interior darkness at orbit** — floors near-black from above, fine at eye height.
   Suspects: N8AO intensity 2.2, ContactShadows opacity, env intensity per preset.
   Tune one at a time.
4. **Mud accent wall** — dark brown wall reads flat dirt at all distances (procedural
   fallback or over-tint?). Diagnose material spec → fix set/tint path.
5. **Blank grey art** — art frame renders flat grey; give art assets real images.
6. **Bare staging** — no rug/curtains/decor (W1.7 content gap; rug first). Staging is
   what separates archviz from a furniture catalog — priority raised per Omar.
7. **The black abyss** (Omar) — the unit floats in a void; reads gimmicky/game-like.
   Near-term: ground plane + horizon (visible HDRI background or a soft studio
   gradient), shadow-catcher ground. Later (roadmap, not now): **units in their actual
   environment** — a North Coast compound unit sits in its compound, derived from the
   masterplan (site ground, neighbors, orientation). Ties to the developer-channel demo;
   park in fitout-plan roadmap.
8. **Textures overall** (Omar) — beyond the mud wall: tiling repeats at orbit, tint
   flatness, fabric procedural. Fold into the texture pass (item 4 expands).

## Progress — 2026-07-11 session
- ✅ Step 1: window/door casings + mullions (`OpeningFrame`), livelier glazing. Windows read architectural at all distances.
- ✅ Step 2: blurred HDRI background + shadow-catching `GroundPlane`. Abyss gone; building casts a real shadow on the ground.
- ✅ Step 3: `WindowLight` rectAreaLight per window (intensity rides preset env), N8AO 2.2→1.3, exposure 1.05→1.15, shadow map 4096. Interiors show bright-near-window gradients; midday not blown.
- ✅ Step 4: NON-BUG — "ghost walls" were literal `clear glass` wall materials in the saved scene (old session experiment); "mud wall" was `railings paint`. Fixed via chat edits. No wall-fade mechanism exists or is needed.
- 🔎 Confirmed for step 5: fresh "warm terracotta plaster" still renders as flat mud → the material→texture-set routing (or tint path) for terracotta is the defect.
- 🆕 New artifact (exposed by the ground plane): window-shaped sun patches on the ground OUTSIDE, on the shadow side — steep noon sun passes through the non-shadow-casting ceilings and exits window voids. Candidate fix: shadow-only ceiling material (castShadow, colorWrite off) now that WindowLights carry interior fill — needs careful verify (cave-regression risk).
- ✅ Step 5a: **normalized tinting** (`tintColor` in textures.ts) — paintable sets measure mean albedo at decode; shader colour = target/mean (clamped 2.5×). Verified: "warm terracotta plaster" renders as true terracotta with plaster grain; whites are white. Committed `e5dcb9c`.
- Step 5 remainder: per-surface UV jitter (anti-tiling), normal-scale audit at 1.5 m, check the "polished concrete" wall set (still reads dark/muddy on walls — it's a floor photo).
- Step 6 pending: vignette + per-preset grade.

## Protocol
One fix → hard reload → re-screenshot same views → compare here. Screenshots in
`research/qa/` per item.
