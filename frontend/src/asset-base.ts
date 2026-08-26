/**
 * Asset base URL. Empty by default → assets load from the app origin (`/assets/…`,
 * `/textures/…`) which is dev + a single-origin deploy. Set VITE_ASSET_BASE_URL to your R2
 * public base (e.g. `https://pub-xxxx.r2.dev`) to serve the GLBs + textures from the CDN
 * instead of shipping them in the build — every asset/texture URL is prefixed with it.
 */
const ASSET_BASE = ((import.meta.env.VITE_ASSET_BASE_URL as string | undefined) ?? '').replace(/\/$/, '')

/** Prefix an absolute-from-root asset path (`/assets/x.glb`, `/textures/…`) with the base.
 *  Leaves already-absolute URLs (http/https) untouched. */
export const assetUrl = (path: string): string =>
  /^https?:\/\//.test(path) ? path : `${ASSET_BASE}${path}`
