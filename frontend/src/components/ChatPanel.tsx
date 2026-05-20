import { useState, useRef, useEffect, useCallback } from 'react'
import TraceBlock, { type TraceItem } from './TraceBlock'
import { dispatch } from '../lib/tools'
import { useStyleProfile } from '../lib/style-profile'

type Provider = 'gemini' | 'groq' | 'openrouter' | 'ollama' | 'anthropic'

interface ChatMsg {
  id: string
  role: 'user' | 'assistant'
  content: string | null
  trace: TraceItem[]
  toolCalls: { name: string; arguments: Record<string, any> }[]
  renderUrl?: string
  loading?: boolean
  error?: string
}

const PROVIDERS: { value: Provider; label: string }[] = [
  { value: 'gemini',      label: 'Gemini' },
  { value: 'groq',        label: 'Groq' },
  { value: 'openrouter',  label: 'OpenRouter' },
  { value: 'ollama',      label: 'Ollama' },
  { value: 'anthropic',   label: 'Anthropic' },
]

export default function ChatPanel({ onRenderUrl }: { onRenderUrl?: (url: string) => void }) {
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [provider, setProvider] = useState<Provider>('gemini')
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const { activeId: activeProfileId } = useStyleProfile()

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleRender = useCallback(
    async (viewWaypoint?: string) => {
      try {
        const res = await fetch('/api/render-view', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            scene_description: 'Hyde Park Flat — living room with applied style profile and furniture',
            profile_id: activeProfileId,
            view_waypoint: viewWaypoint ?? null,
          }),
        })
        const data = await res.json()
        if (data.image_url) {
          onRenderUrl?.(data.image_url)
          setMessages((prev) => {
            const last = prev[prev.length - 1]
            if (last?.role === 'assistant') {
              return prev.map((m, i) =>
                i === prev.length - 1 ? { ...m, renderUrl: data.image_url } : m,
              )
            }
            return [
              ...prev,
              {
                id: crypto.randomUUID(),
                role: 'assistant',
                content: null,
                trace: [],
                toolCalls: [],
                renderUrl: data.image_url,
              },
            ]
          })
        }
      } catch {
        // render failures are non-fatal
      }
    },
    [activeProfileId, onRenderUrl],
  )

  const handleSubmit = useCallback(async () => {
    const text = input.trim()
    if (!text || loading) return

    const userMsg: ChatMsg = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      trace: [],
      toolCalls: [],
    }
    const loadingId = crypto.randomUUID()
    const loadingMsg: ChatMsg = {
      id: loadingId,
      role: 'assistant',
      content: null,
      trace: [],
      toolCalls: [],
      loading: true,
    }

    setMessages((prev) => [...prev, userMsg, loadingMsg])
    setInput('')
    setLoading(true)

    // Build API message history (user messages + assistant placeholders)
    const history = messages
      .filter((m) => !m.loading)
      .map((m) => ({ role: m.role, content: m.content ?? 'Done.' }))
    history.push({ role: 'user', content: text })

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: history,
          profile_id: activeProfileId,
          provider,
        }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.detail ?? `${res.status}`)
      }

      const data = await res.json()

      const assistantMsg: ChatMsg = {
        id: loadingId,
        role: 'assistant',
        content: data.message ?? null,
        trace: data.trace ?? [],
        toolCalls: data.tool_calls ?? [],
        loading: false,
      }

      setMessages((prev) => prev.map((m) => (m.id === loadingId ? assistantMsg : m)))

      // Dispatch tool calls → mutate Pascal scene
      if (data.tool_calls?.length) {
        await dispatch(
          data.tool_calls,
          handleRender,
          () => {},
        )
      }
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : 'Request failed'
      setMessages((prev) =>
        prev.map((m) =>
          m.id === loadingId ? { ...m, loading: false, error: errMsg } : m,
        ),
      )
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }, [input, loading, messages, activeProfileId, provider, handleRender])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  return (
    <aside className="flex h-full w-[420px] shrink-0 flex-col border-l border-wright-border bg-wright-black">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-wright-border px-5 py-4">
        <span className="text-xs font-medium uppercase tracking-widest text-wright-gray">
          Design Assistant
        </span>
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value as Provider)}
          className="rounded-lg border border-wright-border bg-wright-surface px-2 py-1 text-xs text-wright-gray outline-none transition-colors hover:border-wright-accent hover:text-wright-white"
        >
          {PROVIDERS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        {messages.length === 0 && (
          <div className="flex h-full items-center justify-center">
            <p className="text-center text-sm text-wright-gray leading-relaxed">
              Describe a change to your space.
            </p>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={`flex flex-col gap-2 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
            {msg.role === 'user' && (
              <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-wright-surface px-4 py-3 text-sm text-wright-white">
                {msg.content}
              </div>
            )}

            {msg.role === 'assistant' && (
              <>
                {msg.loading && <LoadingDots />}

                {msg.error && (
                  <p className="text-xs text-red-400">{msg.error}</p>
                )}

                {msg.trace.length > 0 && (
                  <div className="w-full">
                    <TraceBlock items={msg.trace} />
                  </div>
                )}

                {msg.content && (
                  <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-wright-surface/50 px-4 py-3 text-sm text-wright-white/90 ring-1 ring-wright-border">
                    {msg.content}
                  </div>
                )}

                {msg.renderUrl && (
                  <div className="w-full overflow-hidden rounded-xl ring-1 ring-wright-border">
                    <img
                      src={msg.renderUrl}
                      alt="AI render"
                      className="w-full object-cover"
                    />
                    <div className="bg-wright-surface px-3 py-2">
                      <span className="text-[10px] uppercase tracking-widest text-wright-gray">
                        AI Render
                      </span>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="border-t border-wright-border px-4 py-4">
        <div className="flex items-end gap-3">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Describe a change…"
            disabled={loading}
            rows={1}
            className="flex-1 resize-none rounded-xl bg-wright-surface px-4 py-3 text-sm text-wright-white placeholder-wright-gray outline-none ring-1 ring-wright-border transition-all focus:ring-wright-accent disabled:opacity-50"
            style={{ maxHeight: '120px', overflowY: 'auto' }}
            onInput={(e) => {
              const t = e.currentTarget
              t.style.height = 'auto'
              t.style.height = `${Math.min(t.scrollHeight, 120)}px`
            }}
          />
          <button
            onClick={handleSubmit}
            disabled={loading || !input.trim()}
            className="shrink-0 rounded-xl bg-wright-accent px-4 py-3 text-sm font-medium text-wright-black transition-opacity hover:opacity-90 disabled:opacity-30"
          >
            Send
          </button>
        </div>
      </div>
    </aside>
  )
}

function LoadingDots() {
  return (
    <div className="flex items-center gap-1.5 px-1 py-2">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-wright-gray animate-pulse"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </div>
  )
}
