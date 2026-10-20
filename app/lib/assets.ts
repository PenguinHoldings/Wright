/**
 * Textures, art and backplates live on R2, never in git: NEXT_PUBLIC_TEXTURE_BASE_URL points at
 * the bucket (backend/scripts/upload_assets.py puts them there). Unset, they load from this site's
 * own /public, which is how local development works.
 */
export function assetUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_TEXTURE_BASE_URL ?? '').replace(/\/$/, '')
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}
