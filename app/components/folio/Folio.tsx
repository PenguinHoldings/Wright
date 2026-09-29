'use client'

/**
 * The folio: the taste journey laid out as a designer's drawing set. Each stage is a sheet with a
 * title block (client · sheet · what it is · date), the way a studio numbers the drawings it
 * makes for one client. The numbering is the real order of the process.
 */
import Link from 'next/link'
import type { ReactNode } from 'react'

export interface SheetInfo { no: number; of: number; title: string }

const today = () => new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })

export function FolioHeader({ client, sheet, right }: { client: string; sheet: SheetInfo; right?: ReactNode }) {
  return (
    <header className="no-print sticky top-0 z-20 border-b border-graphite/15 bg-paper/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-5">
        <Link href="/" className="text-[17px] font-semibold tracking-[-0.03em] text-graphite">Wright</Link>
        <div data-testid="title-block" className="hidden items-stretch divide-x divide-graphite/15 border border-graphite/15 md:flex">
          <Cell label="Client" value={client || 'New client'} />
          <Cell label="Sheet" value={`${String(sheet.no).padStart(2, '0')} / ${String(sheet.of).padStart(2, '0')}`} />
          <Cell label="Drawing" value={sheet.title} />
          <Cell label="Date" value={today()} />
        </div>
        <span className="eyebrow md:hidden">{String(sheet.no).padStart(2, '0')} · {sheet.title}</span>
        <div className="flex-1" />
        {right}
      </div>
    </header>
  )
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-3 py-1">
      <p className="font-[family-name:var(--font-mono)] text-[8.5px] uppercase tracking-[0.16em] text-pencil">{label}</p>
      <p className="font-[family-name:var(--font-mono)] text-[11px] leading-4 text-graphite">{value}</p>
    </div>
  )
}

/** A sheet's heading: a small drawing-set label, then the line in the designer's serif. */
export function SheetTitle({ eyebrow, children, sub, testId = 'taste-title' }: { eyebrow: string; children: ReactNode; sub?: ReactNode; testId?: string }) {
  return (
    <div>
      <p className="eyebrow">{eyebrow}</p>
      <h1 data-testid={testId} className="mt-2 font-[family-name:var(--font-display)] text-[34px] leading-[1.05] tracking-[-0.01em] text-graphite md:text-[46px]">{children}</h1>
      {sub && <p className="mt-3 max-w-xl text-[15px] leading-6 text-pencil">{sub}</p>}
    </div>
  )
}

/** The primary action: a filled graphite pill with a slightly hand-cut edge. */
export function Action({ onClick, children, disabled, testId, type = 'button' }: { onClick?: () => void; children: ReactNode; disabled?: boolean; testId?: string; type?: 'button' | 'submit' }) {
  return (
    <button type={type} data-testid={testId} onClick={onClick} disabled={disabled}
      className="h-12 w-full bg-graphite px-8 text-[15px] font-medium text-sheet transition-opacity disabled:opacity-30 md:w-auto"
      style={{ borderRadius: '28px 24px 30px 22px / 24px 30px 22px 28px' }}>
      {children}
    </button>
  )
}

/** A choice drawn as a pen outline; chosen = graphite fill. */
export function HandChip({ on, onClick, children, testId }: { on?: boolean; onClick: () => void; children: ReactNode; testId?: string }) {
  return (
    <button data-testid={testId} aria-pressed={on} onClick={onClick}
      className={`hand-box px-4 py-2 text-[14px] transition-colors ${on ? 'border-graphite bg-graphite text-sheet' : 'border-graphite/45 text-graphite hover:border-graphite'}`}>
      {children}
    </button>
  )
}
