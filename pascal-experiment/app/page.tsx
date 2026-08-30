'use client'

import dynamic from 'next/dynamic'

const WrightPascalHost = dynamic(() => import('@/components/wright-pascal-host'), {
  ssr: false,
  loading: () => <main className="grid h-screen place-items-center bg-[#11100f] text-[#eee9df]">Loading Pascal…</main>,
})

export default function Home() {
  return <WrightPascalHost />
}
