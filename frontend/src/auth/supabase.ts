/**
 * Supabase client (Stage B auth). Auth is OPTIONAL: with the two VITE_SUPABASE_* vars unset
 * (dev), `supabase` is null and the whole app runs against the backend's local dev user,
 * exactly as before. Set them (in frontend/.env.local) to turn real sign-in on — no code
 * change. The anon/publishable key is public by design (it ships in the client).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabase: SupabaseClient | null =
  url && anonKey ? createClient(url, anonKey) : null

/** True when sign-in is configured; the app gate and bearer headers key off this. */
export const authEnabled = supabase !== null
