/**
 * The scorecard.
 *
 *   node scripts/benchmark.mjs <run-dir> [--json out.json]
 *
 * WHAT THIS IS FOR. The product we said we were building is: someone imports their space,
 * pins pictures they like, and talks to an agent until they have a finished design they can
 * buy. This scores a run against that sentence, one metric per clause, so that changing a
 * prompt or swapping a model produces a number that moves.
 *
 * DESIGN RULES, learned the hard way in this repo:
 *
 *   - EVERY METRIC NEEDS A NULL. A score with no chance baseline is unreadable. Reference
 *     fidelity is scored against a control fixture that ran the same briefs with no picture;
 *     if a reference does not beat its own control, the model is not using it, whatever the
 *     raw number says. An earlier version of this had no control and reported "the reference
 *     works" off a number that turned out to be the base rate.
 *   - NO METRIC MAY BE INFERRED FROM TEXT. An earlier grader matched colour words against
 *     product names; it read "red" out of the fabric name "gunnared" and counted one sofa for
 *     two different looks, and both bugs moved results by 2-3x. Everything here is set
 *     membership over catalogue keys, or a count of things that happened.
 *   - A SATURATED METRIC IS A DEAD METRIC. Tier-1 tool-call assertions score 100% for every
 *     model we have tried, so they belong in CI as a regression gate, not in a comparison.
 *     What earns a place here is a metric with headroom.
 *   - MEASURE THE PRODUCT, NOT THE HARNESS. The generator must run the same bounded agentic
 *     loop ChatPanel runs. When it ran one round-trip per brief instead, "the room is half
 *     empty" was measuring the harness.
 *
 * WHAT IS DELIBERATELY NOT HERE: whether the room is beautiful. Nothing in this file can see
 * that a rug is the wrong scale or that the seating has no focal point. A design can score
 * full marks and still be bad, so COMPLETENESS AND FIDELITY ARE A FLOOR, NOT A VERDICT. Taste
 * is settled by human pairwise comparison of rendered captures; this exists so that the human
 * pass is spent on designs that are already complete and on-brief.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = process.argv[2]
if (!DIR) { console.error('usage: node scripts/benchmark.mjs <run-dir>'); process.exit(1) }
const JSON_OUT = (() => { const i = process.argv.indexOf('--json'); return i > 0 ? process.argv[i + 1] : null })()

/**
 * A room is FINISHED when it can be lived in: something to sit on, something to put a cup on,
 * something underfoot, light that is not the ceiling, and somewhere to put things. Five roles,
 * each satisfiable by several catalogue categories. This is the objective stand-in for "a
 * finished design" in the product sentence — deliberately generous, so failing it means the
 * room is genuinely unfinished rather than merely sparse.
 */
const ROLES = {
  seating: ['sofa', 'armchair', 'chair', 'stool'],
  surface: ['table', 'nightstand', 'dining_table', 'desk'],
  floor: ['rug'],
  light: ['floor_lamps', 'lamp'],
  storage: ['console', 'shelf', 'wardrobe'],
}

/** Parse the answer keys straight out of the spec so scoring cannot drift from it. */
function loadReferences() {
  const src = readFileSync('src/eval/references.ts', 'utf8')
  const refs = []
  for (const block of src.split(/\n  \{\n    id: '/).slice(1)) {
    const id = block.slice(0, block.indexOf("'"))
    const slots = [...block.matchAll(/category: '([a-z_]+)', expect: '([^']+)'(?:, accept: \[([^\]]*)\])?/g)]
      .map((m) => ({
        category: m[1],
        expect: m[2],
        accept: (m[3] || '').split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean),
      }))
    refs.push({ id, slots })
  }
  return refs
}

const pct = (n) => `${(100 * n).toFixed(0)}%`.padStart(4)
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 }

function scoreRecord(rec, refs) {
  const pieces = rec.pieces ?? []
  const keys = new Set(pieces.map((p) => p.key))
  const categories = new Set(pieces.map((p) => p.key.split('.')[0]))

  // D1 COMPLETENESS — is it a finished room?
  const rolesFilled = Object.values(ROLES).filter((cats) => cats.some((c) => categories.has(c))).length
  const completeness = rolesFilled / Object.keys(ROLES).length

  // D2 FIDELITY — did the pinned picture reach the design? Scored for the reference this run
  // used; the control run is scored against every reference to give each one its null.
  const fidelity = {}
  const targets = rec.ref ? refs.filter((r) => r.id === rec.fixture) : refs
  for (const ref of targets) {
    const hit = ref.slots.filter((s) => keys.has(s.expect) || s.accept.some((k) => keys.has(k)))
    fidelity[ref.id] = hit.length / ref.slots.length
  }

  // D5 THRASH — a partner that fights itself. Two pieces of one anchor kind is the classic
  // failure (the model adds a second sofa); rounds beyond one per brief means it needed the
  // tool results to recover.
  const perCategory = {}
  for (const p of pieces) { const c = p.key.split('.')[0]; perCategory[c] = (perCategory[c] || 0) + 1 }
  const duplicateAnchors = ['sofa', 'rug'].filter((c) => (perCategory[c] || 0) > 1).length
  const briefs = (rec.briefs ?? []).length || 1
  const extraRounds = Math.max(0, (rec.rounds ?? briefs) - briefs)

  return {
    fixture: rec.fixture,
    model: rec.model,
    isControl: !rec.ref,
    pieces: pieces.length,
    completeness,
    rolesMissing: Object.entries(ROLES).filter(([, cats]) => !cats.some((c) => categories.has(c))).map(([r]) => r),
    fidelity,
    violations: (rec.violations ?? []).length,
    converged: rec.converged !== false,
    selfCorrected: !!rec.selfCorrected,
    duplicateAnchors,
    extraRounds,
    error: rec.error ?? null,
    ms: rec.ms ?? null,
  }
}

