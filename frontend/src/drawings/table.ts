/**
 * Schedule tables and note blocks — the data half of a drawing sheet.
 *
 * A drawing without schedules is a picture; a drawing WITH them is a contract document.
 * The schedule is also where Wright's real advantage shows up on paper: the furniture
 * schedule carries the actual retailer and the actual scraped price per line, so the sheet
 * a contractor prices against and the Bill the buyer pays are the same numbers.
 */
const INK = '#1B1A17'
const HAIRLINE = '#C9C5BE'
const MUTE = '#8A867E'
const HEAD_FILL = '#F1F0EC'

const n = (v: number): string => v.toFixed(1)

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export interface Column {
  /** Header text. */
  label: string
  /** Column width in SVG units. */
  width: number
  /** Right-align the cell (numbers, money). */
  align?: 'left' | 'right'
  /** Render in the mono face — measured values only, per the house rule. */
  mono?: boolean
}

export interface TableSpec {
  title: string
  columns: Column[]
  rows: string[][]
  x: number
  y: number
  /** Optional footer row, e.g. a total. */
  footer?: string[]
}

const ROW_H = 15
const HEAD_H = 17
const TITLE_H = 20

export function tableHeight(rowCount: number, hasFooter: boolean): number {
  return TITLE_H + HEAD_H + rowCount * ROW_H + (hasFooter ? ROW_H : 0)
}

/** Truncate to fit a column. Character-width estimation alone is not safe — Plex Sans varies
 *  enough that long IKEA names ("PAX / FORSAND Corner wardrobe 111/88x201 cm") still bled
 *  into the next column — so callers also wrap cells in a clip path. This keeps the ellipsis
 *  meaningful rather than letting the clip cut mid-glyph. */
function fit(s: string, width: number, fontSize: number): string {
  const max = Math.max(1, Math.floor((width - 10) / (fontSize * 0.56)))
  return s.length <= max ? s : `${s.slice(0, Math.max(1, max - 1))}…`
}

let clipSeq = 0

