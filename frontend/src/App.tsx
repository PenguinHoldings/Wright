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
import { useProjects, startAutoSave } from './projects/store'

export default function App() {
  const loadProfiles = useStyleProfile((s) => s.load)
  const view = useView((s) => s.view)

  useEffect(() => {
    loadProfiles()
    loadAssets()
  }, [loadProfiles])

  // Back the live scene with a durable project (Stage B): load the active project on boot,
  // then debounce-save edits. Degrades to localStorage-only if the backend is unreachable.
  useEffect(() => {
    void useProjects.getState().boot()
    return startAutoSave()
  }, [])

  return view === 'home' ? <Home /> : <Workspace />
}
