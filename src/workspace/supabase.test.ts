// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | null = null
afterEach(async () => {
 await client?.auth.dispose()
 client = null
 localStorage.clear()
 vi.useRealTimers()
 vi.unstubAllGlobals()
 vi.unstubAllEnvs()
 vi.resetModules()
})

it.each(['already expired on reload', 'expires while the app is open'])(
 'automatically renews a session that %s using the real SDK', async scenario => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-27T12:00:00Z'))
  const project = scenario === 'already expired on reload' ? 'renewal-reload' : 'renewal-open'
  const url = `https://${project}.supabase.co`
  const storageKey = `sb-${project}-auth-token`
  vi.stubEnv('VITE_SUPABASE_URL', url)
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test-public-key')
  const now = Math.floor(Date.now() / 1000)
  const user = { id: 'test-owner', email: 'owner@example.test', aud: 'authenticated' }
  const stored = {
   access_token: 'old-access-token', refresh_token: 'old-refresh-token',
   expires_at: scenario === 'already expired on reload' ? now - 60 : now + 3600,
   expires_in: 3600, token_type: 'bearer', user,
  }
  localStorage.setItem(storageKey, JSON.stringify(stored))
  const fetch = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
   expect(String(input)).toBe(`${url}/auth/v1/token?grant_type=refresh_token`)
   expect(options?.method).toBe('POST')
   expect(JSON.parse(options?.body as string).refresh_token).toBe('old-refresh-token')
   return new Response(JSON.stringify({
    access_token: 'renewed-access-token', refresh_token: 'rotated-refresh-token',
    expires_in: 3600, token_type: 'bearer', user,
   }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })
  vi.stubGlobal('fetch', fetch)
  const { supabase } = await import('./supabase')
  client = supabase
  expect(client).not.toBeNull()
  const events: string[] = []
  const { data: { subscription } } = client!.auth.onAuthStateChange(event => { events.push(event) })
  await client!.auth.initialize()
  if (scenario === 'expires while the app is open') {
   expect(fetch).not.toHaveBeenCalled()
   vi.setSystemTime(new Date(Date.now() + 3601_000))
   await vi.advanceTimersByTimeAsync(30_000)
  }
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(events).toContain('TOKEN_REFRESHED')
  const { data: { session }, error } = await client!.auth.getSession()
  expect(error).toBeNull()
  expect(session?.user.id).toBe(user.id)
  expect(session?.access_token).toBe('renewed-access-token')
  expect(session?.expires_at).toBeGreaterThan(Math.floor(Date.now() / 1000))
  expect(events).not.toContain('SIGNED_OUT')
  const persisted = JSON.parse(localStorage.getItem(storageKey)!)
  expect(persisted.refresh_token).toBe('rotated-refresh-token')
  subscription.unsubscribe()
 },
)
