'use client'

import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Armchair, Check, Paintbrush, Send, ShieldAlert, Square, X } from 'lucide-react'
import { buildWaypoints } from '@/lib/spatial'
import { useScene, type AnyNodeId } from '@pascal-app/core'
import { useViewer } from '@pascal-app/viewer'
import { useEditor } from '@pascal-app/editor'
import { useExperiment } from './experiment-context'
import { applyProposal, dispatchAskReadOnly, isReadOnlyTool, proposeToolCalls, rejectProposal, type WrightProposal } from '@/lib/proposal-flow'
import { billFor, sceneSummary } from '@/lib/wright-scene'
import WrightMark from './wright-mark'
import { diffManualEdits, toolCallEdit, type ResolverEdit } from '@/lib/recent-edits'
import type { WrightScene } from '@/lib/wright-types'
import { addProjectDecision, currentProject } from '@/lib/wright-api'
import { currentExperimentScene, type DispatchResult, type ToolCall } from '@/lib/wright-tools'

type Checkpoint = { changes: number; billDelta: number; undoable: boolean; status?: 'applied' | 'undone' }
type ChatMessage = { id: string; role: 'user' | 'assistant'; text: string; tools?: { name: string; ok: boolean; detail: string }[]; checkpoint?: Checkpoint }
type ResolverMessage =
  | { role: 'user' | 'assistant'; content: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }
  | { role: 'tool'; tool_call_id: string; content: string }
type PendingQuestion = { question: string; options: string[]; key?: string } | null

const CHAT_KEY = 'wright.pascal.chat.v1'
const FIXTURE_CHAT_KEY = 'wright.pascal.fixture.chat.v1'
const SEEN_SCENE_KEY = 'wright.pascal.ai-seen-scene.v1'
const RECENT_EDITS_KEY = 'wright.pascal.recent-edits.v1'
const OPENROUTER_MODEL = process.env.NEXT_PUBLIC_OPENROUTER_MODEL || 'openai/gpt-5.6-luna'
const newId = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
const isFixture = () => new URLSearchParams(window.location.search).get('fixture') === '1'
const chatKey = () => isFixture() ? FIXTURE_CHAT_KEY : CHAT_KEY
const chatStorage = () => isFixture() ? sessionStorage : localStorage
const scopedKey = (key: string) => isFixture() ? `fixture.${key}` : key

const readJson = <T,>(key: string, fallback: T): T => {
  try { return JSON.parse(chatStorage().getItem(scopedKey(key)) ?? '') as T } catch { return fallback }
}
const writeJson = (key: string, value: unknown) => chatStorage().setItem(scopedKey(key), JSON.stringify(value))

function selectedItemIds(): string[] {
  const nodes = useScene.getState().nodes
  return useViewer.getState().selection.selectedIds.flatMap((id) => {
    const node = nodes[id as AnyNodeId]
    if (!node || node.type !== 'item') return []
    const metadata = node.metadata && typeof node.metadata === 'object' ? node.metadata as Record<string, unknown> : {}
    const wright = metadata.wright && typeof metadata.wright === 'object' ? metadata.wright as Record<string, unknown> : {}
    return [String(wright.sourceId ?? node.id)]
  })
}

function loadHistory(): ChatMessage[] {
  try {
    const value = JSON.parse(chatStorage().getItem(chatKey()) ?? '[]')
    return Array.isArray(value) ? value : []
  } catch { return [] }
}

function ToolDetails({ tools, nested = false }: { tools: NonNullable<ChatMessage['tools']>; nested?: boolean }) {
  return (
    <details className={nested ? 'border-t border-hairline' : 'mt-2 rounded-md border border-hairline bg-panel'} open={tools.some((tool) => !tool.ok)}>
      <summary className="cursor-pointer px-2.5 py-1.5 text-[10px] text-mute">
        {tools.length} {tools.length === 1 ? 'action' : 'actions'}
      </summary>
      <div className="space-y-1 border-t border-hairline px-2.5 py-2">
        {tools.map((tool, index) => (
          <div key={`${tool.name}-${index}`} className={`text-[10px] leading-4 ${tool.ok ? 'text-ink-soft' : 'text-destructive'}`}>
            <span className="font-data font-medium">{tool.name}</span>{tool.detail ? ` · ${tool.detail}` : ''}
          </div>
        ))}
      </div>
    </details>
  )
}

