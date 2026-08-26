import { writeFileSync, mkdirSync } from 'node:fs'
import sharp from 'sharp'

// ── Guggenheim spiral ramp ──────────────────────────────────────────────
// Frank Lloyd Wright's rotunda, abstracted to a single coiling ramp. Centered
// at (50,50) in a 100-box, radius 41, 2.6 turns coiling clockwise (like the photo).
function spiralPath({ R = 41, turns = 2.6, inner = 0.10, steps = 560, cx = 50, cy = 50, rot = -Math.PI / 2 }) {
  const th1 = turns * 2 * Math.PI, th0 = inner * 2 * Math.PI
  let d = ''
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const th = th0 + t * (th1 - th0)
    const r = R * (th / th1)
    const a = th + rot
    const x = cx + r * Math.cos(a)
    const y = cy - r * Math.sin(a)
    d += (i === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2) + ' '
  }
  return d.trim()
}

const INK = '#1B1A17', GROUND = '#FAFAF8'
const D = spiralPath({})
const SW = 10.5 // stroke width in the 100-box

// Bare mark (spiral only), given a color + optional transform on the spiral group.
const mark = (color, { scale = 1 } = {}) => {
  const tf = scale === 1 ? '' : ` transform="translate(50 50) scale(${scale}) translate(-50 -50)"`
  return `<path d="${D}" fill="none" stroke="${color}" stroke-width="${SW}" stroke-linecap="round" stroke-linejoin="round"${tf}/>`
}

// 1 ── Full lockup: mark + WRIGHT wordmark (IBM Plex Sans, Wright's voice). Ink on transparent.
const lockup = (ink, ground) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 468 120" fill="none">
  <g transform="translate(10 10)">${mark(ink)}</g>
  <text x="140" y="61" font-family="'IBM Plex Sans','Segoe UI',system-ui,sans-serif" font-size="72" font-weight="600" letter-spacing="1.5" fill="${ink}" dominant-baseline="middle">WRIGHT</text>
</svg>\n`

// 2 ── App tile: rounded ink square + off-white spiral. Reads on any browser chrome, crops
//      cleanly to a circle for Google. Spiral scaled in with margin.
const tile = (bg, fg, { rx = 22 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none">
  <rect width="100" height="100" rx="${rx}" fill="${bg}"/>
  ${mark(fg, { scale: 0.78 })}
</svg>\n`

mkdirSync('public/brand', { recursive: true })

// General-use lockups (light bg + dark bg)
writeFileSync('public/brand/wright-logo.svg', lockup(INK, GROUND))
writeFileSync('public/brand/wright-logo-inverse.svg', lockup(GROUND, INK))
// Bare mark
writeFileSync('public/brand/wright-mark.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none">${mark(INK)}</svg>\n`)

// Favicon: ink tile + off-white spiral (replaces the leftover Cursor mark)
writeFileSync('public/favicon.svg', tile(INK, GROUND))

// Google auth logo: 512×512 PNG. Google crops to a circle on the consent screen, so a
// full-bleed ink tile + centered spiral survives the crop. Slightly larger rx for softness.
const googleSvg = tile(INK, GROUND, { rx: 20 })
writeFileSync('public/brand/wright-google-logo.svg', googleSvg)
await sharp(Buffer.from(googleSvg)).resize(512, 512).png().toFile('public/brand/wright-google-logo.png')
// Also a 180px maskable-style PNG for Apple touch icon
await sharp(Buffer.from(googleSvg)).resize(180, 180).png().toFile('public/apple-touch-icon.png')
// And a 32px favicon PNG fallback
await sharp(Buffer.from(tile(INK, GROUND, { rx: 7 }))).resize(32, 32).png().toFile('public/favicon-32.png')

console.log('wrote: wright-logo.svg, wright-logo-inverse.svg, wright-mark.svg, favicon.svg, wright-google-logo.png (512), apple-touch-icon.png (180), favicon-32.png')
