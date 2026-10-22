import { ChevronLeft } from 'lucide-react'
import Link from 'next/link'
import { money, t, type Lang } from '@/lib/i18n'
import LangSwitch from './LangSwitch'
import PRODUCT_PHOTOS from '@/lib/product-photos.json'

/** A price, always left to right inside either language. */
export function Money({ lang, n, className = '' }: { lang: Lang; n: number; className?: string }) {
  return <bdi className={`tabular ${className}`}>{money(lang, n)}</bdi>
}

/** A number kept left to right in Arabic text. */
export const Num = ({ children }: { children: React.ReactNode }) => <bdi className="tabular">{children}</bdi>

export function TopBar({ lang, back, title, right }: { lang: Lang; back?: string; title?: string; right?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-page/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex h-14 max-w-3xl items-center gap-2 px-4">
        {back ? (
          <Link href={back} aria-label={t(lang, 'back')} className="grid h-11 w-11 place-items-center rounded-full hover:bg-wash"><ChevronLeft className="h-5 w-5 rtl:rotate-180" /></Link>
        ) : (
          <Link href="/" className="inline-flex h-11 items-center text-[19px] font-semibold tracking-[-0.02em] text-text">{t(lang, 'brand')}</Link>
        )}
        <span className="min-w-0 flex-1 truncate text-center text-[15px] font-medium text-text">{title}</span>
        {right}
        <LangSwitch lang={lang} />
      </div>
    </header>
  )
}

/** Rooms coloured by what they are, the way architects colour a plan: living sand, sleeping blue, wet mint. */
const PLAN_FILL: Record<string, string> = {
  reception: 'var(--color-plan-living)', living: 'var(--color-plan-living)',
  master: 'var(--color-plan-bed)', bedroom: 'var(--color-plan-bed)',
  bath: 'var(--color-plan-wet)', guest_wc: 'var(--color-plan-wet)', kitchen: 'var(--color-plan-kitchen)',
}

export interface OutlineRoom { id: string; name: string; type: string; x: number; y: number; w: number; h: number }

/**
 * Our own drawing of the unit: rooms as drawn rectangles, the booked ones tappable. Never mirrored in
 * Arabic (a plan is a plan); labels follow the page's language.
 */
export function PlanSvg({ rooms, booked, href, label, active, className = '' }: {
  rooms: OutlineRoom[]; booked?: Set<string>; href?: (id: string) => string; label?: (r: OutlineRoom) => string; active?: string; className?: string
}) {
  const xs = rooms.flatMap((r) => [r.x, r.x + r.w]), ys = rooms.flatMap((r) => [r.y, r.y + r.h])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const pad = 0.3
  const W = x1 - x0 + pad * 2, H = y1 - y0 + pad * 2
  const X = (x: number) => x - x0 + pad, Y = (y: number) => y1 - y + pad
  return (
    // Rooms drawn to scale can be narrower than a finger; each also has a full-size card on the page,
    // so the drawing is exempt from the 44 px tap check (e2e/app-walk.mjs).
    <svg viewBox={`0 0 ${W.toFixed(2)} ${H.toFixed(2)}`} className={className} role="img" style={{ direction: 'ltr' }} aria-label="Floor plan" data-tap-exempt="">
      {rooms.map((r) => {
        const on = booked?.has(r.id)
        const rect = (
          <g key={r.id}>
            <rect x={X(r.x)} y={Y(r.y + r.h)} width={r.w} height={r.h}
              fill={PLAN_FILL[r.type] ?? 'var(--color-plan-hall)'}
              stroke={active === r.id ? 'var(--color-brand)' : 'var(--color-text)'} strokeWidth={active === r.id ? 0.12 : 0.06} />
            {r.w * r.h >= 4 && label && (
              <text x={X(r.x + r.w / 2)} y={Y(r.y + r.h / 2)} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(0.42, r.w / 6.5)}
                fill={on ? 'var(--color-text)' : 'var(--color-sub)'} fontWeight={on ? 500 : 400} fontFamily="var(--font-sans)">{label(r)}</text>
            )}
          </g>
        )
        return on && href ? <a key={r.id} href={href(r.id)} data-testid={`plan-room-${r.id}`} aria-label={label?.(r) ?? r.name}>{rect}</a> : rect
      })}
    </svg>
  )
}

/** Room photographs fill their frame; product cut-outs on white are shown whole. */
/**
 * A product photo at the size it is shown. IKEA's and Shopify's CDNs resize on request and send WebP or
 * AVIF to browsers that take them. WordPress stores (Shabana, Cleopatra) don't resize, so their photos
 * come from WebP copies on R2 at 256 and 640 px (backend/scripts/product_photos.py writes the map).
 * `w` is the CSS width the photo is drawn at.
 */
export function photo(url: string, w: number): string {
  const copy = (PRODUCT_PHOTOS as Record<string, Record<string, string>>)[url]
  if (copy) return w * 2 <= 256 ? copy['256']! : copy['640']!
  if (/\/\/www\.ikea\.com\/.+\/images\/products\//.test(url)) return `${url.split('?')[0]}?f=${w <= 200 ? 'xs' : w <= 300 ? 's' : 'm'}`
  if (/\/\/cdn\.shopify\.com\//.test(url)) { const u = new URL(url); u.searchParams.set('width', String(Math.min(1200, Math.ceil(w * 2 / 100) * 100))); return u.toString() }
  return url
}

export const photoFit = (store?: string | null) => (store && /cleopatra/i.test(store) ? 'object-cover' : 'object-contain p-[8%] mix-blend-multiply')
