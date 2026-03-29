import { useScene } from '@pascal-app/core'
import { useViewer } from '@pascal-app/viewer'

export interface PascalScene {
  nodes: Record<string, any>
  rootNodeIds: string[]
}

/**
 * Loads a PascalScene into the viewer by setting the store state
 * and configuring the viewer for Wright's dark dollhouse view.
 */
export function loadSceneIntoViewer(scene: PascalScene) {
  const sceneStore = useScene.getState()
  const viewerStore = useViewer.getState()

  console.log('[pascal] Loading scene:', Object.keys(scene.nodes).length, 'nodes, rootNodeIds:', scene.rootNodeIds)
  console.log('[pascal] Node types:', [...new Set(Object.values(scene.nodes).map((n: any) => n.type))])
  console.log('[pascal] Node IDs:', Object.keys(scene.nodes))

  // Load the scene into Pascal's Zustand store
  try {
    sceneStore.setScene(scene.nodes, scene.rootNodeIds)
    // Re-read state after set (sceneStore was a snapshot)
    const afterState = useScene.getState()
    console.log('[pascal] setScene succeeded, store now has', Object.keys(afterState.nodes).length, 'nodes')
    console.log('[pascal] rootNodeIds in store:', afterState.rootNodeIds)
  } catch (e) {
    console.error('[pascal] setScene FAILED:', e)
    return
  }

  // Find the first building and level to set viewer selection
  const nodes = scene.nodes
  let buildingId: string | null = null
  let levelId: string | null = null

  for (const node of Object.values(nodes)) {
    if ((node as any).type === 'building' && !buildingId) {
      buildingId = (node as any).id
    }
    if ((node as any).type === 'level' && !levelId) {
      levelId = (node as any).id
    }
    if (buildingId && levelId) break
  }

  // Configure viewer for Wright
  console.log('[pascal] Setting selection:', { buildingId, levelId })
  viewerStore.setSelection({
    buildingId,
    levelId,
    zoneId: null,
    selectedIds: [],
  })
  viewerStore.setTheme('dark')
  viewerStore.setWallMode('up')

  // Verify final state
  const finalScene = useScene.getState()
  const finalViewer = useViewer.getState()
  console.log('[pascal] Final store state:', {
    nodeCount: Object.keys(finalScene.nodes).length,
    rootNodeIds: finalScene.rootNodeIds,
    nodeTypes: Object.values(finalScene.nodes).map((n: any) => `${n.id}:${n.type}`),
    selection: finalViewer.selection,
    wallMode: finalViewer.wallMode,
  })
}

/**
 * Creates a simple test scene: a single rectangular room (5m x 4m).
 */
export function createTestScene(): PascalScene {
  return {
    rootNodeIds: ['site_test000000001'],
    nodes: {
      site_test000000001: {
        object: 'node',
        id: 'site_test000000001',
        type: 'site',
        parentId: null,
        visible: true,
        metadata: {},
        polygon: { type: 'polygon', points: [[-20, -20], [20, -20], [20, 20], [-20, 20]] },
        children: ['building_test000001'],
        position: [0, 0, 0],
      },
      building_test000001: {
        object: 'node',
        id: 'building_test000001',
        type: 'building',
        parentId: 'site_test000000001',
        visible: true,
        metadata: {},
        children: ['level_test00000001'],
        position: [0, 0, 0],
        rotation: [0, 0, 0],
      },
      level_test00000001: {
        object: 'node',
        id: 'level_test00000001',
        type: 'level',
        parentId: 'building_test000001',
        visible: true,
        metadata: {},
        level: 0,
        children: [
          'wall_test000000001',
          'wall_test000000002',
          'wall_test000000003',
          'wall_test000000004',
          'slab_test000000001',
        ],
      },
      wall_test000000001: {
        object: 'node',
        id: 'wall_test000000001',
        type: 'wall',
        parentId: 'level_test00000001',
        visible: true,
        metadata: {},
        start: [0, 0],
        end: [5, 0],
        children: [],
        frontSide: 'interior',
        backSide: 'exterior',
      },
      wall_test000000002: {
        object: 'node',
        id: 'wall_test000000002',
        type: 'wall',
        parentId: 'level_test00000001',
        visible: true,
        metadata: {},
        start: [5, 0],
        end: [5, 4],
        children: [],
        frontSide: 'interior',
        backSide: 'exterior',
      },
      wall_test000000003: {
        object: 'node',
        id: 'wall_test000000003',
        type: 'wall',
        parentId: 'level_test00000001',
        visible: true,
        metadata: {},
        start: [5, 4],
        end: [0, 4],
        children: [],
        frontSide: 'interior',
        backSide: 'exterior',
      },
      wall_test000000004: {
        object: 'node',
        id: 'wall_test000000004',
        type: 'wall',
        parentId: 'level_test00000001',
        visible: true,
        metadata: {},
        start: [0, 4],
        end: [0, 0],
        children: [],
        frontSide: 'interior',
        backSide: 'exterior',
      },
      slab_test000000001: {
        object: 'node',
        id: 'slab_test000000001',
        type: 'slab',
        parentId: 'level_test00000001',
        visible: true,
        metadata: {},
        polygon: [[0, 0], [5, 0], [5, 4], [0, 4]],
        holes: [],
        elevation: 0.05,
      },
    },
  }
}
