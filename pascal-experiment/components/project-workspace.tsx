'use client'

import dynamic from 'next/dynamic'
import AuthGate from './auth-gate'
import { EditorBootScreen } from './loading-states'

const WrightPascalHost = dynamic(() => import('./wright-pascal-host'), {
  ssr: false,
  loading: () => <EditorBootScreen message="Loading the editor" />,
})

export default function ProjectWorkspace({ projectId }: { projectId: string }) {
  return <AuthGate><WrightPascalHost projectId={projectId} /></AuthGate>
}