function ProposalReview({ proposal, busy, onApply, onReject }: { proposal: WrightProposal; busy: boolean; onApply: () => void; onReject: () => void }) {
  const blocked = proposal.validationFailures.length > 0
  const bill = proposal.billDeltaEgp
  return <section role="region" aria-label="Proposal review" className="mt-2 overflow-hidden rounded-xl border border-brass/40 bg-panel shadow-hairline">
    <header className="border-b border-hairline bg-gold-wash px-3 py-2.5">
      <div className="flex items-start gap-2"><span className="mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full bg-brass text-white"><Check className="h-3 w-3" /></span><div className="min-w-0"><p className="text-[11.5px] font-semibold text-ink">Proposal ready · review before Apply</p><p className="mt-0.5 text-[10px] leading-4 text-mute">{proposal.summary} Base graph {proposal.baseGraphRevision} · domain {proposal.baseDomainRevision}.</p></div></div>
    </header>
    <div className="space-y-3 px-3 py-3 text-[10.5px]">
      <div><p className="font-data text-[9px] uppercase tracking-[.1em] text-mute">Affected rooms & nodes</p>{proposal.affectedRooms.length ? <div className="mt-1 space-y-1.5">{proposal.affectedRooms.map((room) => <div key={room.id}><div className="flex items-baseline justify-between gap-2"><span className="font-medium text-ink">{room.name}</span><span className="font-data text-[9px] text-mute">{room.nodeIds.length} node{room.nodeIds.length === 1 ? '' : 's'}</span></div><p className="mt-0.5 truncate font-data text-[8.5px] text-mute" title={room.nodeIds.join(', ')}>{room.nodeIds.join(' · ')}</p></div>)}</div> : <p className="mt-1 text-mute">No room geometry changed.</p>}</div>
      <div><p className="font-data text-[9px] uppercase tracking-[.1em] text-mute">Catalog identities</p>{proposal.products.length ? <div className="mt-1 space-y-1.5">{proposal.products.map((product) => <div key={`${product.nodeId}:${product.change}`} className="rounded-md bg-inset px-2 py-1.5"><div className="flex items-baseline justify-between gap-2"><span className="font-medium text-ink">{product.name}</span><span className="font-data text-[9px] text-mute">{product.change}</span></div><p className="mt-0.5 truncate font-data text-[9px] text-mute">{product.assetKey} · {product.category}{product.retailer ? ` · ${product.retailer}` : ''}{product.priceEgp != null ? ` · EGP ${product.priceEgp.toLocaleString()}` : ' · price unresolved'}{product.url ? <>{' · '}<a className="underline" href={product.url} target="_blank" rel="noreferrer">source</a></> : ''}</p></div>)}</div> : <p className="mt-1 text-mute">No catalog products changed.</p>}</div>
      <div className="flex items-center justify-between border-t border-hairline pt-2"><span className="font-data text-[9px] uppercase tracking-[.1em] text-mute">Bill delta</span><span className={`font-data text-[11px] ${bill && bill > 0 ? 'text-brass-deep' : 'text-ink-soft'}`}>{bill == null || bill === 0 ? 'EGP 0 · no priced change' : `${bill > 0 ? '+' : '−'} EGP ${Math.abs(Math.round(bill)).toLocaleString()}`}</span></div>
      {!!proposal.uncertainty.length && <div className="rounded-md border border-line bg-inset/60 px-2 py-2"><p className="flex items-center gap-1 font-data text-[9px] uppercase tracking-[.1em] text-mute"><AlertTriangle className="h-3 w-3 text-brass" /> Uncertainty</p><ul className="mt-1 space-y-1 text-mute">{proposal.uncertainty.map((item) => <li key={item}>· {item}</li>)}</ul></div>}
      {!!proposal.protectionConflicts.length && <div className="rounded-md border border-line bg-gold-wash px-2 py-2"><p className="flex items-center gap-1 font-data text-[9px] uppercase tracking-[.1em] text-brass-deep"><ShieldAlert className="h-3 w-3" /> Protected decisions</p><ul className="mt-1 space-y-1 text-ink-soft">{proposal.protectionConflicts.map((item) => <li key={`${item.kind}:${item.ref}`}>· {item.reason}</li>)}</ul><p className="mt-1 text-[9.5px] text-mute">Apply is the explicit customer approval. Hard blocks still cannot be bypassed.</p></div>}
      {!!proposal.validationFailures.length && <div role="alert" className="rounded-md border border-destructive/30 bg-red-50 px-2 py-2"><p className="flex items-center gap-1 font-data text-[9px] uppercase tracking-[.1em] text-destructive"><AlertTriangle className="h-3 w-3" /> Validation conflicts</p><ul className="mt-1 space-y-1 text-destructive">{proposal.validationFailures.map((item) => <li key={`${item.code}:${item.path ?? item.message}`}>· {item.message}</li>)}</ul></div>}
    </div>
    <footer className="flex items-center justify-end gap-2 border-t border-hairline px-3 py-2.5"><button onClick={onReject} disabled={busy} className="inline-flex items-center gap-1 rounded-md border border-hairline px-2.5 py-1.5 text-[10.5px] text-ink-soft hover:border-line hover:text-ink disabled:opacity-50"><X className="h-3 w-3" /> Reject</button><button onClick={onApply} disabled={busy || blocked} className="inline-flex items-center gap-1 rounded-md bg-ink px-2.5 py-1.5 text-[10.5px] font-medium text-white hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-40">{busy ? 'Saving…' : blocked ? 'Resolve conflicts first' : 'Apply and save'}</button></footer>
  </section>
}

