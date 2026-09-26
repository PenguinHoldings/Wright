'use client'

/**
 * Auth, asked for only at save: Supabase email magic link in production; in development
 * (no NEXT_PUBLIC_SUPABASE_URL) the backend's dev user applies and no sign-in is needed.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { uuid } from './uuid'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
let client: SupabaseClient | null = null

export const authEnabled = !!(url && anon)

export function supabase(): SupabaseClient | null {
  if (!authEnabled) return null
  client ??= createClient(url!, anon!, { auth: { persistSession: true, detectSessionInUrl: true } })
  return client
}

export async function accessToken(): Promise<string | null> {
  const s = supabase()
  if (!s) return null
  const { data } = await s.auth.getSession()
  return data.session?.access_token ?? null
}

/** True when saving can proceed (signed in, or auth not required in this environment). */
export async function canSave(): Promise<boolean> {
  return !authEnabled || !!(await accessToken())
}

export async function sendMagicLink(email: string): Promise<void> {
  const s = supabase()
  if (!s) return
  const { error } = await s.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/design` } })
  if (error) throw new Error(error.message)
}

/** A per-browser guest id: the designer and renders work before sign-in (quota-capped). */
export function guestId(): string {
  const KEY = 'wright.guest'
  try {
    let id = localStorage.getItem(KEY)
    if (!id) { id = uuid(); localStorage.setItem(KEY, id) }
    return id
  } catch {
    return (globalThis as { __wrightGuest?: string }).__wrightGuest ??= uuid()
  }
}

/** fetch with the Supabase bearer token when there is one, and the guest id always. */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = await accessToken()
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  headers.set('X-Wright-Anon', guestId())
  return fetch(input, { ...init, headers })
}
