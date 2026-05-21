/**
 * App — boots the workspace. Loads the catalog (Style Profiles + assets) once, then hands
 * off to the Workspace. The Scene IR self-hydrates from localStorage (or the template).
 */
import { useEffect } from 'react'
import Workspace from './workspace/Workspace'
import { useStyleProfile } from './studio/style-profile'
import { loadAssets } from './scene/asset-catalog'

export default function App() {
  const loadProfiles = useStyleProfile((s) => s.load)

  useEffect(() => {
    loadProfiles()
    loadAssets()
  }, [loadProfiles])

  return <Workspace />
}
