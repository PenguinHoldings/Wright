import { Suspense, lazy, useEffect } from 'react'
import Home from './home/Home'
import SignIn from './auth/SignIn'
// The workspace carries the entire 3D stack (three + r3f + drei + postprocessing). Lazy-load it
// so the landing/auth/Home screens paint on just the app shell and the 3D chunks download only
// when the user actually opens the workspace.
const Workspace = lazy(() => import('./workspace/Workspace'))
import { useStyleProfile } from './refs/profile-bridge'
import { loadAssets } from './scene/asset-catalog'
import { useView } from './app-view'
import { useProjects, startAutoSave } from './projects/store'
import { authEnabled } from './auth/supabase'
import { useAuth } from './auth/store'

export default function App() {
  const loadProfiles = useStyleProfile((s) => s.load)
  const view = useView((s) => s.view)
  const authReady = useAuth((s) => s.ready)
  const token = useAuth((s) => s.token)

  useEffect(() => {
    loadProfiles()
    loadAssets()
    useAuth.getState().init()
  }, [loadProfiles])

  // Subscribe to scene edits once; the subscriber no-ops until a project is booted.
  useEffect(() => startAutoSave(), [])

  // Back the scene with a durable project once we're allowed to: immediately in dev (auth
  // off), or as soon as there's a session when auth is on. Degrades to localStorage if the
  // backend is unreachable.
  const signedInOrOpen = !authEnabled || !!token
  useEffect(() => {
    if (signedInOrOpen) void useProjects.getState().boot()
  }, [signedInOrOpen])

  // Auth gate — only when configured (Supabase env set). Dev without env skips it entirely.
  if (authEnabled) {
    if (!authReady) return <div className="h-screen w-screen bg-ground" />
    if (!token) return <SignIn />
  }

  if (view === 'home') return <Home />
  return (
    <Suspense fallback={<div className="h-screen w-screen bg-ground" />}>
      <Workspace />
    </Suspense>
  )
}
