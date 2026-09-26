'use client'

import { defaultDesign } from '@wright/engine'
import { ImagePlus, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { httpRespond, runAgent, type AgentResult } from '@/lib/agent'

/** "Not sure?" — describe or show what you like; the designer ranks the looks for you. */
export default function TasteHelper({ planId }: { planId: string }) {
  const [text, setText] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<AgentResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const addImages = async (files: FileList | null) => {
    const picked = [...(files ?? [])].slice(0, 3)
    const urls = await Promise.all(picked.map((f) => new Promise<string>((resolve) => {
      const img = new Image()
      img.onload = () => {
        // Downscale before sending: a 768 px JPEG is plenty for taste.
        const scale = Math.min(1, 768 / Math.max(img.width, img.height))
        const c = document.createElement('canvas')
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
        resolve(c.toDataURL('image/jpeg', 0.8))
      }
      img.src = URL.createObjectURL(f)
    })))
    setImages((xs) => [...xs, ...urls].slice(0, 3))
  }

  const ask = async () => {
    if (busy || (!text.trim() && !images.length)) return
    setBusy(true); setError(null)
    try {
      const r = await runAgent({
        text: `Which look suits me? ${text.trim() || 'Here are photos of rooms I like.'}`,
        images, design: defaultDesign(planId), respond: httpRespond,
      })
      setResult(r)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-10 rounded-3xl bg-panel p-5 shadow-[inset_0_0_0_1px_var(--color-hairline)] md:p-6">
      <p className="text-[15px] font-semibold">Not sure? Tell us what you like.</p>
      <p className="mt-1 text-[13px] text-mute">A few words, or up to three photos of rooms you love.</p>
      <div className="mt-4 flex flex-col gap-2 md:flex-row">
        <input data-testid="taste-input" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void ask() }} placeholder="e.g. warm wood, plants, nothing too formal" className="h-11 flex-1 rounded-2xl bg-inset px-4 text-[14px] outline-none placeholder:text-mute" />
        <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-inset px-4 text-[13px] text-ink-soft">
          <ImagePlus className="h-4 w-4" /> Photos
          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => void addImages(e.target.files)} />
        </label>
        <button data-testid="taste-ask" onClick={() => void ask()} disabled={busy} className="flex h-11 items-center justify-center rounded-2xl bg-ink px-5 text-[13.5px] font-medium text-panel disabled:opacity-40">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Suggest a look'}
        </button>
      </div>
      {images.length > 0 && (
        <div className="mt-3 flex gap-2">{images.map((u, i) => <img key={i} src={u} alt="" className="h-14 w-14 rounded-xl object-cover" />)}</div>
      )}
      {error && <p className="mt-3 text-[13px] text-mute">{error}</p>}
      {result?.recommendations && (
        <ul data-testid="taste-results" className="mt-4 space-y-2">
          {result.recommendations.map((r, i) => (
            <li key={r.look_id}>
              <Link href={`/start/budget?plan=${planId}&look=${r.look_id}`} className="flex items-center gap-3 rounded-2xl p-3 shadow-[inset_0_0_0_1px_var(--color-hairline)] hover:shadow-[inset_0_0_0_1px_var(--color-ink)]">
                <span className="tabular grid h-6 w-6 flex-none place-items-center rounded-full bg-inset text-[12px]">{i + 1}</span>
                <span className="text-[14px] font-medium">{r.name}</span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-mute">{r.reason}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {result && !result.recommendations && <p className="mt-3 text-[13px] text-ink-soft">{result.reply}</p>}
    </div>
  )
}
