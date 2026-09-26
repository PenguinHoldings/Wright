import Link from 'next/link'

export function Wordmark() {
  return <Link href="/" className="text-[17px] font-semibold tracking-[-0.03em]">Wright</Link>
}

export default function Header({ step, right }: { step?: string; right?: React.ReactNode }) {
  return (
    <header className="no-print sticky top-0 z-20 border-b border-hairline bg-ground/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-5">
        <Wordmark />
        {step && <span className="text-[13px] text-mute">{step}</span>}
        <div className="flex-1" />
        {right}
      </div>
    </header>
  )
}
