// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { db } from './db'
import { WorkspaceProvider, useWorkspace, type Workspace } from './workspace'
import type { Bill } from '../domain'

const auth = vi.hoisted(() => ({
 getSession: vi.fn(), signOut: vi.fn(), signInWithOAuth: vi.fn(), initializeAuth: vi.fn(),
 accountClient: vi.fn(), unsubscribe: vi.fn(),
 listener: undefined as undefined | ((event: string, session: Session | null) => void),
}))
vi.mock('./supabase', () => ({
 configured: true,
 initializeAuth: auth.initializeAuth,
 authReturnUrl: () => 'https://example.test/',
 accountClient: auth.accountClient,
 supabase: { auth: {
  getSession: auth.getSession, signOut: auth.signOut, signInWithOAuth: auth.signInWithOAuth,
  onAuthStateChange: (listener: typeof auth.listener) => {
   auth.listener = listener
   return { data: { subscription: { unsubscribe: auth.unsubscribe } } }
  },
 } },
}))

function deferred<T>() {
 let resolve!: (value: T) => void
 const promise = new Promise<T>(done => { resolve = done })
 return { promise, resolve }
}
const bill = (id: string): Bill => ({ id, name: id, category: 'Utilities', amount: 10000, dueDate: '2026-12-24', notes: '' })
const snapshot = (id: string, revision = 0) => ({ version: 1, revision, bills: [bill(id)], payments: [] })
const session = (id: string, access_token = `${id}-token`) => ({ user: { id, email: `${id}@example.test` }, access_token } as Session)
type Response = { data: unknown; error: { code?: string; message?: string } | null }
const ok = (data: unknown): Response => ({ data, error: null })
let current: Workspace
function Probe() {
 current = useWorkspace()
 return <div>
  <span data-testid="owner">{current.user?.id ?? 'guest'}</span>
  <span data-testid="records">{current.data?.bills.map(b => b.name).join(',')}</span>
  <span data-testid="error">{current.authError}</span>
  <span data-testid="pending">{String(current.unconfirmedSave)}</span>
 </div>
}
function mount() { return render(<WorkspaceProvider><Probe/></WorkspaceProvider>) }
async function emit(next: Session | null, event = next ? 'SIGNED_IN' : 'SIGNED_OUT') {
 await act(async () => { auth.listener?.(event, next) })
}
async function ready() {
 await waitFor(() => expect(screen.getByTestId('records').textContent).toBe('A-record'))
}
beforeEach(async () => {
 vi.clearAllMocks()
 auth.listener = undefined
 auth.initializeAuth.mockResolvedValue(undefined)
 auth.getSession.mockResolvedValue({ data: { session: session('A') }, error: null })
 auth.signOut.mockImplementation(async () => {
  auth.listener?.('SIGNED_OUT', null)
  return { error: null }
 })
 auth.accountClient.mockImplementation((token: string) => ({
  rpc: vi.fn(async () => ok(snapshot(token.startsWith('B') ? 'B-record' : 'A-record'))),
 }))
 await db.payments.clear()
 await db.bills.clear()
 Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
})
afterEach(cleanup)

it('keeps device records hidden while the real App restores the account', async () => {
 await db.bills.put(bill('Private device bill'))
 const restoration = deferred<{ data: { session: Session }; error: null }>()
 auth.getSession.mockReturnValue(restoration.promise)
 render(<MemoryRouter><WorkspaceProvider><App/></WorkspaceProvider></MemoryRouter>)
 expect(screen.getByRole('status').textContent).toBe('Checking your account…')
 expect(screen.queryByText('Private device bill')).toBeNull()
 await act(async () => { restoration.resolve({ data: { session: session('A') }, error: null }) })
 await screen.findByRole('button', { name: 'View A-record' })
 expect(screen.queryByText('Private device bill')).toBeNull()
 expect(await db.bills.get('Private device bill')).toBeTruthy()
})

