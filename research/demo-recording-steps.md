# Demo recording — exact operating steps

_Companion to `demo-script-v2.md` (that's the narration + beats; this is the button-by-button
operation). Written 2026-08-10 after verifying every beat live._

---

## What I verified this session (so you know what's solid)

I ran the whole thing live in the app, recording a take with DeepSeek V4 Flash:

- **Beat 1** — opens on Unit 402, bare shell, Drawings register **1**. ✅
- **Beat 2** — `Design my apartment. Budget is EGP 400,000.` → budget locked, **Q1 fires** with
  the two buttons *"Yes — open it up" / "No — keep them separate"*. ✅
- **Beat 3** — after "Yes", the MEP pass runs unprompted: **1 wall + 16 outlets + 7 switches +
  7 lights + 3 AC + 3 water + 3 drains**. Register climbs **2 → 5**. ✅
- **Beat 4** — **Q2 fires** with two named palettes (Warm Minimal / Quiet Concrete) + "You
  pick". After "Warm Minimal": 19 items placed, bill **~EGP 339k** under budget, register
  **→ 6**. The agent closes by naming the tabs (drawings, bill, render). ✅
- **Beat 5** — Drawings tab: all **6 sheets** present, furniture schedule shows real IKEA
  Egypt / Ariika SKUs. ✅
- **Beat 7** — Build tab: **WR-02682, ~EGP 339,369, 7 weeks, complete 23 Sep 2026**, the three
  documents "issued with this contract", the programme with the **ENGINEER SIGN-OFF** chip on
  demolition. ✅
- **Replay** — armed replay, re-sent the brief, and it served the recorded turn **with zero
  new `/api/chat/stream` calls**. The mechanism works. ✅

**Two things I could NOT verify here, both environment limits, both need your real browser:**

1. **Beat 6, the render.** The embedded pane won't composite the WebGL canvas, so the viewport
   capture reads black and the render hangs on "Rendering…". In a normal browser it composites
   fine. **You must generate the render once in your real browser and pin it** — see §4.
2. **Replay pacing.** This pane throttles timers (every animation delay stretches to ~1s), so I
   couldn't judge whether the replay *looks* good, only that it fires from the fixture. Judge
   the pacing in your real browser and set the speed slider there.

---

## 1. One-time setup

Two terminals:

```bash
cd backend && ./.venv/Scripts/python.exe -m uvicorn app:app --port 8000
```
```bash
cd frontend && npm run dev
```

Backend is healthy when `curl localhost:8000/api/catalog/assets` returns JSON (107 assets, 60
priced). Use **Chrome**, full screen (F11), 1920×1080, no other tabs, bookmarks hidden.

---

## 2. Record the take you'll film (do this once, keep the file)

The point of recording: your filmed run replays a *real* run, so it's identical every take and
never waits on the model — but nothing is scripted or faked. Freeze it **last**, only once
you're happy with the living room.

1. Open **`http://localhost:5173/?dev`** — the `?dev` shows the replay bar (bottom-right).
2. In devtools console: `localStorage.clear()` then reload. You land on Home.
3. **Open workspace** → you're in Unit 402, bare shell.
4. Pick the model you want the recorded prose to come from (rehearsed on DeepSeek V4 Flash;
   a stronger model gives nicer transcript wording and costs nothing extra since you only run
   it once). Model picker is top-left of the chat rail.
5. Replay bar → click **record**.
6. Type exactly: `Design my apartment. Budget is EGP 400,000.` → send.
7. When Q1 appears, click **Yes — open it up**.
8. Let the MEP pass finish. When Q2 appears, click **Warm Minimal**.
9. Let it furnish. When the bill settles (~EGP 339k) and the register reads **6**, the take is
   done.
10. Replay bar → click **off**, then **save**. A `wright-take-YYYY-MM-DD.json` downloads. Keep
    it — that's your take.

> If any turn reads badly (odd wording, a piece you dislike), just click **record** again and
> redo from step 6. Recording discards the previous take.

---

## 3. Art-direct the living room (the only room the camera enters)

