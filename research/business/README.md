# Wright — Business Due Diligence

> Historical (June 2026). The market research still holds; the technical references
> (scene-IR thesis docs) were removed with the v2 rework — see git history if needed.

Groundwork for the "is Wright viable, and is it the right product?" question
(June 2026). Read in this order:

1. **`due-diligence-memo.md`** — the decision document. Bull/bear/moat/kill-criteria
   and the recommendation. **Start here.** The one decision that resolves the
   founder disagreement: *which company is Wright?* (Answer: Wright-B, proptech/off-plan.)
2. **`competitive-landscape.md`** — who's in the space, pricing, where the white space is.
   Key finding: the commodity restyle segment is lost (REimagineHome, 1.5M users);
   Adobe Firefly threatens the *render* only.
3. **`moat-stress-test.md`** — is the scene-IR thesis a *business* moat (not just
   technically sound)? Verdict: real but narrow — a property of the *buyer*, activates
   only for an *iterating* buyer, and is render-independent.
4. **`customer-discovery-nawy.md`** — the smallest experiment set that returns a yes/no
   on the off-plan/Nawy buyer. ~2–3 weeks, near-zero new code.

**Central thesis (the spine of all four):** Wright's editable scene-IR moat is worthless
against a one-shot stager and valuable against a buyer who *iterates*. The iterating buyer
in this region is the **off-plan customizer / developer finish-config** use case — buyers
purchasing units that don't exist yet, customizing finishes under real money. Commit there.

**Two gates before full commitment** (run in parallel):
- *Technical:* un-stub the symbol layer + run the iteration eval (`scene-ir-and-waypoints.md` §6).
- *Commercial:* run `customer-discovery-nawy.md`.

Pre-committed kill criteria are in `due-diligence-memo.md` §5.
