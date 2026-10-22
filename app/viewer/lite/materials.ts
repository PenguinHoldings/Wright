/**
 * Materials for the phone's light 3D: plain three.js standard materials, dressed by the same rules
 * as the full studio (viewer/looks.ts). One material per distinct finish, shared by every mesh that
 * uses it; colour photographs only (no normal or roughness maps), which is most of the look at a
 * fraction of the start-up.
 */
import type { MaterialSpec } from '@wright/engine'
import { CanvasTexture, Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, type Material, type Texture } from 'three'
import { ART_LOOKS, BACKPLATES, mix, PHOTO_TRUE, slotLook, TINTABLE, textureBase, type SlotDef, type SlotHint } from '../looks'

export interface LiteMaterials {
  forSpec: (spec: MaterialSpec) => Material
  forSlot: (slot: SlotDef, hex: string, hint?: SlotHint) => Material
  art: (look: string, width: number, height: number) => Material | null
  backplate: (plate: number, width: number, height: number) => Material
  /** A tiled floor: the tile's colour with its grout lines, at the tile's real size. */
  tiled: (spec: MaterialSpec, tile: { w: number; h: number }) => Material
  /** Sheer fabric: light comes through. */
  sheer: (hex: string) => Material
  /** A lit surface (a downlight's lens, a cove's LED line). */
  glow: (hex: string) => Material
  facade: Material
  dispose: () => void
}

/** `onLoad` is called when a texture arrives, so a stage that renders on demand draws again. */
export function liteMaterials(onLoad: () => void): LiteMaterials {
  const base = textureBase()
  const loader = new TextureLoader()
  loader.setCrossOrigin('anonymous')
  const images = new Map<string, Texture>()
  const made = new Map<string, Material>()
  const textures: Texture[] = []

  /** A texture repeated `rx` × `ry` times per metre (geometry UVs are in metres). */
  const texture = (url: string, rx: number, ry: number, flipY = false): Texture => {
    let source = images.get(url)
    if (!source) {
      source = loader.load(url, () => onLoad())
      source.colorSpace = SRGBColorSpace
      images.set(url, source)
    }
    const t = source.clone()
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(rx, ry)
    t.flipY = flipY
    t.anisotropy = 4
    t.needsUpdate = true
    textures.push(t)
    return t
  }
  const once = <M extends Material>(key: string, make: () => M): M => {
    const hit = made.get(key)
    if (hit) return hit as M
    const m = make()
    made.set(key, m)
    return m
  }

  const forSpec = (spec: MaterialSpec): Material => {
    const color = spec.color.toLowerCase()
    const tex = spec.texture
    const key = `spec:${tex ?? ''}:${color}:${spec.roughness}:${spec.metalness ?? 0}:${spec.tile ?? ''}`
    return once(key, () => {
      // Paint takes the finish colour whole; photographed stone keeps its own; the rest is steered.
      const tint = !tex ? color : TINTABLE.has(tex) ? color : PHOTO_TRUE.has(tex) ? '#ffffff' : mix(color, 0.45)
      const repeat = 1 / (spec.tile ?? 1.2)
      return new MeshStandardMaterial({
        color: new Color(tint), roughness: spec.roughness, metalness: spec.metalness ?? 0,
        map: tex && !TINTABLE.has(tex) ? texture(`${base}/textures/${tex}/diff.webp`, repeat, repeat) : null,
      })
    })
  }

  const forSlot = (slot: SlotDef, hex: string, hint: SlotHint = {}): Material => {
    const look = slotLook(slot, hint)
    const color = look.photo ? mix(hex.toLowerCase(), 0.3) : hex.toLowerCase()
    // Relief-only sets (bouclé, velvet, leather) lend only their surface, which this light 3D leaves out.
    const set = look.set && !look.relief ? look.set : null
    const key = `slot:${set ?? ''}:${color}:${look.roughness}:${look.metalness ?? 0}:${look.tile ?? 1}:${look.glow ?? ''}:${look.opacity ?? ''}`
    return once(key, () => {
      const repeat = 1 / (look.tile ?? 1)
      return new MeshStandardMaterial({
        color: new Color(color), roughness: look.roughness, metalness: look.metalness ?? 0,
        map: set ? texture(`${base}/textures/${set}/diff.webp`, repeat, repeat) : null,
        // Lampshades glow faintly, as lit fabric does; shower glass is see-through on both faces.
        emissive: new Color(look.glow ? '#ffc98a' : '#000000'), emissiveIntensity: look.glow ?? 1,
        transparent: !!look.opacity, opacity: look.opacity ?? 1, side: look.opacity ? DoubleSide : undefined,
      })
    })
  }

  const art = (look: string, width: number, height: number): Material | null => {
    if (!ART_LOOKS.includes(look)) return null
    const name = `${look}-${width >= height ? 'l' : 'p'}`
    // The panel's UVs are centred and the print is rolled by half: one print per canvas.
    return once(`art:${name}:${width.toFixed(2)}x${height.toFixed(2)}`, () => new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, map: texture(`${base}/art/${name}.webp`, 1 / width, 1 / height, true) }))
  }

  const backplate = (plate: number, width: number, height: number): Material => {
    const name = BACKPLATES[plate % BACKPLATES.length]!
    // Unlit: the photograph is its own light, so the view reads as daylight whatever the sun does.
    return once(`plate:${name}:${width}x${height}`, () => {
      const m = new MeshBasicMaterial({ map: texture(`${base}/backplates/${name}.webp`, 1 / width, 1 / height, true) })
      m.color.setScalar(1.15)
      return m
    })
  }

  // One tile drawn white with a grout line on two edges; the material's colour tints it.
  let grout: HTMLCanvasElement | null = null
  const tiled = (spec: MaterialSpec, tile: { w: number; h: number }): Material =>
    once(`tiled:${spec.color}:${spec.roughness}:${tile.w}x${tile.h}`, () => {
      if (!grout) {
        grout = document.createElement('canvas')
        grout.width = grout.height = 256
        const c = grout.getContext('2d')!
        c.fillStyle = '#ffffff'
        c.fillRect(0, 0, 256, 256)
        c.fillStyle = '#b9b3aa'
        c.fillRect(0, 0, 256, 2)
        c.fillRect(0, 0, 2, 256)
      }
      const t = new CanvasTexture(grout)
      t.colorSpace = SRGBColorSpace
      t.wrapS = t.wrapT = RepeatWrapping
      t.repeat.set(1 / tile.w, 1 / tile.h)
      t.anisotropy = 4
      textures.push(t)
      return new MeshStandardMaterial({ color: new Color(spec.color.toLowerCase()), roughness: spec.roughness, metalness: 0, map: t })
    })
  const sheer = (hex: string): Material =>
    once(`sheer:${hex}`, () => new MeshStandardMaterial({ color: new Color(hex.toLowerCase()), roughness: 0.9, transparent: true, opacity: 0.55, side: DoubleSide, depthWrite: false }))
  const glow = (hex: string): Material => once(`glow:${hex}`, () => new MeshBasicMaterial({ color: new Color(hex) }))

  const facade = new MeshStandardMaterial({ color: '#e6e1d8', roughness: 0.9 })

  return {
    forSpec, forSlot, art, backplate, tiled, sheer, glow, facade,
    dispose: () => {
      for (const m of made.values()) m.dispose()
      facade.dispose()
      for (const t of textures) t.dispose()
      for (const t of images.values()) t.dispose()
    },
  }
}
