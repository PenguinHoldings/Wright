'use client'

import { useMemo, useState } from 'react'
import { nodeRegistry, useRegistryVersion } from '@pascal-app/core'
import { useEditor } from '@pascal-app/editor'
import { Box, Search } from 'lucide-react'
import ChatPanel from './chat-panel'
import { useExperiment } from './experiment-context'
import { dispatchTools } from '@/lib/wright-tools'

export { ChatPanel }

export function BuildPanel() {
  useRegistryVersion()
  const active = useEditor((state) => state.tool)
  const mode = useEditor((state) => state.mode)
  const kinds = useMemo(() => {
    const preferred = ['wall', 'door', 'window', 'slab', 'ceiling', 'zone', 'column', 'stair', 'roof', 'fence', 'shelf', 'construction-dimension', 'duct-segment', 'pipe-segment', 'hvac-equipment']
    return preferred.filter((kind) => nodeRegistry.has(kind))
  }, [])
  const activate = (kind: string) => {
    const editor = useEditor.getState()
    editor.setPhase('structure')
    editor.setStructureLayer('elements')
    editor.setCatalogCategory(null)
    editor.setMode('build')
    editor.setTool(kind as never)
  }
  return (
    <section className="h-full overflow-y-auto p-3">
      <h2 className="text-sm font-semibold">Pascal build tools</h2>
      <p className="mt-1 text-[11px] text-muted-foreground">Native parametric tools. Every edit is visible to Wright AI.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {kinds.map((kind) => {
          const definition = nodeRegistry.get(kind)
          const selected = mode === 'build' && active === kind
          return <button key={kind} onClick={() => activate(kind)} className={`rounded-xl border p-3 text-left transition ${selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-muted/30 hover:bg-muted'}`}><Box className="mb-2 h-4 w-4" /><span className="block text-xs font-medium">{definition?.presentation?.label ?? kind}</span></button>
        })}
      </div>
      <button onClick={() => { useEditor.getState().setMode('select'); useEditor.getState().setTool(null) }} className="mt-3 w-full rounded-lg border border-border px-3 py-2 text-xs hover:bg-muted">Return to select</button>
    </section>
  )
}

export function CatalogPanel() {
  const { assets, scene } = useExperiment()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const categories = useMemo(() => ['all', ...new Set(assets.map((asset) => asset.category))].slice(0, 22), [assets])
  const rows = useMemo(() => assets.filter((asset) => (category === 'all' || asset.category === category) && `${asset.name} ${asset.key}`.toLowerCase().includes(query.toLowerCase())).slice(0, 100), [assets, category, query])
  const place = (assetKey: string) => {
    const region = scene.zones[0]
    if (!region) return
    dispatchTools([{ name: 'place_object', arguments: { asset_key: assetKey, at: `region:${region.id}` } }])
  }
  return (
    <section className="flex h-full min-h-0 flex-col">
      <header className="border-b border-border p-3">
        <h2 className="text-sm font-semibold">Wright catalog</h2>
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-border px-2"><Search className="h-3.5 w-3.5 text-muted-foreground" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search real products" className="h-9 min-w-0 flex-1 bg-transparent text-xs outline-none" /></div>
        <div className="mt-2 flex gap-1 overflow-x-auto pb-1">{categories.map((value) => <button key={value} onClick={() => setCategory(value)} className={`whitespace-nowrap rounded-full border px-2 py-1 text-[10px] ${category === value ? 'border-primary bg-primary text-primary-foreground' : 'border-border'}`}>{value.replaceAll('_', ' ')}</button>)}</div>
      </header>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {rows.map((asset) => <article key={asset.key} className="rounded-xl border border-border bg-muted/20 p-3"><p className="line-clamp-2 text-xs font-medium">{asset.name}</p><p className="mt-1 text-[10px] text-muted-foreground">{asset.dimensions.width.toFixed(2)} × {asset.dimensions.depth.toFixed(2)} m{asset.retailer ? ` · ${asset.retailer}` : ''}</p><div className="mt-2 flex items-center justify-between"><span className="text-xs tabular-nums">{asset.price_egp != null ? `EGP ${asset.price_egp.toLocaleString()}` : 'Price on site'}</span><button onClick={() => place(asset.key)} className="rounded-lg bg-primary px-2.5 py-1.5 text-[10px] font-medium text-primary-foreground">Place</button></div></article>)}
        {!rows.length && <p className="p-4 text-center text-xs text-muted-foreground">No catalog matches.</p>}
      </div>
    </section>
  )
}
