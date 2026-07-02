# Style Profile — What It Should Do, and What's Actually Hard

_Spec + feasibility, June 2026. Companion to `scene-ir-and-waypoints.md`._

**Question being settled:** Is the Style Profile "research-grade / unrealistic," or is it
an engineering task? **Answer: the contested part is engineering, not research — provided
you build the Profile as an IR (structure over magic), not as a learned taste model.** This
is the same bet that made the scene layer work.

---

## 1. Current state of the code (ground truth, June 2026)

| Piece | File | State |
|-------|------|-------|
| Structured profile schema | `frontend/src/studio/style-profile.ts` | **Built.** `material_palette`, `object_preferences`, `lighting_default`, `mood_keywords`, `render_style_prompt`, `voice`. |
| Profile conditions Resolver + Render | (consumed downstream) | **Built and working.** The *application* side exists. |
| References → profile (extraction) | `frontend/src/studio/extract.ts` | **Stub.** Infers kind from filename (`sofa_`, `oak_`, `mood_`). Its own comment: *"In the real product this is a vision model that reads each uploaded reference."* |
| Attribute → reference provenance (grounding) | — | **Missing.** `reference_images` is `string[]`; no attribute→source link. |
| Grounded disambiguation questions | — | **Not built.** |

**Read:** the schema and the application are done and are *not* research-grade. The only
unbuilt parts are **extraction**, **grounding**, and **disambiguation** — and none of the
three is research-grade. (See §4.)

---

## 2. The two framings — this is the whole disagreement

| Framing | Research-grade? | Needed? |
|---------|-----------------|---------|
| Learn the designer's taste as a latent vector / fine-tune that "understands taste" end-to-end | **Yes — fuzzy, unreliable, a research program** | **No** |
| VLM reads references → fills the *existing structured schema*; user edits it; attributes stay human-readable | **No — shipping tech (Gemini 2.5 / Claude vision structured output)** | **Yes — this is the entire job** |

If the Profile is being attempted as the first framing, the "can't do it" claim is correct
*and the wrong thing is being built.* The decisive evidence: the schema already exists and
already conditions resolver + render. The job is to replace a filename `switch` with a VLM
call that emits JSON into a schema **we already designed and already consume** — plus a
screen where the user corrects it. The Profile is an **IR**, not a model.

---

## 3. What the Style Profile should do — four capabilities

1. **Extract.** VLM reads each reference image → emits structured fields into the schema
   (palette w/ hex, materials & finishes, lighting/mood, furniture archetypes, do's/don'ts).
   Replaces `extract.ts`'s filename stub.
2. **Ground.** Every attribute carries provenance: the reference image (and ideally a crop
   region) it was derived from. *This is the one schema extension required* — it powers
   disambiguation and the "you referenced this image" UX.
3. **Disambiguate.** When intent is ambiguous or conflicts with the profile, the agent
   surfaces the actual reference and asks a targeted, visual question. (See §5.)
4. **Condition.** Profile + relevant references injected into Resolver (as context) and
   Render (as conditioning). **Already built** — keep.

### Schema extension for grounding (the only structural change)
```ts
// add provenance so attributes can point back at a reference + region
interface SourcedAttribute<T> { value: T; refId?: string; crop?: [x,y,w,h] }
// e.g. material_palette["wall"]: SourcedAttribute<string[]>
//      → { value: ["red brick"], refId: "ref_3", crop: [0.1,0.2,0.4,0.5] }
```
Everything else in `StyleProfile` stays as-is.

---

## 4. Why none of the unbuilt parts are research-grade

- **Extraction** = VLM structured output. Gemini 2.5 / Claude vision reliably emit JSON
  against a fixed schema from an image today. Reliability objection is killed by the
  **user-edit step** (you don't need extraction perfect; the user corrects it).
- **Grounding** = ask the same VLM "which reference and region does each attribute come
  from," store the ids. Region crops can be coarse (bounding box) and still feel magical.
- **Disambiguation** = an LLM reasoning step over the *structured, grounded* profile +
  a `ask_user(question, options[])` tool whose options carry a `refId`. No new model.

The only research-grade capability is **L4: cross-session taste learning / fine-tuning a
taste model** — and it is explicitly deferred (not needed for the demo or the raise).

---

## 5. The disambiguation mechanism (your differentiator), concretely

Target UX (the user's vision): _"You're placing this couch, but you said make the wall
brick — your reference [shows image] has **red** brick. Red, or black?"_ — Claude-style
question cards with the actual reference inline.

How it works, end to end, with only shipping parts:

1. Intent arrives: `set_wall_material(wall:back, "brick")`.
2. Resolver consults the grounded profile: `wall → {value:["red brick"], refId:"ref_3"}`.
3. Resolver detects **underspecification** (generic "brick" vs. profile-specific "red
   brick") → instead of guessing, emits:
   ```json
   { "tool":"ask_user",
     "question":"Your references show red brick on feature walls — use red, or black?",
     "options":[ {"label":"Red brick","refId":"ref_3"},
                 {"label":"Black brick"} ] }
   ```
4. Frontend renders option cards; the `refId` card shows the reference crop.
5. User picks → resolver proceeds with the confirmed value, and (optionally) writes it back
   to the profile so it stops asking.

The "intelligence" is the prompt + the grounded profile, not a novel model. This is the
same "agent asks clarifying questions" pattern already in `CONTEXT.md` Phase 2 — now
*grounded* in real reference images.

---

## 6. The reliability ladder (graceful degradation)

| Level | What | Status | Research-grade? |
|-------|------|--------|-----------------|
| L0 | Hand-authored profiles | **Shipped** | No |
| L1 | VLM fills schema, **user edits** | Build | No |
| L2 | Profile + refs condition resolver & render | Mostly shipped | No |
| L3 | Grounded disambiguation questions | Build | No |
| L4 | Cross-session taste learning / fine-tune | **Defer** | **Yes — not needed** |

**Demo needs L1–L3.** For the demo, also **curate** a perfect profile for the hero
apartment's reference set (same philosophy as sourcing) so extraction reliability is a
non-issue on camera — while still building L1 generically so it's real.

---

## 7. Questions to resolve the co-founder disagreement

Ask, specifically:
1. Are you building "learn taste end-to-end" (L4) or "VLM fills the existing schema + user
   edits" (L1)? *If L4 — stop; it's not needed.*
2. Did you try VLM structured output into `StyleProfile` with a fixed JSON schema? What was
   the failure mode — extraction quality, or the framing?
3. Is the blocker the *extraction accuracy* (solved by the user-edit step) or something
   else? Name it.

If the honest answer is "I tried to make a model understand taste and it didn't work," the
diagnosis is a wrong-problem, not an impossible one. The buildable version is L1–L3 above.

---

## 8. Bottom line

- The Style Profile is **not research-grade** in the form Wright needs. The schema and the
  application already exist in the repo; the unbuilt parts (extract, ground, disambiguate)
  are shipping-tech engineering.
- Build it as an **IR** (structured, human-readable, user-editable), never as a learned
  taste model. Structure over magic — the same move that made the scene layer tractable.
- **Defer only L4.** Curate for the demo; build L1–L3 generically.
