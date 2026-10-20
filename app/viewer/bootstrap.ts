import { nodeRegistry, registerNode, type AnyNodeDefinition } from '@pascal-app/core'
import {
  buildingDefinition, cabinetDefinition, cabinetModuleDefinition, ceilingDefinition, doorDefinition, itemDefinition,
  levelDefinition, siteDefinition, slabDefinition, wallDefinition, windowDefinition, zoneDefinition,
} from '@pascal-app/nodes'
import { proceduralItemDefinition } from '@pascal-app/nodes/procedural-item'

// Pascal resolves every mesh through a client-side node registry. Registering synchronously
// (instead of awaiting loadPlugin) means the first hydrated frame never sees an empty scene.
// Only the kinds Wright emits (to-pascal.ts, kitchen.ts) are registered: the builtin plugin also
// carries roofs, stairs, ducts, pipes and their editor tools, which the app never shows and the
// bundle shouldn't carry (next.config.ts optimizePackageImports drops what isn't named here).
const KINDS = [
  siteDefinition, buildingDefinition, levelDefinition, wallDefinition, zoneDefinition, slabDefinition, ceilingDefinition,
  doorDefinition, windowDefinition, itemDefinition, proceduralItemDefinition, cabinetDefinition, cabinetModuleDefinition,
]
for (const definition of KINDS) {
  const node = definition as AnyNodeDefinition
  if (!nodeRegistry.has(node.kind)) registerNode(node)
}
