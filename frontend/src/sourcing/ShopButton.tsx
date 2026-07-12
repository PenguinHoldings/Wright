/**
 * ShopButton — the Shop toggle with the project's running total kept ambient in the chrome
 * (W4.3): "Shop · ~EGP 512k". Lives in its own component so only this small button
 * re-renders on scene mutations, not the whole Workspace shell.
 */
import { useShopDrawer } from './shop-drawer-store'
import { useBill } from './bill'
import { fmtCompact } from './finishes'

export default function ShopButton() {
  const toggle = useShopDrawer((s) => s.toggle)
  const { total, approx } = useBill()

  return (
    <button
      onClick={toggle}
      className="rounded-xl border border-wright-border bg-wright-surface/80 px-3 py-2 text-xs uppercase tracking-wider text-wright-gray backdrop-blur transition-colors hover:border-wright-accent hover:text-wright-white"
      title="Shop this scene — bill of materials"
    >
      Shop
      {total > 0 && (
        <span className="ml-1.5 normal-case tracking-normal text-wright-white/85">
          · {approx ? '~' : ''}{fmtCompact(total)}
        </span>
      )}
    </button>
  )
}
