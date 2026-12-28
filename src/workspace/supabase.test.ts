// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createElement } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { HashRouter, useLocation } from 'react-router-dom'

let client: SupabaseClient | null = null
afterEach(async () => {
 cleanup()
 await client?.auth.dispose()
 client = null
 localStorage.clear()
 sessionStorage.clear()
 window.history.replaceState(null,'','/')
 vi.useRealTimers()
 vi.unstubAllGlobals()
 vi.unstubAllEnvs()
 vi.resetModules()
})

it.each(['same account','different account','canceled'])('handles deletion reauthentication: %s',async scenario=>{
 vi.stubEnv('VITE_SUPABASE_URL',`https://deletion-${scenario.replaceAll(' ','-')}.supabase.co`)
 vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY','test-public-key')
 const pending={owner:'owner-a',challengeId:'00000000-0000-0000-0000-000000000001',expiresAt:Date.now()+600_000,returned:false,uncertain:false}
 sessionStorage.setItem('capycash-account-deletion',JSON.stringify(pending))
 window.history.replaceState(null,'',scenario==='canceled'?'/?error=access_denied':'/?code=test-code')
 function CurrentRoute(){return createElement('p',{'data-testid':'route'},useLocation().pathname)}
 render(createElement(HashRouter,null,createElement(CurrentRoute)))
 const {supabase,initializeAuth}=await import('./supabase')
 client=supabase
 await client!.auth.initialize()
 const exchange=vi.spyOn(client!.auth,'exchangeCodeForSession').mockResolvedValue({data:{session:{user:{id:scenario==='same account'?'owner-a':'owner-b'}}},error:null} as never)
 if(scenario==='same account'){
  await initializeAuth()
  expect(JSON.parse(sessionStorage.getItem('capycash-account-deletion')!)).toEqual({...pending,returned:true})
 }else{
  await expect(initializeAuth()).rejects.toThrow()
  expect(sessionStorage.getItem('capycash-account-deletion')).toBeNull()
 }
 expect(exchange).toHaveBeenCalledTimes(scenario==='canceled'?0:1)
 expect(window.location.search).toBe('')
 expect(window.location.hash).toBe('#/settings')
 await waitFor(()=>expect(screen.getByTestId('route').textContent).toBe('/settings'))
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
