/**
 * API base URL. Empty by default → same-origin relative `/api` calls, which is what dev uses
 * (the Vite proxy forwards to :8000) and what a single-origin deploy uses. For a split deploy
 * (frontend on Pages, backend on Render), set VITE_API_BASE_URL to the backend origin, e.g.
 * `https://wright-api.onrender.com`, and every call targets it — no other code changes.
 */
const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '')

/** Prefix an `/api/...` path with the configured base. */
export const apiUrl = (path: string): string => `${API_BASE}${path}`