const refs = loadReferences()
const rows = readdirSync(DIR).filter((f) => f.endsWith('.json'))
  .map((f) => scoreRecord(JSON.parse(readFileSync(join(DIR, f), 'utf8')), refs))

// A run that errored produced no design. Counting it as a zero lets a provider rate-limit
// masquerade as a model that placed nothing — one such run moved a median far enough to
// reverse a ranking here before this existed.
const valid = rows.filter((r) => !r.error)
const invalid = rows.filter((r) => r.error)
if (invalid.length) {
  console.log(`
${invalid.length} INVALID run(s) excluded from every score:`)
  for (const r of invalid) console.log(`  ${r.model}  ${r.fixture}  ${String(r.error).slice(0, 90)}`)
}

const models = [...new Set(rows.map((r) => r.model))]
const report = []

for (const model of models) {
  const mine = valid.filter((r) => r.model === model)
  const control = mine.find((r) => r.isControl)
  const designs = mine.filter((r) => !r.isControl)

  console.log(`\n${'='.repeat(78)}\n${model}\n${'='.repeat(78)}`)
  console.log('reference          fidelity  null   lift   complete  pieces  missing roles')
  const lifts = []
  for (const d of designs) {
    const f = d.fidelity[d.fixture] ?? 0
    const nul = control?.fidelity?.[d.fixture] ?? 0
    // Lift is only defined against a non-zero null; when the null is zero, any hit is signal
    // and the raw number is the honest thing to print.
    const lift = nul > 0 ? `${(f / nul).toFixed(1)}x` : f > 0 ? ' —  ' : ' —  '
    lifts.push(nul > 0 ? f / nul : f > 0 ? 2 : 1)
    console.log(
      `${d.fixture.padEnd(18)} ${pct(f)}    ${pct(nul)}  ${String(lift).padStart(5)}   ${pct(d.completeness)}     ${String(d.pieces).padStart(2)}    ${d.rolesMissing.join(',') || '—'}`,
    )
  }

  const beat = designs.filter((d) => (d.fidelity[d.fixture] ?? 0) > (control?.fidelity?.[d.fixture] ?? 0)).length
  const m = {
    model,
    references_beating_control: `${beat}/${designs.length}`,
    median_fidelity: median(designs.map((d) => d.fidelity[d.fixture] ?? 0)),
    median_completeness: median(mine.map((d) => d.completeness)),
    median_pieces: median(mine.map((d) => d.pieces)),
    invalid_runs: invalid.filter((d) => d.model === model).length,
    invariant_violations: mine.reduce((n, d) => n + d.violations, 0),
    duplicate_anchors: mine.reduce((n, d) => n + d.duplicateAnchors, 0),
    extra_rounds: mine.reduce((n, d) => n + d.extraRounds, 0),
    self_corrected: mine.filter((d) => d.selfCorrected).length,
    errors: invalid.filter((d) => d.model === model).length,
    median_ms_per_fixture: Math.round(median(mine.map((d) => d.ms ?? 0))),
  }
  report.push(m)
  console.log(
    `\n  references beating their control  ${m.references_beating_control}` +
    `\n  median fidelity                   ${pct(m.median_fidelity)}` +
    `\n  median completeness               ${pct(m.median_completeness)}   (median ${m.median_pieces} pieces)` +
    `\n  hard invariant violations         ${m.invariant_violations}` +
    `\n  duplicate anchor pieces           ${m.duplicate_anchors}` +
    `\n  rounds beyond one per brief       ${m.extra_rounds}  (self-corrected in ${m.self_corrected})` +
    `\n  errors                            ${m.errors}` +
    `\n  median ms per fixture             ${m.median_ms_per_fixture.toLocaleString()}`,
  )
}

if (models.length > 1) {
  console.log(`\n${'='.repeat(78)}\nLEADERBOARD\n${'='.repeat(78)}`)
  console.log('model                          refs>null  fidelity  complete  viol  dup  errors    ms')
  for (const m of [...report].sort((a, b) => b.median_fidelity - a.median_fidelity || b.median_completeness - a.median_completeness)) {
    console.log(
      `${m.model.padEnd(30)} ${m.references_beating_control.padStart(9)}  ${pct(m.median_fidelity)}     ${pct(m.median_completeness)}   ${String(m.invariant_violations).padStart(4)} ${String(m.duplicate_anchors).padStart(4)} ${String(m.errors).padStart(7)} ${String(m.median_ms_per_fixture).padStart(6)}`,
    )
  }
}

if (JSON_OUT) { writeFileSync(JSON_OUT, JSON.stringify({ rows, report }, null, 1)); console.log(`\nwrote ${JSON_OUT}`) }
