/**
 * The designer agent loop. The backend is one stateless round; the loop, and every tool, runs
 * here against the engine on a working copy of the design. The result becomes a preview the
 * person keeps or undoes — the agent never edits the saved design directly.
 */
import {
  GRADES, GRADE_LABEL, LOOKS, SLIDERS, VETOES, adjust, describeDesign, fitBudget, listOptions, look as getLook, maybeEntry, setGrade, setLayout, setLook,
  billAnswer, resolveDesign, setTaste, styleSummary, swap, totalOf,
  type Design, type Grade, type Slider, type Slot, type Surface,
} from '@wright/engine'

export const MAX_ROUNDS = 4

export interface ToolCall { id: string; name: string; arguments: Record<string, unknown> }
export interface RoundInput { messages: ChatMessage[]; design_summary: string; total_egp: number; focus?: string }
export interface RoundOutput { tool_calls: ToolCall[]; message: string | null; model?: string }
export type Respond = (input: RoundInput) => Promise<RoundOutput>

export type ChatMessage =
  | { role: 'user'; content: string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[] }
  | { role: 'assistant'; content: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }
  | { role: 'tool'; tool_call_id: string; name: string; content: string }

export interface Action { name: string; args: Record<string, unknown>; ok: boolean; result: string }

export interface AgentResult {
  design: Design
  changed: boolean
  reply: string
  question?: { text: string; choices: string[] }
  recommendations?: { look_id: string; name: string; reason: string }[]
  actions: Action[]
  messages: ChatMessage[]
  rounds: number
}

