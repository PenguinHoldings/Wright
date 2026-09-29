/**
 * The room from above, as a designer's dimensioned plan: walls with their lengths, doors with
 * their swing, windows, a 50 cm grid, every piece as its footprint with its front edge drawn heavy
 * and its id written in, problems in red. The agent looks at this next to the camera view.
 */
import { box, check, front, WALLS, wallLength, type RoomWorld } from './room'

export function planSvg(world: RoomWorld, px = 90, styling: { id: string; kind: string; at: [number, number] }[] = []): string {
  const { room } = world
  const pad = 50
  const W = room.w * px + pad * 2, H = room.h * px + pad * 2
  // Plan y grows north; SVG y grows down.
  const X = (x: number) => pad + (x - room.x) * px
  const Y = (y: number) => pad + (room.y + room.h - y) * px
  const bad = new Set(check(world).filter((p) => p.severity === 'error' && p.piece).map((p) => p.piece!))
  const out: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Arial, sans-serif">`, `<rect width="${W}" height="${H}" fill="#fbfaf6"/>`]
  for (let gx = 0; gx <= room.w + 1e-6; gx += 0.5) out.push(`<line x1="${X(room.x + gx)}" y1="${Y(room.y)}" x2="${X(room.x + gx)}" y2="${Y(room.y + room.h)}" stroke="#dfe7ee" stroke-width="1"/>`)
  for (let gy = 0; gy <= room.h + 1e-6; gy += 0.5) out.push(`<line x1="${X(room.x)}" y1="${Y(room.y + gy)}" x2="${X(room.x + room.w)}" y2="${Y(room.y + gy)}" stroke="#dfe7ee" stroke-width="1"/>`)
  out.push(`<rect x="${X(room.x)}" y="${Y(room.y + room.h)}" width="${room.w * px}" height="${room.h * px}" fill="none" stroke="#25272a" stroke-width="6"/>`)
  // Wall labels and lengths.
  const lab = (x: number, y: number, t: string, rot = 0) => out.push(`<text x="${x}" y="${y}" font-size="15" fill="#25272a" text-anchor="middle" transform="rotate(${rot} ${x} ${y})">${t}</text>`)
  lab(X(room.x + room.w / 2), Y(room.y + room.h) - 16, `N wall · ${wallLength(room, 'N').toFixed(2)} m`)
  lab(X(room.x + room.w / 2), Y(room.y) + 30, `S wall · ${wallLength(room, 'S').toFixed(2)} m`)
  lab(X(room.x) - 22, Y(room.y + room.h / 2), `W · ${room.h.toFixed(2)} m`, -90)
  lab(X(room.x + room.w) + 22, Y(room.y + room.h / 2), `E · ${room.h.toFixed(2)} m`, 90)
  for (const o of world.openings) {
    const along = (t: number): [number, number] => o.wall === 'S' ? [X(room.x + t), Y(room.y)] : o.wall === 'N' ? [X(room.x + t), Y(room.y + room.h)] : o.wall === 'W' ? [X(room.x), Y(room.y + t)] : [X(room.x + room.w), Y(room.y + t)]
    const [a, b] = [along(o.from), along(o.to)]
    out.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${o.kind === 'window' ? '#7fb2e0' : '#fbfaf6'}" stroke-width="8"/>`)
    if (o.kind === 'window') out.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#25272a" stroke-width="1.5"/>`)
    for (const s of o.swing) out.push(`<rect x="${X(s.x0)}" y="${Y(s.y1)}" width="${(s.x1 - s.x0) * px}" height="${(s.y1 - s.y0) * px}" fill="#f3d9c9" fill-opacity="0.55" stroke="#c98b6b" stroke-dasharray="4 3"/>`)
    lab((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + (o.wall === 'S' ? 16 : o.wall === 'N' ? -8 : 0), o.kind === 'door' ? (o.swing.length ? 'door' : 'arch') : 'window')
  }
  // Rugs first, then floor pieces, then hung pieces.
  const order = [...world.pieces].sort((p, q) => (p.slot === 'rug' ? -1 : 0) - (q.slot === 'rug' ? -1 : 0) || (p.elevation > 0.3 ? 1 : 0) - (q.elevation > 0.3 ? 1 : 0))
  for (const p of order) {
    const b = box(p)
    const hung = p.elevation > 0.3
    const fill = p.slot === 'rug' ? '#efe3cf' : hung ? 'none' : '#d9cdb8'
    const stroke = bad.has(p.id) ? '#d23b2b' : '#5b4a36'
    // data-piece lets the review studio pin a markup to a piece by clicking it.
    out.push(`<rect data-piece="${p.id}" x="${X(b.x0)}" y="${Y(b.y1)}" width="${(b.x1 - b.x0) * px}" height="${(b.y1 - b.y0) * px}" fill="${fill}" fill-opacity="${p.slot === 'rug' ? 0.8 : 0.9}" stroke="${stroke}" stroke-width="${bad.has(p.id) ? 3 : 1.5}" ${hung ? 'stroke-dasharray="5 4"' : ''}/>`)
    // Front edge: heavy line on the side the piece faces.
    const f = front(p.rot)
    if (!hung && p.slot !== 'rug' && Math.abs(f[0]) + Math.abs(f[1]) > 0.99 && (Math.abs(f[0]) < 0.01 || Math.abs(f[1]) < 0.01)) {
      const [x0, x1, y0, y1] = [X(b.x0), X(b.x1), Y(b.y1), Y(b.y0)]
      const seg = f[1] > 0.5 ? [x0, y0, x1, y0] : f[1] < -0.5 ? [x0, y1, x1, y1] : f[0] > 0.5 ? [x1, y0, x1, y1] : [x0, y0, x0, y1]
      out.push(`<line x1="${seg[0]}" y1="${seg[1]}" x2="${seg[2]}" y2="${seg[3]}" stroke="${stroke}" stroke-width="4"/>`)
    }
    out.push(`<text data-piece="${p.id}" x="${X(p.at[0])}" y="${Y(p.at[1]) + 5}" font-size="13" font-weight="bold" fill="${bad.has(p.id) ? '#d23b2b' : '#25272a'}" text-anchor="middle">${p.id}</text>`)
  }
  for (const st of styling) {
    const r = st.kind === 'floor_plant' ? 0.3 * px : 0.12 * px
    out.push(`<circle data-piece="${st.id}" cx="${X(st.at[0])}" cy="${Y(st.at[1])}" r="${r}" fill="${st.kind.includes('plant') ? '#8fa77a' : '#cdb89a'}" fill-opacity="0.85" stroke="#4f6440" stroke-width="1.2"/>`)
    out.push(`<text x="${X(st.at[0])}" y="${Y(st.at[1]) + 4}" font-size="10" fill="#25272a" text-anchor="middle">${st.id}</text>`)
  }
  out.push(`<text x="${pad}" y="${H - 12}" font-size="12" fill="#707377">Grid 50 cm · heavy edge = the front of a piece · dashed = hung on a wall/ceiling · red = problem</text>`)
  // Compass.
  out.push(`<text x="${W - 22}" y="28" font-size="16" font-weight="bold" fill="#25272a" text-anchor="middle">N↑</text>`)
  void WALLS
  out.push('</svg>')
  return out.join('')
}
