'use client'

import { Printer } from 'lucide-react'

export default function PrintButton({ label }: { label: string }) {
  return (
    <button onClick={() => window.print()} className="flex h-10 items-center gap-2 rounded-full border border-rule px-4 text-[13.5px] font-medium hover:bg-wash">
      <Printer className="h-4 w-4" />{label}
    </button>
  )
}
