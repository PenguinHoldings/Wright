import { nodeRegistry, registerNode, type AnyNodeDefinition } from '@pascal-app/core'
import { builtinPlugin } from '@pascal-app/nodes'

// Pascal resolves every mesh through a client-side node registry. Registering synchronously
// (instead of awaiting loadPlugin) means the first hydrated frame never sees an empty scene.
for (const definition of builtinPlugin.nodes ?? []) {
  const node = definition as AnyNodeDefinition
  if (!nodeRegistry.has(node.kind)) registerNode(node)
}
