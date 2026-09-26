/** Pascal node ids for Wright scene objects. No Pascal import — safe to use outside the viewer. */
import type { SceneItem } from '@wright/engine'

export const safeId = (s: string) => s.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')

/** Real product models are Pascal `item` nodes; recipe furniture is `procedural-item`. */
export const itemNodeId = (planId: string, item: Pick<SceneItem, 'id' | 'asset'>) =>
  `${item.asset ? 'item' : 'procedural-item'}_${safeId(planId)}-${safeId(item.id)}`
