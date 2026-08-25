import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import ShareView from './share/ShareView'
import ErrorBoundary from './ErrorBoundary'

// A public share link (/s/<token>) renders the standalone billboard — no app, no auth gate.
const shareToken = window.location.pathname.match(/^\/s\/([^/]+)$/)?.[1]

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {shareToken ? <ShareView token={shareToken} /> : <App />}
    </ErrorBoundary>
  </StrictMode>,
)
