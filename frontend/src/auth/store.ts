/**
 * Auth store — the current Supabase session, exposed as a bearer token the API clients attach.
 * Inert when auth is disabled (no Supabase env): `ready` is true immediately and `token` stays
 * null, so the app renders normally and the backend uses its dev user.
 */
import { create } from 'zustand'
import { supabase } from './supabase'

interface AuthState {
  ready: boolean // finished the initial session check
  token: string | null // access token for `Authorization: Bearer`
  email: string | null
  init: () => void
  signInWithEmail: (email: string) => Promise<{ error: string | null }>
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
}

export const useAuth = create<AuthState>((set) => ({
  ready: supabase === null, // auth off → nothing to wait for
  token: null,
  email: null,

  init: () => {
    if (!supabase) {
      set({ ready: true })
      return
    }
    void supabase.auth.getSession().then(({ data }) => {
      const s = data.session
      set({ token: s?.access_token ?? null, email: s?.user?.email ?? null, ready: true })
    })
    supabase.auth.onAuthStateChange((_event, session) => {
      set({ token: session?.access_token ?? null, email: session?.user?.email ?? null })
    })
  },

  signInWithEmail: async (email) => {
    if (!supabase) return { error: 'auth not configured' }
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    })
    return { error: error?.message ?? null }
  },

  signInWithGoogle: async () => {
    if (!supabase) return
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
  },

  signOut: async () => {
    await supabase?.auth.signOut()
    set({ token: null, email: null })
  },
}))

/** Bearer header for API calls — empty when signed out or auth-disabled. */
export function bearerHeader(): Record<string, string> {
  const token = useAuth.getState().token
  return token ? { Authorization: `Bearer ${token}` } : {}
}
