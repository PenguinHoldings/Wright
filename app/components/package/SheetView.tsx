/**
 * One trade drawing as an A3 landscape sheet (420 × 297 mm): the drawing fitted to the left,
 * a legend + notes column and a title block on the right. Server-renderable, prints 1:1 as a page.
 */
import type { PointKind, Sheet } from '@wright/engine'

const W = 420
const H = 297
const MARGIN = 10
const SIDE = 92

const GLYPH: Partial<Record<PointKind, [string, 'e' | 'p' | 'a']>> = {
  light: ['L', 'e'], pendant: ['P', 'e'], spot: ['·', 'e'], wall_light: ['WL', 'e'], cove: ['C', 'e'],
  socket: ['S', 'e'], socket_counter: ['SC', 'e'], socket_appliance: ['SA', 'e'], cooker: ['CK', 'e'], shaver: ['SV', 'e'],
  switch: ['/', 'e'], data: ['D', 'e'], tv: ['TV', 'e'], panel: ['DB', 'e'], heater: ['H', 'e'], ac: ['AC', 'a'],
  wc: ['WC', 'p'], basin: ['B', 'p'], shattaf: ['SH', 'p'], shower: ['SR', 'p'], floor_drain: ['FD', 'p'], sink: ['KS', 'p'],
  dishwasher: ['DW', 'p'], washer: ['WM', 'p'],
}
const COLOR = { e: '#1c1b19', p: '#2f6a8a', a: '#3f7a4f' }

