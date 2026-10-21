import { ImageResponse } from 'next/og'
import { bookFor, findUnit } from '@/lib/units'
import { unitTotals } from '@wright/engine'

export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const alt = 'A priced finishing plan on Wright'

/** The link preview: the unit's drawing, its name, and what finishing it costs at each tier. */
export default async function OG({ params }: { params: Promise<{ compound: string; unit: string }> }) {
  const { compound, unit } = await params
  const ref = findUnit(compound, unit)
  if (!ref) return new ImageResponse(<div style={{ display: 'flex', width: '100%', height: '100%', background: '#fff' }} />, size)
  const book = bookFor(ref.planId, 'comfort')
  const rooms = book.outline
  const xs = rooms.flatMap((r) => [r.x, r.x + r.w]), ys = rooms.flatMap((r) => [r.y, r.y + r.h])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const k = Math.min(460 / (x1 - x0), 460 / (y1 - y0))
  const tiers = (['essential', 'comfort', 'premium'] as const).map((t) => [t, unitTotals(bookFor(ref.planId, t)).total] as const)
  const egp = (n: number) => `EGP ${Math.round(n).toLocaleString('en-US')}`
  return new ImageResponse(
    <div style={{ display: 'flex', width: '100%', height: '100%', background: '#ffffff', padding: 64, fontFamily: 'sans-serif', color: '#222' }}>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, paddingRight: 40 }}>
        <div style={{ fontSize: 30, fontWeight: 700 }}>Wright</div>
        <div style={{ fontSize: 26, color: '#6a6a6a', marginTop: 48 }}>{ref.c.name.en}</div>
        <div style={{ fontSize: 50, fontWeight: 700, marginTop: 8, lineHeight: 1.1 }}>{ref.u.name.en}</div>
        <div style={{ fontSize: 26, color: '#6a6a6a', marginTop: 20 }}>Every decision priced from real Egyptian stores</div>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 36, gap: 10 }}>
          {tiers.map(([t, n]) => (
            <div key={t} style={{ display: 'flex', fontSize: 28 }}><span style={{ width: 200, color: '#6a6a6a', textTransform: 'capitalize' }}>{t}</span><span style={{ fontWeight: 700 }}>{egp(n)}</span></div>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', width: 500, height: 500, background: '#f7f7f7', borderRadius: 28, alignItems: 'center', justifyContent: 'center' }}>
        <svg width={(x1 - x0) * k} height={(y1 - y0) * k} viewBox={`0 0 ${(x1 - x0) * k} ${(y1 - y0) * k}`}>
          {rooms.map((r) => <rect key={r.id} x={(r.x - x0) * k} y={(y1 - r.y - r.h) * k} width={r.w * k} height={r.h * k} fill="#fff" stroke="#222" strokeWidth={3} />)}
        </svg>
      </div>
    </div>,
    size,
  )
}
