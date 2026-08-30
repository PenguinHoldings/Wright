import { nodeRegistry, registerNode, type AnyNodeDefinition } from '@pascal-app/core'
import { builtinPlugin } from '@pascal-app/nodes'

// Pascal's renderer resolves every mesh through a client-side registry. Registering
// synchronously prevents the first hydrated frame from seeing an empty scene.
for (const definition of builtinPlugin.nodes ?? []) {
  const node = definition as AnyNodeDefinition
  if (!nodeRegistry.has(node.kind)) registerNode(node)
}