/** Replies render as plain text: drop markdown emphasis/headings a model may still emit. */
const plain = (t: string) => t.replace(/\*\*|__|^#+\s*/gm, '').replace(/`([^`]+)`/g, '$1').trim()

const egp = (n: number) => `EGP ${Math.round(n).toLocaleString('en-US')}`
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** Execute one tool call against the working design. Pure: returns the next design + a result line. */
export function executeTool(d: Design, call: ToolCall): { design: Design; ok: boolean; result: string; extra?: Partial<AgentResult> } {
  const a = call.arguments ?? {}
  try {
    switch (call.name) {
      case 'list_options': {
        const room = str(a.room_id)
        const target = str(a.target) as Slot | Surface
        const opts = listOptions(d, room, target)
        const current = opts.find((o) => o.current)
        const lines = opts.map((o) => `- ${o.id} | ${o.name} | ${egp(o.price_egp)} per ${o.unit} | ${o.retailer ?? (o.estimate ? 'estimate' : '')}`)
        return { design: d, ok: true, result: `OPTIONS room=${room} target=${target} current=${current?.id ?? 'none'}\n${lines.join('\n')}` }
      }
      case 'swap': {
        const before = totalOf(d)
        const next = swap(d, str(a.room_id), str(a.target) as Slot | Surface, str(a.option_id), a.scope === 'home' ? 'home' : 'room')
        const delta = totalOf(next) - before
        return { design: next, ok: true, result: `OK swapped ${str(a.target)} in ${str(a.room_id)} to ${str(a.option_id)}. Total ${delta >= 0 ? '+' : '−'}${egp(Math.abs(delta))}.` }
      }
      case 'set_look': {
        const id = str(a.look_id)
        if (!LOOKS.some((l) => l.id === id)) throw new Error(`Unknown look ${id}. Looks: ${LOOKS.map((l) => l.id).join(', ')}`)
        const next = setLook(d, id)
        return { design: next, ok: true, result: `OK look is now ${getLook(id).name}. Total ${egp(totalOf(next))}.` }
      }
      case 'set_grade': {
        const g = str(a.grade) as Grade
        if (!GRADES.includes(g)) throw new Error(`Unknown grade ${g}. Grades: ${GRADES.join(', ')}`)
        const room = str(a.room_id) || undefined
        const before = totalOf(d)
        const next = setGrade(d, g, room)
        const delta = totalOf(next) - before
        return { design: next, ok: true, result: `OK ${room ?? 'whole home'} set to ${GRADE_LABEL[g]}. Total ${delta >= 0 ? '+' : '−'}${egp(Math.abs(delta))}.` }
      }
      case 'set_layout': {
        const next = setLayout(d, str(a.room_id), str(a.layout_id))
        return { design: next, ok: true, result: `OK ${str(a.room_id)} now uses layout ${str(a.layout_id)}.` }
      }
      case 'fit_budget': {
        const budget = Number(a.budget_egp)
        if (!Number.isFinite(budget) || budget <= 0) throw new Error('budget_egp must be a positive number of pounds')
        const priorities = Array.isArray(a.priorities) ? a.priorities.map(String) : []
        const before = totalOf(d)
        const r = fitBudget(d, budget, priorities)
        const mix = Object.entries(r.grades).map(([room, g]) => `${room}=${GRADE_LABEL[g]}`).join(', ')
        const change = `Total changed from ${egp(before)} to ${egp(r.total)} (budget ${egp(budget)}).`
        return { design: r.fits ? r.design : d, ok: r.fits, result: r.fits ? `OK ${change} ${r.message} Grades: ${mix}.` : `ERROR: ${r.message}` }
      }
      case 'recommend_look': {
        const ranked = (Array.isArray(a.ranked) ? a.ranked : []) as { look_id?: unknown; reason?: unknown }[]
        const recs = ranked.filter((r) => LOOKS.some((l) => l.id === r.look_id)).map((r) => ({ look_id: String(r.look_id), name: getLook(String(r.look_id)).name, reason: str(r.reason) }))
        if (!recs.length) throw new Error(`No valid look ids. Looks: ${LOOKS.map((l) => l.id).join(', ')}`)
        return { design: d, ok: true, result: `OK shown ${recs.map((r) => r.look_id).join(', ')}.`, extra: { recommendations: recs } }
      }
      // ─── Taste designs (T6): the agent edits the profile, and the whole home follows ───
      case 'adjust_taste': {
        if (!d.taste) throw new Error('This design follows a ready-made look, not a taste profile. Use list_options and swap, or set_look.')
        const slider = str(a.slider) as Slider
        if (!(slider in SLIDERS)) throw new Error(`Unknown slider ${slider}. Sliders: ${Object.keys(SLIDERS).join(', ')}`)
        const amount = Math.max(-1, Math.min(1, Number(a.amount ?? 0.5)))
        if (!Number.isFinite(amount) || amount === 0) throw new Error('amount must be a number between -1 and 1 (negative = darker / calmer / cooler)')
        const before = totalOf(d)
        const next = setTaste(d, adjust(d.taste, slider, amount))
        const delta = totalOf(next) - before
        const dir = SLIDERS[slider].label[amount > 0 ? 1 : 0].toLowerCase()
        return { design: next, ok: true, result: `OK taste moved ${dir}; every finish and piece re-picked. Style: ${styleSummary(next).name}. Total ${delta >= 0 ? '+' : '−'}${egp(Math.abs(delta))}.` }
      }
      case 'never': {
        if (!d.taste) throw new Error('This design follows a ready-made look, not a taste profile. Use list_options and swap instead.')
        const chip = str(a.chip)
        if (!VETOES[chip]) throw new Error(`Unknown chip ${chip}. Chips: ${Object.keys(VETOES).join(', ')}`)
        if (d.taste.vetoes.includes(chip)) return { design: d, ok: true, result: `OK ${VETOES[chip]!.label} was already excluded.` }
        const next = setTaste(d, { ...d.taste, vetoes: [...d.taste.vetoes, chip] })
        return { design: next, ok: true, result: `OK ${VETOES[chip]!.label} is now excluded everywhere; affected pieces were re-picked.` }
      }
      case 'pin': {
        if (!d.taste) throw new Error('This design follows a ready-made look, not a taste profile. Use swap instead.')
        const id = str(a.option_id)
        const e = maybeEntry(id)
        if (!e) throw new Error(`Unknown option ${id}. Get ids from list_options.`)
        const next = setTaste(d, { ...d.taste, heroes: [...new Set([...d.taste.heroes, id])] })
        return { design: next, ok: true, result: `OK ${e.name} is pinned — it goes in wherever it fits the room and grade.` }
      }
      // ─── The bill (§2.5): costs, quantities and services come from the compiled package ───
      case 'read_bill': {
        const r = resolveDesign(d)
        return { design: d, ok: true, result: `BILL\n${billAnswer(r, { roomId: str(a.room_id) || undefined, trade: str(a.trade) || undefined })}` }
      }
      case 'ask_user': {
        const choices = (Array.isArray(a.choices) ? a.choices : []).map(String).slice(0, 4)
        return { design: d, ok: true, result: 'OK asked.', extra: { question: { text: str(a.question), choices } } }
      }
      default:
        throw new Error(`Unknown tool ${call.name}`)
    }
  } catch (err) {
    return { design: d, ok: false, result: `ERROR: ${(err as Error).message}` }
  }
}

export async function runAgent(opts: {
  text: string
  images?: string[]
  design: Design
  history?: ChatMessage[]
  respond: Respond
  focus?: string
}): Promise<AgentResult> {
  const userContent: ChatMessage = opts.images?.length
    ? { role: 'user', content: [{ type: 'text', text: opts.text }, ...opts.images.map((url) => ({ type: 'image_url' as const, image_url: { url } }))] }
    : { role: 'user', content: opts.text }
  const messages: ChatMessage[] = [...(opts.history ?? []), userContent]
  let working = opts.design
  const actions: Action[] = []
  let extra: Partial<AgentResult> = {}
  let reply = ''
  let rounds = 0

  while (rounds < MAX_ROUNDS) {
    rounds++
    const out = await opts.respond({ messages, design_summary: describeDesign(working), total_egp: Math.round(totalOf(working)), focus: opts.focus })
    if (!out.tool_calls.length) {
      reply = out.message ?? ''
      if (reply) messages.push({ role: 'assistant', content: reply })
      break
    }
    messages.push({
      role: 'assistant',
      content: out.message,
      tool_calls: out.tool_calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.arguments) } })),
    })
    let stop = false
    for (const call of out.tool_calls) {
      const r = executeTool(working, call)
      working = r.design
      actions.push({ name: call.name, args: call.arguments, ok: r.ok, result: r.result })
      messages.push({ role: 'tool', tool_call_id: call.id, name: call.name, content: r.result })
      if (r.extra) extra = { ...extra, ...r.extra }
      if (call.name === 'ask_user' && r.ok) stop = true
    }
    if (stop) { reply = extra.question?.text ?? ''; break }
    if (rounds === MAX_ROUNDS) reply = out.message ?? ''
  }

  const changed = JSON.stringify(working) !== JSON.stringify(opts.design)
  return {
    design: working,
    changed,
    reply: plain(reply) || fallbackReply(changed, actions, rounds),
    actions,
    messages,
    rounds,
    ...extra,
  }
}

/** Said only when the model gave no closing message — never claims a change that didn't happen. */
function fallbackReply(changed: boolean, actions: Action[], rounds: number): string {
  if (changed) {
    return 'Here’s the change — keep it or undo.'
  }
  if (actions.some((x) => !x.ok)) return 'I couldn’t make that change.'
  if (rounds >= MAX_ROUNDS) return 'I didn’t get to a change on that one — try asking for one room or one piece at a time.'
  return 'Nothing needed changing.'
}

/** The real responder: one round on the backend. */
export const httpRespond: Respond = async (input) => {
  const { apiFetch } = await import('./auth')
  const res = await apiFetch('/api/designer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { detail?: string }
    throw new Error(body.detail ?? `The designer is unavailable (${res.status}).`)
  }
  return res.json() as Promise<RoundOutput>
}
