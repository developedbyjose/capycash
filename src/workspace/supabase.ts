import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const configured = Boolean(url && key)
export const supabase = configured ? createClient(url, key, {
 auth: { flowType: 'pkce', detectSessionInUrl: false },
}) : null

// Pin each request to its originating session, even if another tab changes accounts.
export function accountClient(token: string) {
 return createClient(url, key, { accessToken: async () => token })
}

let initialization: Promise<void> | undefined
export function initializeAuth() {
 return initialization ??= (async () => {
  if (!supabase) return
  const callback = new URL(window.location.href)
  const fragment = new URLSearchParams(callback.hash.slice(1))
  const code = callback.searchParams.get('code')
  const denied = callback.searchParams.has('error') || fragment.has('error')
  if (!code && !denied) return
  // Remove credentials before rendering, including failed callback fragments.
  for (const name of ['code', 'error', 'error_code', 'error_description']) callback.searchParams.delete(name)
  callback.hash = '/settings'
  window.history.replaceState(null, '', callback.pathname + callback.search + callback.hash)
  if (denied) throw new Error('Google sign-in was canceled or could not finish. Please try again.')
  const { error } = await supabase.auth.exchangeCodeForSession(code!)
  if (error) throw new Error('Google sign-in could not finish. Please try again in the browser where you started.')
 })()
}

export function authReturnUrl() {
 return window.location.origin + window.location.pathname
}
