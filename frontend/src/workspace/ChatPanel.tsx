/**
 * ChatPanel — the directive surface. The designer describes a change; the Resolver returns
 * typed tool calls; the Mutator applies them to the scene; render_view projects to pixels.
 */
import { useState, useRef, useEffect, useCallback } from 'react'
import TraceBlock from './TraceBlock'
import { sendChat, renderScene, type Provider, type TraceItem, type ToolCall, type ChatTurn } from '../resolver/client'
import { dispatch } from '../scene/mutators'
import { useStyleProfile } from '../studio/style-profile'

interface ChatMsg {
  id: string
  role: 'user' | 'assistant'
  content: string | null
  trace: TraceItem[]
  toolCalls: ToolCall[]
  renderUrl?: string
  loading?: boolean
  error?: string
}

const PROVIDERS: { value: Provider; label: string }[] = [
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'gemini', label: 'Gemini' },
  { value: 'openrouter', label: 'OpenRouter' },
]

export default function ChatPanel({ onRenderUrl }: { onRenderUrl?: (url: string) => void }) {
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [provider, setProvider] = useState<Provider>('anthropic')
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const activeProfileId = useStyleProfile((s) => s.activeId)

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  const handleRender = useCallback(async (msgId: string, viewWaypoint?: string | null) => {
    try {
      // Read the live active profile so an in-turn apply_style_profile is reflected.
      const url = await renderScene(useStyleProfile.getState().activeId, viewWaypoint)
      onRenderUrl?.(url)
      setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, renderUrl: url } : m)))
    } catch { /* render failures are non-fatal */ }
  }, [onRenderUrl])

  const handleSubmit = useCallback(async () => {
    const text = input.trim()
    if (!text || loading) return

    const userMsg: ChatMsg = { id: crypto.randomUUID(), role: 'user', content: text, trace: [], toolCalls: [] }
    const replyId = crypto.randomUUID()
    setMessages((prev) => [...prev, userMsg, { id: replyId, role: 'assistant', content: null, trace: [], toolCalls: [], loading: true }])
    setInput('')
    setLoading(true)

    const history: ChatTurn[] = messages
      .filter((m) => !m.loading)
      .map((m) => ({ role: m.role, content: m.content ?? 'Done.' }))
    history.push({ role: 'user', content: text })

    try {
      const data = await sendChat(history, activeProfileId, provider)
      setMessages((prev) => prev.map((m) =>
        m.id === replyId ? { ...m, content: data.message, trace: data.trace, toolCalls: data.tool_calls, loading: false } : m,
      ))
      if (data.tool_calls?.length) {
        const results = dispatch(data.tool_calls, (vw) => handleRender(replyId, vw))
        const failed = results.filter((r) => !r.ok)
        if (failed.length) {
          const note = failed.map((f) => `${f.tool}: ${f.error ?? 'failed'}`).join('; ')
          setMessages((prev) => prev.map((m) => (m.id === replyId ? { ...m, error: note } : m)))
        }
      }
    } catch (e) {
      const error = e instanceof Error ? e.message : 'Request failed'
      setMessages((prev) => prev.map((m) => (m.id === replyId ? { ...m, loading: false, error } : m)))
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }, [input, loading, messages, activeProfileId, provider, handleRender])

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSubmit() }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-wright-border px-5 py-3">
        <span className="text-xs font-medium uppercase tracking-widest text-wright-gray">Direct</span>
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value as Provider)}
          className="rounded-lg border border-wright-border bg-wright-surface px-2 py-1 text-xs text-wright-gray outline-none transition-colors hover:border-wright-accent hover:text-wright-white"
        >
          {PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {messages.length === 0 && (
          <div className="flex h-full items-center justify-center">
            <p className="max-w-[240px] text-center text-sm leading-relaxed text-wright-gray">
              Describe a change to your space.<br />
              <span className="text-wright-gray/60">“Make the back wall warm terracotta plaster.”</span>
            </p>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={`flex flex-col gap-2 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
            {msg.role === 'user' && (
              <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-wright-surface px-4 py-3 text-sm text-wright-white">{msg.content}</div>
            )}
            {msg.role === 'assistant' && (
              <>
                {msg.loading && <LoadingDots />}
                {msg.error && <p className="text-xs text-red-400">{msg.error}</p>}
                {msg.trace.length > 0 && <div className="w-full"><TraceBlock items={msg.trace} /></div>}
                {msg.content && (
                  <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-wright-surface/50 px-4 py-3 text-sm text-wright-white/90 ring-1 ring-wright-border">{msg.content}</div>
                )}
                {msg.renderUrl && (
                  <div className="w-full overflow-hidden rounded-xl ring-1 ring-wright-border">
                    <img src={msg.renderUrl} alt="AI render" className="w-full object-cover" />
                    <div className="bg-wright-surface px-3 py-2"><span className="text-[10px] uppercase tracking-widest text-wright-gray">Render</span></div>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-wright-border px-4 py-4">
        <div className="flex items-end gap-3">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Describe a change…"
            disabled={loading}
            rows={1}
            className="flex-1 resize-none rounded-xl bg-wright-surface px-4 py-3 text-sm text-wright-white placeholder-wright-gray outline-none ring-1 ring-wright-border transition-all focus:ring-wright-accent disabled:opacity-50"
            style={{ maxHeight: '120px' }}
            onInput={(e) => { const t = e.currentTarget; t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 120)}px` }}
          />
          <button
            onClick={handleSubmit}
            disabled={loading || !input.trim()}
            className="shrink-0 rounded-xl bg-wright-accent px-4 py-3 text-sm font-medium text-wright-black transition-opacity hover:opacity-90 disabled:opacity-30"
          >Send</button>
        </div>
      </div>
    </div>
  )
}

function LoadingDots() {
  return (
    <div className="flex items-center gap-1.5 px-1 py-2">
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-wright-gray" style={{ animationDelay: `${i * 150}ms` }} />
      ))}
    </div>
  )
}
