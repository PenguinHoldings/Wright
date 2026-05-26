/**
 * App — boots Wright. Loads the catalog (Style Profiles + assets) once, then renders the
 * current top-level surface (Studio or Workspace). The Scene IR and the Studio board
 * each self-hydrate from localStorage independently.
 */
import { useEffect } from 'react'
import Workspace from './workspace/Workspace'
import Studio from './studio/Studio'
import { useStyleProfile } from './studio/style-profile'
import { loadAssets } from './scene/asset-catalog'
import { useView } from './app-view'

export default function App() {
  const loadProfiles = useStyleProfile((s) => s.load)
  const view = useView((s) => s.view)

  useEffect(() => {
    loadProfiles()
    loadAssets()
  }, [loadProfiles])

  return view === 'studio' ? <Studio /> : <Workspace />
}
