/**
 * Lamps that actually light the room.
 *
 * The catalogue carries 32 lamps — floor lamps, table lamps, pendants — and until now every
 * one of them was furniture-shaped geometry and nothing else. The only lights in the scene
 * were the sun and a rect-light per window, so placing a floor lamp beside a reading chair
 * changed the bill and changed nothing you could see. "Add a lamp there" was cosmetic advice.
 *
 * Each lamp item now carries a point light at its own bulb height, warm, with a fall-off that
 * reaches across a seating group and no further. They stay lit in daylight — dimly — because a
 * lamp that only works after dark reads as broken when someone places one at midday; the
 * ambient level scales them instead.
 */
import { useScene } from '../scene/store'
import { getAsset } from '../scene/asset-catalog'
import type { ItemNode } from '../scene/types'

/** Categories whose pieces emit. Kept explicit — a "lamp" in the catalogue is always a light,
 *  but a mirror or a plant never is, and matching on the name would catch "lamp table". */
const EMITTING = new Set(['lamp', 'floor_lamps'])

/** Warm tungsten. Cooler than a candle, warmer than daylight — what a domestic bulb reads as. */
const LAMP_COLOR = '#ffd9a8'

/** How high the bulb sits within the piece, as a fraction of its height. A floor lamp throws
 *  from near its top; a table lamp's shade sits a little below its own. */
const BULB = 0.82

/**
 * Brighter at night, present but quiet by day. A lamp contributes almost nothing against
 * midday sun in reality, and killing it entirely makes the tool feel broken.
 */
const BY_PRESET: Record<string, number> = {
  golden_hour: 3.2,
  evening: 5.0,
  midday: 1.2,
  soft_diffuse: 1.6,
}

function LampLight({ item }: { item: ItemNode }) {
  const asset = getAsset(item.assetKey)
  const category = asset?.category ?? item.assetKey.split('.')[0]
  const preset = useScene((s) => s.scene.lighting)
  const hour = useScene((s) => s.scene.timeOfDay)
  if (!EMITTING.has(category)) return null

  const height = item.dimensions.height || 1.4
  // Night by the clock overrides the preset: a lamp at 22:00 should read as the light source.
  const night = typeof hour === 'number' && (hour >= 19 || hour <= 6)
  const intensity = night ? 6.0 : (BY_PRESET[preset] ?? 2.0)

  return (
    <pointLight
      position={[item.position[0], height * BULB, -item.position[1]]}
      color={LAMP_COLOR}
      intensity={intensity}
      // Reaches across a seating group, not the whole flat. Physical falloff, so the pool of
      // light has an edge rather than washing the room flat.
      distance={5.5}
      decay={2}
      castShadow={false}
    />
  )
}

/** Every emitting fixture in the scene. Mounted once, inside the Canvas. */
export function FixtureLights() {
  const items = useScene((s) => s.scene.items)
  return (
    <>
      {items.map((it) => <LampLight key={`fx${it.id}`} item={it} />)}
    </>
  )
}
