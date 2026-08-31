'use client'

import { useMemo, useState } from 'react'
import { ArrowLeft, Check, X } from 'lucide-react'
import { buildEditorialBrief, EDITORIAL_IMAGE, EDITORIAL_PAIRS, type EditorialBrief, type PreferenceAxis } from '@/lib/editorial-brief'
import type { WrightAsset } from '@/lib/wright-types'
import WrightMark from './wright-mark'

type FinishResult = { error?: string } | void

function EditorialImage({ cell, label, selected }: { cell: number; label: string; selected?: boolean }) {
  const column = cell % 4
  const row = Math.floor(cell / 4)
  return (
    <div
      role="img"
      aria-label={label}
      className={`aspect-[4/3] w-full bg-cover bg-no-repeat transition-transform duration-300 group-hover:scale-[1.012] ${selected ? 'scale-[1.012]' : ''}`}
      style={{
        backgroundImage: `url(${EDITORIAL_IMAGE})`,
        backgroundSize: '400% 300%',
        backgroundPosition: `${column * (100 / 3)}% ${row * 50}%`,
      }}
    />
  )
}

function ProductAnchor({ asset }: { asset: WrightAsset }) {
  return (
    <div className="min-w-0 rounded-lg border border-hairline bg-panel px-3 py-2.5">
      <p className="truncate text-[11.5px] font-medium">{asset.name}</p>
      <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-mute">
        <span className="capitalize">{asset.category.replaceAll('_', ' ')}</span>
        <span className="font-data">{asset.price_egp ? `EGP ${asset.price_egp.toLocaleString()}` : 'Price on site'}</span>
      </div>
    </div>
  )
}