it('pins an in-flight save to A and never publishes its response after switching to B', async () => {
 const saving = deferred<Response>()
 const calls: { token: string; name: string }[] = []
 auth.accountClient.mockImplementation((token: string) => ({ rpc: async (name: string) => {
  calls.push({ token, name })
  return name === 'capycash_mutate' ? saving.promise : ok(snapshot(token.startsWith('B') ? 'B-record' : 'A-record'))
 } }))
 mount(); await ready()
 let result!: Promise<unknown>
 await act(async () => { result = current.saveBill(bill('A-secret')).catch(error => error) })
 await emit(session('B'))
 await waitFor(() => expect(screen.getByTestId('records').textContent).toBe('B-record'))
 await act(async () => { saving.resolve(ok(snapshot('A-secret', 1))); await result })
 expect(await result).toBeInstanceOf(Error)
 expect(screen.getByTestId('owner').textContent).toBe('B')
 expect(screen.getByTestId('records').textContent).toBe('B-record')
 expect(calls.find(call => call.name === 'capycash_mutate')?.token).toBe('A-token')
 expect(calls.some(call => call.name === 'capycash_snapshot' && call.token === 'B-token')).toBe(true)
})

it('blocks sign-out during a save and permits it after the save finishes', async () => {
 const saving = deferred<Response>()
 auth.accountClient.mockImplementation(() => ({ rpc: async (name: string) =>
  name === 'capycash_mutate' ? saving.promise : ok(snapshot('A-record')),
 }))
 mount(); await ready()
 let result!: Promise<void>
 await act(async () => { result = current.saveBill(bill('Saved bill')) })
 await act(async () => { await current.signOut() })
 expect(auth.signOut).not.toHaveBeenCalled()
 expect(screen.getByTestId('error').textContent).toMatch(/current save/)
 await act(async () => { saving.resolve(ok(snapshot('Saved bill', 1))); await result })
 await act(async () => { await current.signOut() })
 expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
 expect(screen.getByTestId('owner').textContent).toBe('guest')
})

it('blocks sign-out after an uncertain save and reconciles the identical command before allowing it', async () => {
 const mutations: Record<string, unknown>[] = []
 auth.accountClient.mockImplementation(() => ({ rpc: async (name: string, args: Record<string, unknown>) => {
  if (name !== 'capycash_mutate') return ok(snapshot('A-record'))
  mutations.push(args)
  if (mutations.length === 1) throw new Error('Response lost after commit')
  return ok(snapshot('Committed bill', 1))
 } }))
 mount(); await ready()
 await act(async () => { await expect(current.saveBill(bill('Committed bill'))).rejects.toThrow(/could not be confirmed/) })
 expect(screen.getByTestId('pending').textContent).toBe('true')
 await act(async () => { await current.signOut() })
 expect(auth.signOut).not.toHaveBeenCalled()
 expect(screen.getByTestId('error').textContent).toMatch(/Check the last save/)
 await act(async () => { await current.checkLastSave() })
 expect(mutations).toHaveLength(2)
 expect(mutations[1]).toEqual(mutations[0])
 expect(screen.getByTestId('pending').textContent).toBe('false')
 expect(screen.getByTestId('records').textContent).toBe('Committed bill')
 await act(async () => { await current.signOut() })
 expect(auth.signOut).toHaveBeenCalledTimes(1)
})

it('ignores a late initial session after a newer account event', async () => {
 const restoration = deferred<{ data: { session: Session }; error: null }>()
 auth.getSession.mockReturnValue(restoration.promise)
 mount()
 await emit(session('B'))
 await waitFor(() => expect(screen.getByTestId('records').textContent).toBe('B-record'))
 await act(async () => { restoration.resolve({ data: { session: session('A') }, error: null }) })
 expect(screen.getByTestId('owner').textContent).toBe('B')
 expect(screen.getByTestId('records').textContent).toBe('B-record')
})

it('uses a refreshed token for the same account without losing its records', async () => {
 mount(); await ready()
 await emit(session('A', 'A-refreshed-token'), 'TOKEN_REFRESHED')
 await act(async () => { await current.refresh() })
 expect(auth.accountClient).toHaveBeenLastCalledWith('A-refreshed-token')
 expect(screen.getByTestId('owner').textContent).toBe('A')
 expect(screen.getByTestId('records').textContent).toBe('A-record')
})
