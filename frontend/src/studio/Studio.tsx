/**
 * Studio — Wright's reference canvas (main.tex §2.1). Sally drops references here, the
 * system reads them as typed creative inputs, and the arrangement itself is authorship.
 * The canvas is dark (brand) with cream-paper-backed cards (tactile); annotations appear
 * as handwritten marginalia next to each reference. This is the creative gathering space
 * before any 3D directing happens.
 */
import StudioTopBar from './StudioTopBar'
import StudioBoard from './StudioBoard'

export default function Studio() {
  return (
    <div className="flex h-screen w-screen flex-col bg-wright-black text-wright-white">
      <StudioTopBar />
      <div className="min-h-0 flex-1">
        <StudioBoard />
      </div>
    </div>
  )
}
