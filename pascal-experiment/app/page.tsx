'use client'

import dynamic from 'next/dynamic'
import { EditorBootScreen } from '@/components/loading-states'

const WrightPascalHost = dynamic(() => import('@/components/wright-pascal-host'), {
  ssr: false,
  loading: () => <EditorBootScreen message="Loading the editor" />,
})

export default function Home() {
  return <WrightPascalHost />
}