Everything else can stay as the agent placed it. The living/dining is the only room that must
look good, because Beats 5–6 are shot there. Use the **Assets** picker (dev bar) to swap or
nudge the rug / sofa / armchair / coffee table until the walk view reads well. Re-save the take
if you change furniture through the chat (Assets-picker edits don't need re-recording; chat
edits do).

---

## 4. Generate and pin the render (real browser, once)

This is the step this environment couldn't do for you. Do it in Chrome:

1. With the furnished scene, go **Walk** mode, stand in the living/dining looking north.
2. Press **Render** (top bar). Wait ~20 s. A photoreal frame lands in the **Renders** tab.
   - It should be *the room you built* re-lit as a photograph. If it drifts into a different
     apartment, the fidelity lever is `_STRUCTURE_RULE` in `backend/render/fal.py` — but the
     current prompt was tuned for exactly this, so it should hold.
3. Like it? Replay bar → **pin** (pins every frame in the gallery).
4. In the per-pin dropdown that appears, tag the frame to **Living / Dining**. Now Render
   serves that exact frame instantly, and it survives Reset — so during the take, pressing
   Render is instant and deterministic instead of a 20 s gamble.
   - Toggle reads **`pinned 1`** (serving the pin) vs **`live`** (calling FAL). Leave it on
     **pinned** for filming.

---

## 5. Load the take and rehearse

1. Reload `http://localhost:5173/?dev`, `localStorage.clear()`, reload → bare Unit 402.
2. Replay bar → **load** → pick your `wright-take-*.json`.
3. Set mode to **replay**. Set the **speed** slider (0 = instant, 1 = true-to-life; somewhere
   around 0.5–0.7 usually films best — judge it in the real browser).
4. Re-pin your render (§4) if you cleared storage — or keep storage and just re-load the take.
5. Rehearse the full run: type the brief, click the two answers, page the drawings, walk +
   render, open Build. Each of your clicks serves the next recorded turn; the model never runs.

---

## 6. The filming run

1. **Remove `?dev` from the URL** (`http://localhost:5173`) and reload — the replay bar and
   Assets picker disappear so they're off camera. Replay mode and your pinned render **persist**
   across this reload (verified — that bug was fixed in commit 8f36436).
2. Confirm: bare Unit 402, register **1**, mouse parked off the viewport.
3. Start the screen recording. Drive the beats per `demo-script-v2.md`:
   - Type the brief → **Yes, open it up** → **Warm Minimal**
   - **Drawings** tab: page A-102 → E-201 → P-301 → A-103, let each sit
   - **Walk** → living/dining → **Render** (serves your pin instantly)
   - **Build** tab
4. **Do not** hover furniture (draws the gold selection ring). **Do not** open `?dev`.
5. Record beats separately if a single take is fragile; cut the dead air between them. That's
   respecting the viewer's time, not faking.

---

## 7. Voiceover

Record silent first, narrate after (reasons in the earlier discussion — the differentiators
are invisible on screen and live narration makes you hesitate). The six beat lines are written
in `demo-script-v2.md`. Register: rehearsed Loom to a smart colleague. No music, no titles.

**The four sentences you must not say** (each is a claim the product can't defend) are listed
in `demo-script-v2.md` §"Honesty constraints". The load-bearing ones:

- Don't say it reads *any* floor plan — the extractor imports this one apartment.
- Don't point at the sofa and name the SKU — the *bill line* is a real SKU at a real price; the
  mesh is a CC0 stand-in. "Real products at real Cairo prices" (a claim about the bill) is true.

---

## Two open calls that are yours

- **Import overlay in Beat 1?** `demo-script-v2.md` currently cuts it and opens in the flat.
  It's built and works (staged extractor). Keep it as a 6-second opener only if you're
  comfortable narrating it as "we import *this* plan," not "any plan." My lean: keep it — the
  floor-plan-in moment is what makes it read as a pipeline, not a decorator.
- **Which model for the recorded take.** Replay decouples model cost/speed from the shoot, so
  use the best one for transcript prose (Claude / GPT-5.5) and judge it on wording. Verified on
  DeepSeek V4 Flash.
```