async function streamRound(messages: ResolverMessage[], payload: Record<string, unknown>, handlers: {
  tool: (call: ToolCall) => void
  delta: (text: string) => void
  message: (text: string) => void
  reasoning: (text: string) => void
}, signal: AbortSignal): Promise<void> {
  const response = await fetch('/api/chat/stream', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({ messages, profile_id: localStorage.getItem('wright.pascal.profile') || 'japandi', provider: 'openrouter', model: OPENROUTER_MODEL, ...payload }),
  })
  if (!response.ok || !response.body) throw new Error((await response.json().catch(() => null))?.detail ?? `chat returned ${response.status}`)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const frames = buffer.split('\n\n')
    buffer = frames.pop() ?? ''
    for (const frame of frames) {
      const data = frame.split('\n').find((line) => line.startsWith('data:'))?.slice(5).trim()
      if (!data) continue
      const event = JSON.parse(data) as { type: string; name?: string; arguments?: Record<string, unknown>; text?: string; detail?: string }
      if (event.type === 'tool_call' && event.name) handlers.tool({ name: event.name, arguments: event.arguments ?? {} })
      else if (event.type === 'message_delta' && event.text) handlers.delta(event.text)
      else if (event.type === 'message' && event.text) handlers.message(event.text)
      else if (event.type === 'reasoning_delta' && event.text) handlers.reasoning(event.text)
      else if (event.type === 'error') throw new Error(event.detail ?? 'resolver error')
    }
  }
}

