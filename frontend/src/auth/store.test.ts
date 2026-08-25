import { describe, it, expect, beforeEach } from 'vitest'
import { useAuth, bearerHeader } from './store'
import { authEnabled } from './supabase'

describe('auth', () => {
  beforeEach(() => useAuth.setState({ token: null, email: null }))

  it('is disabled with no Supabase env (dev default), so the gate stays off', () => {
    expect(authEnabled).toBe(false)
  })

  it('sends no bearer header when signed out', () => {
    expect(bearerHeader()).toEqual({})
  })

  it('sends the bearer header when a session token is present', () => {
    useAuth.setState({ token: 'jwt-abc' })
    expect(bearerHeader()).toEqual({ Authorization: 'Bearer jwt-abc' })
  })
})
