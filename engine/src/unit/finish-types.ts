/**
 * A finish as a real product (docs/goal-unit-page.md §4): the store's own name, price, link and
 * the date it was checked. Built into data/finishes.json by scripts/build-finishes.ts.
 */
import { z } from 'zod'

export const TIERS = ['essential', 'comfort', 'premium'] as const
export const Tier = z.enum(TIERS)
export type Tier = z.infer<typeof Tier>

export const FINISH_DECISIONS = ['floor', 'walls', 'feature_wall', 'ceiling', 'cove', 'spots', 'switches', 'ac', 'curtains', 'doors', 'plants'] as const
export const FinishDecision = z.enum(FINISH_DECISIONS)
export type FinishDecision = z.infer<typeof FinishDecision>

export const FinishProduct = z.object({
  /** Unique per tier: `<product>@<tier>`. */
  id: z.string(),
  /** The product itself, the same across tiers. */
  product: z.string(),
  decision: FinishDecision,
  tier: Tier,
  name: z.string(),
  brand: z.string(),
  store: z.string(),
  url: z.string().url(),
  image: z.string().nullable(),
  /** Store price per unit; null only for a specified product priced installed (gypsum board). */
  price: z.number().positive().nullable(),
  unit: z.enum(['m2', 'can', 'piece', 'pair']),
  /** In stock online; or the online shop marks it out and sells through showrooms; or priced on a quote. */
  stock: z.enum(['in', 'showroom', 'quote']),
  checked: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  method: z.string(),
  litres: z.number().positive().optional(),
  /** m² per litre for one application, when not ordinary emulsion. */
  coverage: z.number().positive().optional(),
  hp: z.number().positive().optional(),
  size: z.string().optional(),
  panelWidth: z.number().positive().optional(),
  pieces: z.number().int().positive().optional(),
  role: z.enum(['switch', 'socket', 'frame', 'lamp']).optional(),
  /** Products sold as a matching set (a switch and a socket of one collection). */
  set: z.string().optional(),
  /** Installed price range per m², with its basis — only for what has no store price. */
  installed: z.object({ low: z.number().positive(), high: z.number().positive(), basis: z.string() }).optional(),
})
export type FinishProduct = z.infer<typeof FinishProduct>

/** The finishes, and the date each store's prices were last checked (furniture comes from the catalog). */
export const FinishFile = z.object({ products: z.array(FinishProduct), checked: z.record(z.string(), z.string()) })