export default function ChatPanel() {
  const experiment = useExperiment()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [running, setRunning] = useState(false)
  const [draft, setDraft] = useState('')
  const [reasoning, setReasoning] = useState('')
  const [question, setQuestion] = useState<PendingQuestion>(null)
  const [proposal, setProposal] = useState<WrightProposal | null>(null)
  const [proposalBusy, setProposalBusy] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setMessages(loadHistory()) }, [])
  useEffect(() => { if (messages.length) chatStorage().setItem(chatKey(), JSON.stringify(messages.slice(-80))) }, [messages])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, draft, reasoning, question])

  const send = async (text: string) => {
    const clean = text.trim()
    if (!clean || running || proposal) return
    setInput(''); setQuestion(null); setRunning(true); setDraft(''); setReasoning('')
    const user: ChatMessage = { id: newId(), role: 'user', text: clean }
    const visible = [...messages, user]
    setMessages(visible)
    const history: ResolverMessage[] = visible.map((message) => ({ role: message.role, content: message.text }))
    let rollingEdits = readJson<ResolverEdit[]>(RECENT_EDITS_KEY, [])
    const seenScene = readJson<WrightScene | null>(SEEN_SCENE_KEY, null)
    if (seenScene) {
      rollingEdits = [...rollingEdits, ...diffManualEdits(seenScene, currentExperimentScene())].slice(-24)
      writeJson(RECENT_EDITS_KEY, rollingEdits)
    }
    abortRef.current = new AbortController()
    try {
      for (let round = 0; round < 24; round += 1) {
        const pendingCalls: { id: string; call: ToolCall }[] = []
        let answer = ''
        let asked: PendingQuestion = null
        const liveScene = currentExperimentScene()
        const project = currentProject()
        const editorialBrief = project?.direction ?? null
        const confirmedDecisions = project?.decisions.filter((decision) => decision.status === 'confirmed').map((decision) => decision.statement) ?? []
        const temporal = useScene.temporal.getState()
        await streamRound(history, {
          scene: sceneSummary(liveScene),
          waypoints: buildWaypoints(liveScene),
          recent_edits: rollingEdits, selection_item_ids: selectedItemIds(),
          can_undo: temporal.pastStates.length > 0, can_redo: temporal.futureStates.length > 0,
          reference_matches: [
            ...experiment.references.filter((card) => card.pinned).map((card) => `Pinned visual reference: ${card.label} (${card.url})`),
            ...(editorialBrief ? editorialBrief.referenceLabels.map((label) => `Editorial preference: ${label}`) : []),
          ],
          confirmed_decisions: [
            ...confirmedDecisions,
            ...(editorialBrief ? [`Wright brief: ${editorialBrief.collectionName}. ${editorialBrief.summary}. Palette: floor ${editorialBrief.palette.floor.name}; wall ${editorialBrief.palette.wall.name}; accent ${editorialBrief.palette.accent.name}. Approved anchor SKUs: ${editorialBrief.anchorKeys.join(', ')}. Supporting placement-ready SKUs: ${(editorialBrief.supportingKeys ?? []).join(', ')}.`] : []),
          ],
          attached_ref_urls: experiment.references.filter((card) => card.pinned).map((card) => card.url).filter((url) => /^https?:/.test(url)),
          bill_egp: Math.round(billFor(liveScene).total), budget_egp: experiment.budget,
        }, {
          tool: (call) => {
            const id = `call_${newId()}`
            if (call.name === 'ask_user') {
              const args = call.arguments
              asked = {
                question: String(args.question ?? 'Which direction should I use?'),
                options: Array.isArray(args.options) ? args.options.map((option) => typeof option === 'string' ? option : String((option as { label?: string }).label ?? option)).slice(0, 4) : [],
                key: typeof args.key === 'string' ? args.key : undefined,
              }
              return
            }
            pendingCalls.push({ id, call })
          },
          delta: (textDelta) => { answer += textDelta; setDraft(answer) },
          message: (text) => { answer = text; setDraft(answer) },
          reasoning: (textDelta) => setReasoning((current) => `${current}${textDelta}`.slice(-320)),
        }, abortRef.current.signal)
        if (asked) {
          setQuestion(asked)
          const prompt = asked as { question: string }
          setMessages((current) => [...current, { id: newId(), role: 'assistant', text: prompt.question }])
          setDraft(''); return
        }
        if (!pendingCalls.length) {
          const finalText = answer.trim() || 'Done.'
          setMessages((current) => [...current, { id: newId(), role: 'assistant', text: finalText }])
          setDraft(''); return
        }
        const requestedCalls = pendingCalls.map(({ call }) => call)
        const hasMutation = requestedCalls.some((call) => !isReadOnlyTool(call.name))
        let results: DispatchResult[]
        if (hasMutation) {
          if (!project) throw new Error('Open the project before asking Wright to prepare a change.')
          const outcome = proposeToolCalls(requestedCalls, project, experiment.assets)
          results = outcome.results
          if (outcome.proposal) setProposal(outcome.proposal)
          if (!outcome.proposal) {
            setMessages((current) => [...current, {
              id: newId(), role: 'assistant', text: outcome.error ?? 'Wright found no effective change.',
              tools: results.map((result) => ({ name: result.tool, ok: result.ok, detail: result.detail ?? result.error ?? '' })),
            }])
            setDraft(''); setReasoning(''); return
          }
        } else {
          results = dispatchAskReadOnly(requestedCalls, {
            onLook: (_zoneId, _zoneName) => experiment.setStage('viewport'),
          })
        }
        const calls = pendingCalls.map((entry, index) => ({
          ...entry,
          result: results[index] ?? { tool: entry.call.name, ok: false, detail: 'tool returned no result' },
        }))
        if (hasMutation) {
          setMessages((current) => [...current, {
            id: newId(), role: 'assistant',
            text: answer.trim() || 'I prepared a proposal for your review.',
            tools: calls.map(({ call, result }) => ({ name: call.name, ok: result.ok, detail: result.detail ?? result.error ?? '' })),
          }])
          setDraft(''); setReasoning(''); return
        }
        history.push({
          role: 'assistant', content: answer || null,
          tool_calls: calls.map(({ id, call }) => ({ id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } })),
        })
        for (const entry of calls) history.push({ role: 'tool', tool_call_id: entry.id, content: JSON.stringify(entry.result) })
        setMessages((current) => [...current, {
          id: newId(), role: 'assistant', text: answer.trim(),
          tools: calls.map(({ call, result }) => ({ name: call.name, ok: result.ok, detail: result.detail ?? result.error ?? '' })),
        }])
        setDraft(''); setReasoning('')
      }
      throw new Error('The edit loop reached its 24-round safety limit.')
    } catch (error) {
      setMessages((current) => [...current, { id: newId(), role: 'assistant', text: error instanceof Error ? error.message : String(error) }])
      setDraft('')
    } finally {
      writeJson(SEEN_SCENE_KEY, currentExperimentScene())
      setRunning(false); setReasoning(''); abortRef.current = null
    }
  }

  const answerQuestion = (option: string) => {
    const key = question?.key ?? 'design_direction'
    void addProjectDecision(`${key}=${option}`)
    void send(option)
  }

  const applyPendingProposal = async () => {
    const pending = proposal
    if (!pending || proposalBusy) return
    setProposalBusy(true)
    const historyBefore = useScene.temporal.getState().pastStates.length
    const result = await applyProposal(pending, {
      onBudget: (amount) => {
        if (experiment.setBudgetLocal) experiment.setBudgetLocal(amount)
        else experiment.setBudget(() => amount)
      },
      onProfile: (profileId) => localStorage.setItem('wright.pascal.profile', profileId),
      onCheckpoint: (name, savedGraph) => localStorage.setItem(`wright.pascal.checkpoint:${name}`, JSON.stringify(savedGraph)),
      onRender: () => experiment.requestCapture(true),
      onLook: () => experiment.setStage('viewport'),
    })
    if (result.ok) {
      const edits = pending.calls.map((call, index) => toolCallEdit(call.name, call.arguments, pending.results[index]?.detail ?? pending.results[index]?.error ?? ''))
      const recent = readJson<ResolverEdit[]>(RECENT_EDITS_KEY, [])
      writeJson(RECENT_EDITS_KEY, [...recent, ...edits].slice(-24))
      writeJson(SEEN_SCENE_KEY, currentExperimentScene())
      setMessages((current) => [...current, {
        id: newId(), role: 'assistant', text: 'Applied and saved. The Pascal graph and its governed proposal are now at the next revision.',
        tools: pending.results.map((entry) => ({ name: entry.tool, ok: entry.ok, detail: entry.detail ?? entry.error ?? '' })),
        checkpoint: {
          changes: Math.max(1, pending.changedNodeIds.length),
          billDelta: pending.billDeltaEgp ?? 0,
          undoable: useScene.temporal.getState().pastStates.length > historyBefore,
          status: 'applied',
        },
      }])
      setProposal(null)
    } else {
      setMessages((current) => [...current, { id: newId(), role: 'assistant', text: result.error ?? 'The proposal was not applied. It remains unchanged for review.' }])
    }
    setProposalBusy(false)
  }

  const rejectPendingProposal = () => {
    if (!proposal || proposalBusy) return
    const rejected = rejectProposal(proposal)
    setProposal(null)
    setMessages((current) => [...current, { id: newId(), role: 'assistant', text: `Proposal ${rejected.proposalId} rejected. Nothing changed.` }])
  }

  const toggleCheckpoint = (message: ChatMessage) => {
    if (!message.checkpoint?.undoable) return
    if (message.checkpoint.status === 'undone') useScene.temporal.getState().redo()
    else useScene.temporal.getState().undo()
    setMessages((current) => current.map((entry) => entry.id === message.id
      ? { ...entry, checkpoint: { ...entry.checkpoint!, status: entry.checkpoint?.status === 'undone' ? 'applied' : 'undone' } }
      : entry))
  }

  const openDesign = (section: 'products' | 'surfaces') => {
    localStorage.setItem('wright.pascal.design-section', section)
    useEditor.getState().setActiveSidebarPanel('design')
    window.dispatchEvent(new CustomEvent('wright:open-design', { detail: { section } }))
  }

  return (
    <section className="flex h-full min-h-0 flex-col bg-ground text-ink">
      <header className="border-b border-hairline px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13px] font-semibold"><WrightMark className="h-3.5 w-3.5 text-brass" /> Wright</div>
          <span className="rounded-md border border-hairline bg-panel px-1.5 py-0.5 font-data text-[9px] text-mute">Luna</span>
        </div>
        <p className="mt-1 text-[10.5px] leading-4 text-mute">Describe an outcome. Wright prepares a reviewable change to the same Pascal model you edit by hand.</p>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4">
        {!messages.length && <div className="space-y-3 px-1 py-2"><div><p className="text-[13px] font-medium">What would you like to design?</p><p className="mt-1 text-[11px] leading-5 text-mute">Choose products and finishes yourself, or describe an outcome for Wright.</p></div><div className="grid grid-cols-2 gap-2"><button onClick={() => openDesign('products')} className="rounded-lg border border-hairline bg-panel p-3 text-left hover:border-line"><Armchair className="h-4 w-4 text-brass" /><span className="mt-2 block text-[11.5px] font-medium">Add furniture</span><span className="mt-0.5 block text-[9.5px] leading-4 text-mute">180 real products</span></button><button onClick={() => openDesign('surfaces')} className="rounded-lg border border-hairline bg-panel p-3 text-left hover:border-line"><Paintbrush className="h-4 w-4 text-brass" /><span className="mt-2 block text-[11.5px] font-medium">Change surfaces</span><span className="mt-0.5 block text-[9.5px] leading-4 text-mute">Floors and walls</span></button></div><div className="space-y-1.5">{['Place a sofa against the living room window wall', 'Change the living room floor to warm oak', 'Add outlets and AC to the living room'].map((suggestion) => <button key={suggestion} onClick={() => void send(suggestion)} className="block w-full rounded-lg border border-hairline bg-panel px-3 py-2 text-left text-[11.5px] leading-4 text-ink-soft transition-colors hover:border-line hover:text-ink">{suggestion}</button>)}</div></div>}
        {messages.map((message) => (
          <article key={message.id} className={message.role === 'user' ? 'ml-8 rounded-lg bg-ink px-3 py-2 text-[12px] leading-5 text-white' : 'mr-2 text-[12px] leading-5 text-ink-soft'}>
            {message.text && <p className="whitespace-pre-wrap">{message.text}</p>}
            {message.checkpoint && message.tools?.length ? (
              <div className="mt-2 overflow-hidden rounded-lg border border-hairline bg-panel shadow-hairline">
                <div className="flex min-h-9 items-center gap-2 px-2.5 py-1.5">
                  <span className="font-medium text-ink">{message.checkpoint.changes} {message.checkpoint.changes === 1 ? 'change' : 'changes'}</span>
                  {message.checkpoint.billDelta !== 0 && (
                    <span className="font-data text-[9.5px] text-mute">
                      {message.checkpoint.billDelta > 0 ? '+' : '−'} EGP {Math.abs(Math.round(message.checkpoint.billDelta)).toLocaleString()}
                    </span>
                  )}
                  {message.checkpoint.undoable && (
                    <button onClick={() => toggleCheckpoint(message)} className="ml-auto rounded-md px-2 py-1 text-[10px] font-medium text-ink-soft hover:bg-inset hover:text-ink">
                      {message.checkpoint.status === 'undone' ? 'Redo' : 'Undo'}
                    </button>
                  )}
                </div>
                <ToolDetails tools={message.tools} nested />
              </div>
            ) : message.tools?.length ? <ToolDetails tools={message.tools} /> : null}
          </article>
        ))}
        {reasoning && <div className="flex items-center gap-2 text-[10.5px] text-mute"><span className="working-dot h-1 w-1 rounded-full bg-brass" /><span className="working-dot h-1 w-1 rounded-full bg-brass" /><span className="working-dot h-1 w-1 rounded-full bg-brass" /><span className="truncate">{reasoning}</span></div>}
        {running && !reasoning && !draft && <div className="flex items-center gap-2 text-[10.5px] text-mute"><span className="working-dot h-1 w-1 rounded-full bg-brass" /><span className="working-dot h-1 w-1 rounded-full bg-brass" /><span className="working-dot h-1 w-1 rounded-full bg-brass" /><span>Working on the model</span></div>}
        {draft && <p className="mr-2 whitespace-pre-wrap text-[12px] leading-5 text-ink-soft">{draft}<span className="stream-caret" /></p>}
        {question && <div className="space-y-2 rounded-lg border border-line bg-gold-wash p-3"><p className="text-[12px] font-medium">{question.question}</p><div className="flex flex-wrap gap-1.5">{question.options.map((option) => <button key={option} onClick={() => answerQuestion(option)} className="rounded-md border border-line bg-panel px-2.5 py-1 text-[10.5px] text-ink-soft hover:text-ink">{option}</button>)}</div></div>}
        {proposal && <ProposalReview proposal={proposal} busy={proposalBusy} onApply={() => void applyPendingProposal()} onReject={rejectPendingProposal} />}
        <div ref={endRef} />
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void send(input) }} className="border-t border-hairline bg-panel p-3">
        <div className="rounded-xl border border-line bg-panel p-2 shadow-hairline focus-within:ring-1 focus-within:ring-brass/25">
          <div className="flex items-end gap-2">
            <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(input) } }} rows={2} placeholder="Describe an edit…" aria-label="Describe an edit" className="min-h-10 flex-1 resize-none bg-transparent text-[12px] leading-5 outline-none placeholder:text-mute" />
            <button type={running ? 'button' : 'submit'} onClick={running ? () => abortRef.current?.abort() : undefined} aria-label={running ? 'Stop Wright' : 'Send edit'} className="grid h-8 w-8 place-items-center rounded-lg bg-ink text-white transition-opacity hover:opacity-85 disabled:opacity-30" disabled={!running && !input.trim()}>{running ? <Square className="h-3 w-3" /> : <Send className="h-3.5 w-3.5" />}</button>
          </div>
          <div className="mt-1 flex items-center justify-between px-0.5 font-data text-[9px] text-mute"><span>Enter to send · Shift Enter for a new line</span><span>AI changes require review</span></div>
        </div>
      </form>
    </section>
  )
}