export default function EditorialOnboarding({ assets, initialBrief, onFinish, onClose }: {
  assets: WrightAsset[]
  initialBrief: EditorialBrief | null
  onFinish: (brief: EditorialBrief, apply: boolean) => FinishResult
  onClose: () => void
}) {
  const [step, setStep] = useState(initialBrief ? EDITORIAL_PAIRS.length : -1)
  const [selections, setSelections] = useState<Partial<Record<PreferenceAxis, string>>>(initialBrief?.selections ?? {})
  const [error, setError] = useState('')
  const pair = step >= 0 && step < EDITORIAL_PAIRS.length ? EDITORIAL_PAIRS[step] : null
  const brief = useMemo(() => step === EDITORIAL_PAIRS.length ? buildEditorialBrief(selections, assets) : initialBrief, [assets, initialBrief, selections, step])
  const anchors = brief?.anchorKeys.map((key) => assets.find((asset) => asset.key === key)).filter(Boolean) as WrightAsset[] | undefined
  const supporting = (brief?.supportingKeys ?? []).map((key) => assets.find((asset) => asset.key === key)).filter(Boolean) as WrightAsset[]

  const choose = (axis: PreferenceAxis, optionId: string) => {
    setSelections((current) => ({ ...current, [axis]: optionId }))
    setError('')
    window.setTimeout(() => setStep((current) => Math.min(EDITORIAL_PAIRS.length, current + 1)), 120)
  }

  const finish = (apply: boolean) => {
    if (!brief) return
    const result = onFinish(brief, apply)
    if (result?.error) setError(result.error)
  }

  return (
    <div className="absolute inset-0 z-[240] grid place-items-center bg-[rgb(25_24_21_/_0.48)] p-4 backdrop-blur-[3px]" role="dialog" aria-modal="true" aria-labelledby="editorial-title">
      <section className="relative flex max-h-[calc(100dvh-32px)] w-full max-w-[1080px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-ground shadow-2xl">
        <header className="flex h-14 flex-none items-center border-b border-hairline bg-panel px-5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-md border border-line text-brass"><WrightMark className="h-3.5 w-3.5" /></span>
            <div>
              <p className="text-[12px] font-semibold">Wright direction study</p>
              <p className="mt-0.5 text-[9.5px] text-mute">Living room · six visual decisions</p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-3">
            {step >= 0 && <span className="font-data text-[10px] text-mute">{Math.min(step + 1, EDITORIAL_PAIRS.length)} / {EDITORIAL_PAIRS.length}</span>}
            <button onClick={onClose} aria-label="Close direction study" className="rounded-md p-2 text-mute hover:bg-inset hover:text-ink"><X className="h-4 w-4" /></button>
          </div>
        </header>

        {step === -1 && (
          <div className="grid min-h-0 flex-1 overflow-auto lg:grid-cols-[0.9fr_1.1fr]">
            <div className="flex flex-col justify-center p-8 sm:p-12">
              <p className="text-[10px] uppercase tracking-[0.16em] text-brass-deep">Start with taste, not labels</p>
              <h1 id="editorial-title" className="mt-4 max-w-lg text-4xl font-medium leading-[1.04] tracking-[-0.04em] sm:text-5xl">Show us what feels like home.</h1>
              <p className="mt-5 max-w-md text-[14px] leading-6 text-ink-soft">Choose between six pairs of rooms. Wright will turn the pattern into a plain-language brief, a material direction, and three real products that can be placed in this model.</p>
              <div className="mt-8 flex flex-wrap gap-2">
                <button onClick={() => setStep(0)} className="rounded-lg bg-ink px-5 py-2.5 text-[12px] font-medium text-white hover:opacity-90">Find my direction</button>
                <button onClick={onClose} className="rounded-lg border border-hairline bg-panel px-5 py-2.5 text-[12px] text-ink-soft hover:border-line hover:text-ink">Continue from scratch</button>
              </div>
              <p className="mt-5 text-[10px] leading-4 text-mute">The reference study is synthetic and Wright-owned. No Pinterest or magazine photography is republished.</p>
            </div>
            <div className="min-h-80 overflow-hidden bg-inset">
              <div className="h-full min-h-80 bg-cover bg-center" style={{ backgroundImage: `url(${EDITORIAL_IMAGE})` }} role="img" aria-label="Twelve Wright living-room direction studies" />
            </div>
          </div>
        )}

        {pair && (
          <div className="min-h-0 flex-1 overflow-auto px-5 py-7 sm:px-10 sm:py-9">
            <div className="mx-auto max-w-4xl">
              <button onClick={() => setStep((current) => Math.max(-1, current - 1))} className="mb-5 inline-flex items-center gap-1.5 text-[11px] text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" /> Back</button>
              <p className="text-[10px] uppercase tracking-[0.16em] text-brass-deep">{pair.eyebrow}</p>
              <h1 id="editorial-title" className="mt-2 text-2xl font-medium tracking-[-0.025em] sm:text-3xl">{pair.question}</h1>
              <p className="mt-2 text-[12px] text-mute">Pick the room you would keep. You can revise the result before anything changes.</p>
              <div className="mt-7 grid gap-4 sm:grid-cols-2">
                {pair.options.map((option) => {
                  const selected = selections[pair.id] === option.id
                  return (
                    <button key={option.id} onClick={() => choose(pair.id, option.id)} aria-pressed={selected} className={`group overflow-hidden rounded-xl border bg-panel text-left transition-colors ${selected ? 'border-brass shadow-md' : 'border-hairline hover:border-line'}`}>
                      <div className="overflow-hidden"><EditorialImage cell={option.cell} label={option.label} selected={selected} /></div>
                      <div className="flex items-start gap-3 p-4">
                        <span className={`mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full border ${selected ? 'border-brass bg-brass text-white' : 'border-line text-transparent'}`}><Check className="h-3 w-3" /></span>
                        <span><span className="block text-[13px] font-medium">{option.label}</span><span className="mt-1 block text-[11px] leading-4 text-mute">{option.note}</span></span>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {step === EDITORIAL_PAIRS.length && brief && (
          <div className="min-h-0 flex-1 overflow-auto p-5 sm:p-9">
            <div className="mx-auto max-w-5xl">
              <button onClick={() => setStep(EDITORIAL_PAIRS.length - 1)} className="mb-5 inline-flex items-center gap-1.5 text-[11px] text-mute hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" /> Adjust choices</button>
              <div className="grid gap-8 lg:grid-cols-[1.08fr_0.92fr]">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.16em] text-brass-deep">Your starting direction</p>
                  <h1 id="editorial-title" className="mt-2 text-4xl font-medium tracking-[-0.04em]">{brief.collectionName}</h1>
                  <p className="mt-4 max-w-xl text-[14px] leading-6 text-ink-soft">{brief.summary}</p>
                  <div className="mt-6 flex flex-wrap gap-1.5">{brief.referenceLabels.map((label) => <span key={label} className="rounded-full border border-hairline bg-panel px-2.5 py-1 text-[10px] text-ink-soft">{label.split(': ')[1]}</span>)}</div>
                  <h2 className="mt-8 text-[11px] font-semibold">Material palette</h2>
                  <div className="mt-3 grid grid-cols-3 gap-2">{Object.entries(brief.palette).map(([role, material]) => <div key={role} className="rounded-lg border border-hairline bg-panel p-2"><div className="aspect-[5/2] rounded-md border border-black/5" style={{ backgroundColor: material.color }} /><p className="mt-2 text-[10px] capitalize text-mute">{role}</p><p className="mt-0.5 truncate text-[11px]">{material.name}</p></div>)}</div>
                </div>
                <div className="rounded-xl border border-hairline bg-panel p-5">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-mute">Three placeable anchors</p>
                  <p className="mt-2 text-[12px] leading-5 text-ink-soft">These are from the reviewed IKEA GLB set—not catalog-only rows. Wright uses their real dimensions, prices and product links.</p>
                  <div className="mt-4 space-y-2">{anchors?.length ? anchors.map((asset) => <ProductAnchor key={asset.key} asset={asset} />) : <p className="rounded-lg bg-inset p-3 text-[11px] text-mute">No complete placeable trio is available for this catalog yet.</p>}</div>
                  {!!supporting.length && <div className="mt-4 border-t border-hairline pt-3"><p className="text-[9.5px] uppercase tracking-[0.12em] text-mute">Supporting layer</p><p className="mt-1.5 text-[10.5px] leading-4 text-ink-soft">{supporting.map((asset) => asset.name).join(' · ')}</p></div>}
                  <div className="mt-5 border-t border-hairline pt-4 text-[10px] leading-4 text-mute">{brief.provenance.note}</div>
                </div>
              </div>
              {error && <p role="alert" className="mt-5 rounded-lg border border-destructive/25 bg-red-50 px-3 py-2 text-[11px] text-destructive">{error}</p>}
              <div className="mt-8 flex flex-wrap justify-end gap-2 border-t border-hairline pt-5">
                <button onClick={() => finish(false)} className="rounded-lg border border-hairline bg-panel px-4 py-2.5 text-[12px] text-ink-soft hover:border-line hover:text-ink">Save brief only</button>
                <button onClick={() => finish(true)} disabled={(anchors?.length ?? 0) < 3 || supporting.length < 3} className="rounded-lg bg-ink px-5 py-2.5 text-[12px] font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35">Apply complete living room</button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
