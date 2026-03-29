import { useEffect, useState } from 'react'
import { Viewer } from '@pascal-app/viewer'
import { OrbitControls } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { type PascalScene, loadSceneIntoViewer } from '../lib/pascal-scene'

interface PascalViewerProps {
  scene: PascalScene
}

/**
 * Fits the camera to look at the center of the scene's bounding box.
 * Runs once after the scene is loaded.
 */
function CameraFit({ scene }: { scene: PascalScene }) {
  const { camera } = useThree()

  useEffect(() => {
    // Compute bounding box from wall endpoints and slab polygons
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity

    for (const node of Object.values(scene.nodes)) {
      const n = node as any
      if (n.type === 'wall') {
        for (const pt of [n.start, n.end]) {
          if (pt) {
            minX = Math.min(minX, pt[0])
            maxX = Math.max(maxX, pt[0])
            minZ = Math.min(minZ, pt[1])
            maxZ = Math.max(maxZ, pt[1])
          }
        }
      }
      if (n.type === 'slab' && n.polygon) {
        for (const pt of n.polygon) {
          minX = Math.min(minX, pt[0])
          maxX = Math.max(maxX, pt[0])
          minZ = Math.min(minZ, pt[1])
          maxZ = Math.max(maxZ, pt[1])
        }
      }
    }

    if (minX === Infinity) return // no geometry found

    const cx = (minX + maxX) / 2
    const cz = (minZ + maxZ) / 2
    const size = Math.max(maxX - minX, maxZ - minZ)
    const dist = size * 1.5

    // Position camera at a 45-degree isometric-ish angle
    camera.position.set(cx + dist, dist, cz + dist)
    camera.lookAt(cx, 0, cz)
    camera.updateProjectionMatrix()
  }, [scene, camera])

  return null
}

export default function PascalViewer({ scene }: PascalViewerProps) {
  const [webgpuSupported, setWebgpuSupported] = useState<boolean | null>(null)

  useEffect(() => {
    setWebgpuSupported('gpu' in navigator)
  }, [])

  useEffect(() => {
    if (webgpuSupported && scene) {
      loadSceneIntoViewer(scene)
    }
  }, [scene, webgpuSupported])

  if (webgpuSupported === null) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-wright-accent border-t-transparent" />
      </div>
    )
  }

  if (!webgpuSupported) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-center">
        <p className="text-base text-wright-gray">
          3D viewer requires WebGPU
        </p>
        <p className="text-sm text-wright-gray/70">
          Please use Chrome 113+ or Edge 113+
        </p>
      </div>
    )
  }

  return (
    <div className="h-full w-full">
      <Viewer selectionManager="default">
        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.1}
          minDistance={2}
          maxDistance={200}
          maxPolarAngle={Math.PI / 2.1}
        />
        <CameraFit scene={scene} />
      </Viewer>
    </div>
  )
}
