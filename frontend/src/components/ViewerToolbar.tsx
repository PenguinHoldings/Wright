import { useViewer } from '@pascal-app/viewer'

export default function ViewerToolbar() {
  const cameraMode = useViewer((s) => s.cameraMode)
  const wallMode = useViewer((s) => s.wallMode)
  const setCameraMode = useViewer((s) => s.setCameraMode)
  const setWallMode = useViewer((s) => s.setWallMode)

  return (
    <div className="absolute top-4 left-4 z-10 flex gap-2">
      {/* Camera mode */}
      <div className="flex rounded-lg bg-wright-surface/90 p-0.5 ring-1 ring-wright-border backdrop-blur-sm">
        {(['perspective', 'orthographic'] as const).map((mode) => (
          <button
            key={mode}
            onClick={() => setCameraMode(mode)}
            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              cameraMode === mode
                ? 'bg-wright-accent text-wright-black'
                : 'text-wright-gray hover:text-wright-white'
            }`}
          >
            {mode === 'perspective' ? '3D' : '2D'}
          </button>
        ))}
      </div>

      {/* Wall mode */}
      <div className="flex rounded-lg bg-wright-surface/90 p-0.5 ring-1 ring-wright-border backdrop-blur-sm">
        {(['up', 'cutaway', 'down'] as const).map((mode) => (
          <button
            key={mode}
            onClick={() => setWallMode(mode)}
            className={`rounded-md px-2.5 py-1.5 text-xs font-medium capitalize transition-colors ${
              wallMode === mode
                ? 'bg-wright-accent text-wright-black'
                : 'text-wright-gray hover:text-wright-white'
            }`}
          >
            {mode === 'up' ? 'Walls' : mode === 'cutaway' ? 'Cutaway' : 'No walls'}
          </button>
        ))}
      </div>
    </div>
  )
}
