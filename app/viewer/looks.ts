/**
 * What a finish or a piece's part is made of — colour, roughness, which photographed texture set —
 * with no renderer in it, so the full studio (materials.ts, Pascal) and the phone's light 3D
 * (lite/) dress a room the same way.
 */
/** Paint-like sets take the finish colour fully; photographed materials are only steered toward it. */
export const TINTABLE = new Set(['plaster', 'plastered-wall', 'beige-wall'])

/** Relief strength per set: paint only hints at its trowel marks; stone, wood and weave read. */
export const NORMAL_SCALE: Record<string, number> = { plaster: 0.12, 'plastered-wall': 0.18, 'beige-wall': 0.2 }

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function mix(hex: string, amount: number): string {
  // Blend a colour toward white; amount = share of the colour kept.
  const n = parseInt(hex.slice(1), 16)
  const ch = (shift: number) => Math.round(255 - (255 - ((n >> shift) & 255)) * amount)
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`
}

/** Scanned stone sets shown exactly as photographed (scripts/marble.mjs). */
export const PHOTO_TRUE = new Set(['veined-marble', 'dark-marble'])


export function textureBase(): string {
  const configured = process.env.NEXT_PUBLIC_TEXTURE_BASE_URL
  if (configured) return configured.replace(/\/$/, '')
  return typeof window === 'undefined' ? '' : window.location.origin
}


export const ART_LOOKS = ['sand-linen', 'quiet-luxury', 'neo-classic', 'boho', 'tonal']

export const BACKPLATES = ['compound-garden', 'compound-pool']

export interface SlotDef { id: string; finish?: string }
/** What the piece is: a mirror, and the words it's named or specified by (`cream boucle`, `honed travertine`). */
export interface SlotHint { mirror?: boolean; material?: string }

/** `relief`: borrow only the texture's surface (loops, slubs) and take the colour whole — a
 *  patterned bouclé photo would print its pattern. `photo`: show the photographed colour, only
 *  steered toward the piece's — multiplying oak by tan darkens it to walnut. */
export type SlotLook = { roughness: number; metalness?: number; opacity?: number; set?: string; tile?: number; normal?: number; glow?: number; relief?: boolean; photo?: boolean }

const FABRIC = new Set(['upholstery', 'cushions', 'fabric', 'headboard', 'linen', 'pillows', 'field', 'border'])
const METAL = new Set(['metal', 'cord', 'rod'])

/** What each kind of part is made of: fabric has weave, wood has grain, metal and mirrors reflect. */
export function slotLook(slot: SlotDef, hint: SlotHint): SlotLook {
  const named = materialLook(slot, (hint.material ?? '').toLowerCase())
  if (named) return named
  if (slot.id === 'panel') return hint.mirror ? { roughness: 0.03, metalness: 1 } : { roughness: 0.85, set: 'fabric-weave', tile: 0.6, normal: 0.3 }
  if (slot.finish === 'metal' || METAL.has(slot.id)) return { roughness: 0.3, metalness: 1 }
  if (slot.id === 'shade') return { roughness: 0.9, set: 'fabric-weave', tile: 0.25, normal: 0.3, glow: 0.35 }
  if (FABRIC.has(slot.id)) return { roughness: slot.id === 'linen' || slot.id === 'pillows' ? 0.95 : 0.88, set: 'fabric-weave', tile: slot.id === 'field' || slot.id === 'border' ? 0.5 : 0.3, normal: 0.7 }
  if (slot.finish === 'wood' || slot.id === 'body' || slot.id === 'trunk') return { roughness: 0.52, set: 'wood-grain', tile: 1.2, normal: 0.35 }
  if (slot.id === 'glass') return { roughness: 0.08, metalness: 0.6 }
  // A television that is off: black and smooth, but not a mirror of the sky.
  if (slot.id === 'screen') return { roughness: 0.3 }
  if (slot.id === 'glazing') return { roughness: 0.02, opacity: 0.16 }
  if (slot.id === 'ceramic') return { roughness: 0.1 }
  if (slot.id === 'fronts') return { roughness: 0.38 }
  if (slot.id === 'top') return { roughness: 0.28 }
  if (slot.id === 'pot' || slot.id === 'vase') return { roughness: 0.32 }
  if (slot.id === 'base' || slot.id === 'plinth') return { roughness: 0.4, metalness: 0.3 }
  if (slot.id === 'leaves' || slot.id === 'leaves_light' || slot.id === 'fronds' || slot.id === 'stems') return { roughness: 0.55 }
  if (slot.id === 'soil') return { roughness: 1 }
  return { roughness: 0.8 }
}

/**
 * The material a piece is named for, on the parts it applies to: a bouclé sofa's upholstery has
 * bouclé's loops, a travertine table's top and base are stone, an oak table's body has oak grain.
 */
function materialLook(slot: SlotDef, words: string): SlotLook | null {
  if (!words || slot.finish === 'metal' || METAL.has(slot.id) || slot.id === 'glass' || slot.id === 'glazing') return null
  if (FABRIC.has(slot.id)) {
    // A hand-knotted rug shows its whole design across about 3 m.
    if ((slot.id === 'field' || slot.id === 'border') && /persian|oriental|kilim|tabriz|kashan|vintage|patterned|heriz|medallion|isfahan|traditional/.test(words)) return { roughness: 0.95, set: 'persian-rug', tile: 3, normal: 0.6, photo: true }
    if (/rattan|cane|wicker|woven|rush/.test(words)) return { roughness: 0.7, set: 'cane', tile: 0.12, normal: 1, photo: true }
    if (/jacquard|damask|brocade|patterned|printed|ikat/.test(words)) return { roughness: 0.85, set: 'jacquard', tile: 0.3, normal: 0.6, photo: true }
    if (/boucl/.test(words)) return { roughness: 0.95, set: 'boucle', tile: 0.22, normal: 1.2, relief: true }
    // The velvet and leather scans are dyed (red velour, tan hide): borrow only their surface.
    if (/velvet|velour/.test(words)) return { roughness: 0.62, set: 'velvet', tile: 0.4, normal: 0.6, relief: true }
    if (/leather/.test(words)) return { roughness: 0.5, set: 'leather', tile: 0.5, normal: 0.6, relief: true }
    if (/linen/.test(words)) return { roughness: 0.95, set: 'linen', tile: 0.35, normal: 0.8, relief: true }
    return null
  }
  if (/travertin|limestone/.test(words)) return { roughness: 0.6, set: 'travertine', tile: 1.6, normal: 0.8, photo: true }
  if (/walnut/.test(words) && ['top', 'body', 'base', 'fronts', 'legs', 'frame', 'plinth'].includes(slot.id)) return { roughness: 0.45, set: 'walnut', tile: 1, normal: 0.4, photo: true }
  if (/\boak\b/.test(words) &&['top', 'body', 'base', 'fronts', 'legs', 'frame', 'plinth'].includes(slot.id)) return { roughness: 0.55, set: 'oak', tile: 1, normal: 0.4, photo: true }
  return null
}
