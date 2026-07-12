/**
 * App — boots Wright. Loads the catalog (render-style profiles + assets) once, then renders
 * the current top-level surface (Home or Workspace). The Scene IR and the reference library
 * each self-hydrate from localStorage independently.
 */
import { useEffect } from 'react'
import Workspace from './workspace/Workspace'
import Home from './home/Home'
import { useStyleProfile } from './refs/profile-bridge'
import { loadAssets } from './scene/asset-catalog'
import { useView } from './app-view'

export default function App() {
  const loadProfiles = useStyleProfile((s) => s.load)
  const view = useView((s) => s.view)

  useEffect(() => {
    loadProfiles()
    loadAssets()
  }, [loadProfiles])

  return view === 'home' ? <Home /> : <Workspace />
}
