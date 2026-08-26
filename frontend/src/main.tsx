/* eslint-disable react-refresh/only-export-components -- entry file, not a fast-refreshable
   component module; the lazy() roots are code-split boundaries, not HMR-exported components. */
import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import ErrorBoundary from './ErrorBoundary'

// App and ShareView are split so a page only downloads the graph it needs: a /s/ share link
// never pulls the app (or its 3D stack), and the app never pulls the share billboard. The 3D
// stack itself is split one level deeper (App lazy-loads Workspace), so the landing/auth page
// paints on just the shell.
const App = lazy(() => import('./App.tsx'))
const ShareView = lazy(() => import('./share/ShareView'))

// A public share link (/s/<token>) renders the standalone billboard — no app, no auth gate.
const shareToken = window.location.pathname.match(/^\/s\/([^/]+)$/)?.[1]

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Suspense fallback={<div className="h-screen w-screen bg-ground" />}>
        {shareToken ? <ShareView token={shareToken} /> : <App />}
      </Suspense>
    </ErrorBoundary>
  </StrictMode>,
)