export function renderTable(spec: TableSpec): string {
  const { title, columns, rows, x, y, footer } = spec
  const w = columns.reduce((s, c) => s + c.width, 0)
  const parts: string[] = []

  parts.push(
    `<text x="${n(x)}" y="${n(y + 12)}" font-family="IBM Plex Sans, sans-serif" font-size="9" font-weight="600" fill="${MUTE}" letter-spacing="1">${esc(title.toUpperCase())}</text>`,
  )

  const top = y + TITLE_H
  const bodyH = HEAD_H + rows.length * ROW_H + (footer ? ROW_H : 0)
  parts.push(`<rect x="${n(x)}" y="${n(top)}" width="${n(w)}" height="${n(bodyH)}" fill="#FFFFFF" stroke="${INK}" stroke-width="0.9"/>`)
  parts.push(`<rect x="${n(x)}" y="${n(top)}" width="${n(w)}" height="${n(HEAD_H)}" fill="${HEAD_FILL}" stroke="${INK}" stroke-width="0.9"/>`)

  // Header labels.
  let cx = x
  for (const col of columns) {
    const tx = col.align === 'right' ? cx + col.width - 5 : cx + 5
    parts.push(
      `<text x="${n(tx)}" y="${n(top + 11.5)}" text-anchor="${col.align === 'right' ? 'end' : 'start'}" font-family="IBM Plex Sans, sans-serif" font-size="7.5" font-weight="600" fill="${INK}" letter-spacing="0.5">${esc(col.label.toUpperCase())}</text>`,
    )
    cx += col.width
  }

  // Column rules.
  cx = x
  for (const col of columns.slice(0, -1)) {
    cx += col.width
    parts.push(`<line x1="${n(cx)}" y1="${n(top)}" x2="${n(cx)}" y2="${n(top + bodyH)}" stroke="${HAIRLINE}" stroke-width="0.6"/>`)
  }

  // Rows.
  rows.forEach((row, i) => {
    const ry = top + HEAD_H + i * ROW_H
    if (i > 0) {
      parts.push(`<line x1="${n(x)}" y1="${n(ry)}" x2="${n(x + w)}" y2="${n(ry)}" stroke="${HAIRLINE}" stroke-width="0.5"/>`)
    }
    let px = x
    columns.forEach((col, ci) => {
      const raw = row[ci] ?? ''
      const size = 8
      const tx = col.align === 'right' ? px + col.width - 5 : px + 5
      const family = col.mono ? 'IBM Plex Mono, monospace' : 'IBM Plex Sans, sans-serif'
      const clip = `tclip${clipSeq++}`
      parts.push(
        `<clipPath id="${clip}"><rect x="${n(px)}" y="${n(ry)}" width="${n(col.width)}" height="${n(ROW_H)}"/></clipPath>
         <text x="${n(tx)}" y="${n(ry + 10.5)}" clip-path="url(#${clip})" text-anchor="${col.align === 'right' ? 'end' : 'start'}" font-family="${family}" font-size="${size}" fill="${INK}">${esc(fit(raw, col.width, size))}</text>`,
      )
      px += col.width
    })
  })

  if (footer) {
    const fy = top + HEAD_H + rows.length * ROW_H
    parts.push(`<line x1="${n(x)}" y1="${n(fy)}" x2="${n(x + w)}" y2="${n(fy)}" stroke="${INK}" stroke-width="0.9"/>`)
    let px = x
    columns.forEach((col, ci) => {
      const raw = footer[ci] ?? ''
      if (raw) {
        const tx = col.align === 'right' ? px + col.width - 5 : px + 5
        const family = col.mono ? 'IBM Plex Mono, monospace' : 'IBM Plex Sans, sans-serif'
        parts.push(
          `<text x="${n(tx)}" y="${n(fy + 10.5)}" text-anchor="${col.align === 'right' ? 'end' : 'start'}" font-family="${family}" font-size="8" font-weight="600" fill="${INK}">${esc(fit(raw, col.width, 8))}</text>`,
        )
      }
      px += col.width
    })
  }

  return parts.join('\n')
}

/** Numbered general notes — every real sheet carries them, and they are where the scope
 *  boundaries and the certification caveats live. */
export function notesBlock(title: string, notes: string[], x: number, y: number, width: number): string {
  const parts: string[] = [
    `<text x="${n(x)}" y="${n(y + 12)}" font-family="IBM Plex Sans, sans-serif" font-size="9" font-weight="600" fill="${MUTE}" letter-spacing="1">${esc(title.toUpperCase())}</text>`,
  ]
  let cy = y + 26
  notes.forEach((note, i) => {
    const lines = wrap(note, Math.floor((width - 14) / 4.35))
    parts.push(`<text x="${n(x)}" y="${n(cy)}" font-family="IBM Plex Mono, monospace" font-size="7" fill="${MUTE}">${i + 1}.</text>`)
    lines.forEach((ln, li) => {
      parts.push(`<text x="${n(x + 14)}" y="${n(cy + li * 9)}" font-family="IBM Plex Sans, sans-serif" font-size="7" fill="${INK}">${esc(ln)}</text>`)
    })
    cy += lines.length * 9 + 5
  })
  return parts.join('\n')
}

export function notesHeight(notes: string[], width: number): number {
  const per = Math.floor((width - 14) / 4.35)
  return 26 + notes.reduce((s, note) => s + wrap(note, per).length * 9 + 5, 0)
}

function wrap(s: string, chars: number): string[] {
  const out: string[] = []
  let line = ''
  for (const word of s.split(' ')) {
    if (line && (line + ' ' + word).length > chars) { out.push(line); line = word }
    else line = line ? `${line} ${word}` : word
  }
  if (line) out.push(line)
  return out
}
