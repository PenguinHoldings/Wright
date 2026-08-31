'use client'

import { useMemo, useState } from 'react'
import { nodeRegistry, useRegistryVersion } from '@pascal-app/core'
import { useEditor } from '@pascal-app/editor'
import { Box, Search } from 'lucide-react'
import { useExperiment } from './experiment-context'
import { dispatchTools } from '@/lib/wright-tools'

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
    <section className="h-full overflow-y-auto bg-ground p-3 text-ink">
      <h2 className="text-[13px] font-semibold">Build tools</h2>
      <p className="mt-1 text-[11px] leading-4 text-mute">Add native parametric elements. Wright reads the same model.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {kinds.map((kind) => {
          const definition = nodeRegistry.get(kind)
          const selected = mode === 'build' && active === kind
          return <button key={kind} onClick={() => activate(kind)} aria-pressed={selected} className={`rounded-lg border p-3 text-left transition-colors ${selected ? 'border-ink bg-ink text-white' : 'border-hairline bg-panel text-ink-soft hover:border-line hover:text-ink'}`}><Box className="mb-2 h-3.5 w-3.5" strokeWidth={1.7} /><span className="block text-[11.5px] font-medium">{definition?.presentation?.label ?? kind}</span></button>
        })}
      </div>
      <button onClick={() => { useEditor.getState().setMode('select'); useEditor.getState().setTool(null) }} className="mt-3 w-full rounded-lg border border-hairline bg-panel px-3 py-2 text-[11.5px] text-ink-soft hover:border-line hover:text-ink">Return to select</button>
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
    <section className="flex h-full min-h-0 flex-col bg-ground text-ink">
      <header className="border-b border-hairline p-3">
        <h2 className="text-[13px] font-semibold">Catalog</h2>
        <p className="mt-1 text-[11px] leading-4 text-mute">{assets.length} placement-ready products with reviewed 3D assets. Browse-only price rows are not silently placed.</p>
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-hairline bg-panel px-2 focus-within:border-line"><Search className="h-3.5 w-3.5 text-mute" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products" aria-label="Search catalog" className="h-9 min-w-0 flex-1 bg-transparent text-[12px] outline-none" /></div>
        <div className="mt-2 flex gap-1 overflow-x-auto pb-1">{categories.map((value) => <button key={value} onClick={() => setCategory(value)} aria-pressed={category === value} className={`whitespace-nowrap rounded-md border px-2 py-1 text-[10px] transition-colors ${category === value ? 'border-ink bg-ink text-white' : 'border-hairline bg-panel text-mute hover:text-ink'}`}>{value.replaceAll('_', ' ')}</button>)}</div>
      </header>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {rows.map((asset) => <article key={asset.key} className="rounded-lg border border-hairline bg-panel p-3"><p className="line-clamp-2 text-[12px] font-medium">{asset.name}</p><p className="mt-1 font-data text-[9.5px] text-mute">{asset.dimensions.width.toFixed(2)} × {asset.dimensions.depth.toFixed(2)} m{asset.retailer ? ` · ${asset.retailer}` : ''}</p><div className="mt-2 flex items-center justify-between gap-2"><span className="font-data text-[10.5px] text-ink-soft">{asset.price_egp != null ? `EGP ${asset.price_egp.toLocaleString()}` : 'Price on site'}</span><button onClick={() => place(asset.key)} className="rounded-md bg-ink px-2.5 py-1.5 text-[10px] font-medium text-white hover:opacity-85">Place</button></div></article>)}
        {!rows.length && <div className="rounded-lg border border-dashed border-line px-3 py-8 text-center"><p className="text-[12px] text-ink-soft">No products found</p><p className="mt-1 text-[10.5px] text-mute">Try a broader name or another category.</p></div>}
      </div>
    </section>
  )
}
