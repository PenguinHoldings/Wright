'use client'

import { createSnapshotPipeline } from '@pascal-app/viewer'
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'

export type Capturer = () => Promise<Blob>

/** Registers a capture function for the exact frame on screen (Pascal's snapshot pipeline). */
export default function Capture({ onReady }: { onReady: (capture: Capturer | null) => void }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  useEffect(() => {
    let disposed = false
    const capture: Capturer = async () => {
      const pipeline = await createSnapshotPipeline({ renderer: gl as never, scene, camera })
      if (!pipeline) throw new Error('Capture is not available on this device.')
      try {
        // A fixed landscape frame from the same camera, whatever the screen's shape.
        const { blob } = await pipeline.capture({ captureMode: 'standard', standardSize: { w: 1600, h: 1000 } })
        return blob
      } finally {
        pipeline.dispose()
      }
    }
    if (!disposed) onReady(capture)
    return () => { disposed = true; onReady(null) }
  }, [gl, scene, camera, onReady])
  return null
}