export default function SheetView({ sheet, project, sheetNo, total }: { sheet: Sheet; project: string; sheetNo: number; total: number }) {
  const { bounds } = sheet
  const bw = bounds.x1 - bounds.x0
  const bh = bounds.y1 - bounds.y0
  const areaW = W - SIDE - MARGIN * 3
  const areaH = H - MARGIN * 2
  const s = Math.min(areaW / bw, areaH / bh)
  // Plan metres → sheet millimetres (north up). Elevations use y as height (also up).
  const X = (x: number) => MARGIN + (x - bounds.x0) * s + (areaW - bw * s) / 2
  const Y = (y: number) => MARGIN + (bounds.y1 - y) * s + (areaH - bh * s) / 2
  const scaleText = `≈ 1:${Math.round(1000 / s / 5) * 5}`
  const glyphR = Math.max(1.6, Math.min(3.2, s * 0.13))
  return (
    <svg data-testid={`sheet-${sheet.kind}`} viewBox={`0 0 ${W} ${H}`} className="sheet block w-full bg-white" style={{ aspectRatio: `${W} / ${H}` }} fontFamily="IBM Plex Sans, sans-serif">
      <rect x={0.5} y={0.5} width={W - 1} height={H - 1} fill="none" stroke="#1c1b19" strokeWidth={0.5} />
      <g>
        {sheet.rects.map((r, i) => (
          <g key={`r${i}`}>
            <rect x={X(r.x)} y={Y(r.y + r.h)} width={r.w * s} height={r.h * s}
              fill={r.fill === 'tile' ? '#f3efe8' : r.fill === 'base' ? '#e9e2d6' : r.fill === 'upper' ? '#efe9df' : r.fill === 'appliance' ? '#dfe5e8' : 'white'}
              stroke="#8f8b83" strokeWidth={0.25} />
            {r.label && r.w * s > 14 && <text x={X(r.x + r.w / 2)} y={Y(r.y + r.h / 2) + 1.2} textAnchor="middle" fontSize={2.6} fill="#55524b">{r.label}</text>}
          </g>
        ))}
        {sheet.lines.map((l, i) => (
          <line key={`l${i}`} x1={X(l.from[0])} y1={Y(l.from[1])} x2={X(l.to[0])} y2={Y(l.to[1])}
            stroke={l.style === 'window' ? '#7fb3cf' : l.style === 'door' ? 'white' : l.style === 'cove' ? '#b8653f' : l.style === 'grid' ? '#e7e4de' : '#1c1b19'}
            strokeWidth={l.style === 'wall-ext' ? Math.max(1.4, 0.25 * s) : l.style === 'wall' ? Math.max(0.8, 0.12 * s) : l.style === 'cove' ? 0.5 : Math.max(1.6, 0.26 * s)}
            strokeDasharray={l.style === 'cove' ? '3 1.5' : undefined} strokeLinecap="square" />
        ))}
        {sheet.dims.map((d, i) => {
          const horizontal = Math.abs(d.from[1] - d.to[1]) < 1e-6
          const o = d.offset
          const a = horizontal ? [X(d.from[0]), Y(d.from[1] - o)] : [X(d.from[0] - o), Y(d.from[1])]
          const b = horizontal ? [X(d.to[0]), Y(d.to[1] - o)] : [X(d.to[0] - o), Y(d.to[1])]
          const mx = (a[0]! + b[0]!) / 2
          const my = (a[1]! + b[1]!) / 2
          return (
            <g key={`d${i}`} stroke="#8f8b83" strokeWidth={0.2}>
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
              <line x1={a[0]! - (horizontal ? 0 : 1)} y1={a[1]! - (horizontal ? 1 : 0)} x2={a[0]! + (horizontal ? 0 : 1)} y2={a[1]! + (horizontal ? 1 : 0)} />
              <line x1={b[0]! - (horizontal ? 0 : 1)} y1={b[1]! - (horizontal ? 1 : 0)} x2={b[0]! + (horizontal ? 0 : 1)} y2={b[1]! + (horizontal ? 1 : 0)} />
              <text x={mx} y={my - 0.8} textAnchor="middle" fontSize={2.3} fill="#55524b" stroke="none" transform={horizontal ? undefined : `rotate(-90 ${mx} ${my})`}>{d.text}</text>
            </g>
          )
        })}
        {sheet.labels.map((l, i) => {
          // On symbol sheets the room name sits above the centre point, haloed so it stays legible.
          const dy = sheet.symbols.length && sheet.kind !== 'tiling' ? -glyphR * 2.2 : 0
          return (
            <g key={`t${i}`} stroke="white" strokeWidth={0.9} paintOrder="stroke">
              <text x={X(l.at[0])} y={Y(l.at[1]) + dy} textAnchor="middle" fontSize={3} fontWeight={600} fill="#1c1b19">{l.text}</text>
              {l.sub && <text x={X(l.at[0])} y={Y(l.at[1]) + dy + 3.4} textAnchor="middle" fontSize={2.3} fill="#8f8b83">{l.sub}</text>}
            </g>
          )
        })}
        {sheet.symbols.map((p, i) => {
          const [g, t] = GLYPH[p.kind] ?? ['?', 'e']
          return (
            <g key={`s${i}`}>
              <circle cx={X(p.at[0])} cy={Y(p.at[1])} r={glyphR} fill="white" stroke={COLOR[t]} strokeWidth={0.3} />
              <text x={X(p.at[0])} y={Y(p.at[1]) + glyphR * 0.35} textAnchor="middle" fontSize={glyphR * (g.length > 1 ? 0.85 : 1.1)} fontWeight={600} fill={COLOR[t]}>{g}</text>
              {p.note && <text x={X(p.at[0]) + glyphR + 0.6} y={Y(p.at[1]) - glyphR * 0.4} fontSize={1.8} fill="#8f8b83">{p.note}</text>}
            </g>
          )
        })}
      </g>

      {/* Legend + notes */}
      <g transform={`translate(${W - SIDE - MARGIN} ${MARGIN})`}>
        <line x1={-MARGIN / 2} y1={0} x2={-MARGIN / 2} y2={H - MARGIN * 2} stroke="#e7e4de" strokeWidth={0.4} />
        <text x={0} y={5} fontSize={3.4} fontWeight={600}>{sheet.title}</text>
        {sheet.legend.length > 0 && <text x={0} y={14} fontSize={2.4} fill="#8f8b83">LEGEND</text>}
        {sheet.legend.slice(0, 22).map((l, i) => {
          const g = GLYPH[l.kind as PointKind]
          return (
            <g key={i} transform={`translate(0 ${19 + i * 6})`}>
              {g ? (
                <>
                  <circle cx={2.4} cy={-1} r={2.2} fill="white" stroke={COLOR[g[1]]} strokeWidth={0.3} />
                  <text x={2.4} y={-0.2} textAnchor="middle" fontSize={g[0].length > 1 ? 1.9 : 2.4} fontWeight={600} fill={COLOR[g[1]]}>{g[0]}</text>
                </>
              ) : <rect x={0.4} y={-3} width={4} height={4} fill={l.kind === 'tile' ? '#f3efe8' : l.kind === 'cove' ? 'none' : 'white'} stroke={l.kind === 'cove' ? '#b8653f' : '#8f8b83'} strokeWidth={0.3} strokeDasharray={l.kind === 'cove' ? '1.5 0.8' : undefined} />}
              <text x={7} y={0} fontSize={2.4}>{l.label}</text>
              <text x={SIDE - 4} y={0} fontSize={2.4} textAnchor="end" fontWeight={600}>{l.count}</text>
            </g>
          )
        })}
        <g transform={`translate(0 ${H - MARGIN * 2 - 82})`}>
          <text x={0} y={0} fontSize={2.4} fill="#8f8b83">NOTES</text>
          {sheet.notes.flatMap((n) => wrap(n, 52)).slice(0, 12).map((line, i) => <text key={i} x={0} y={5 + i * 3.6} fontSize={2.3} fill="#55524b">{line}</text>)}
        </g>
        {/* Title block */}
        <g transform={`translate(0 ${H - MARGIN * 2 - 28})`}>
          <rect x={0} y={0} width={SIDE - 2} height={28} fill="none" stroke="#1c1b19" strokeWidth={0.4} />
          <text x={3} y={7} fontSize={3.6} fontWeight={700}>Wright</text>
          <text x={3} y={13} fontSize={2.6}>{project}</text>
          <text x={3} y={19} fontSize={2.3} fill="#55524b">{sheet.title} · scale {scaleText} at A3</text>
          <text x={3} y={24.5} fontSize={2.3} fill="#55524b">Sheet {sheetNo} of {total} · engineer to certify</text>
        </g>
      </g>
    </svg>
  )
}

function wrap(text: string, n: number): string[] {
  const out: string[] = []
  let line = ''
  for (const w of text.split(' ')) {
    if ((line + ' ' + w).trim().length > n) { out.push(line.trim()); line = w } else line += ` ${w}`
  }
  if (line.trim()) out.push(line.trim())
  return out
}
