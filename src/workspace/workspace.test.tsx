// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Session } from '@supabase/supabase-js'
import {FunctionsHttpError} from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { db } from './db'
import { WorkspaceProvider, useWorkspace, type Workspace } from './workspace'
import type { Bill } from '../domain'

const auth = vi.hoisted(() => ({
 getSession: vi.fn(), signOut: vi.fn(), signInWithOAuth: vi.fn(), initializeAuth: vi.fn(),
 invoke: vi.fn(),
 accountClient: vi.fn(), unsubscribe: vi.fn(),
 listener: undefined as undefined | ((event: string, session: Session | null) => void),
}))
vi.mock('./supabase', () => ({
 configured: true,
 initializeAuth: auth.initializeAuth,
 authReturnUrl: () => 'https://example.test/',
 accountClient: auth.accountClient,
 supabase: { functions: {invoke:auth.invoke}, auth: {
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
 sessionStorage.clear()
 auth.listener = undefined
 auth.initializeAuth.mockResolvedValue(undefined)
 auth.getSession.mockResolvedValue({ data: { session: session('A') }, error: null })
 auth.signOut.mockImplementation(async () => {
  auth.listener?.('SIGNED_OUT', null)
  return { error: null }
 })
 auth.signInWithOAuth.mockResolvedValue({error:null})
 auth.invoke.mockResolvedValue({data:{deleted:true},error:null})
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

it('starts deletion with a server challenge and a new Google sign-in, never deleting during the redirect',async()=>{
 const rpc=vi.fn(async(name:string)=>name==='capycash_begin_account_deletion'?ok({challengeId:'00000000-0000-4000-8000-000000000011',expiresAt:Date.now()+600000}):ok(snapshot('A-record')))
 auth.accountClient.mockReturnValue({rpc})
 mount();await ready()
 await act(async()=>{await current.beginAccountDeletion()})
 expect(rpc).toHaveBeenCalledWith('capycash_begin_account_deletion')
 expect(auth.signInWithOAuth).toHaveBeenCalledWith({provider:'google',options:{redirectTo:'https://example.test/',scopes:'openid email profile',queryParams:{prompt:'select_account'}}})
 expect(current.deletionReady).toBe(false)
 expect(auth.invoke).not.toHaveBeenCalled()
})

function pendingDeletion(owner='A',uncertain=false){
 sessionStorage.setItem('capycash-account-deletion',JSON.stringify({owner,challengeId:'00000000-0000-4000-8000-000000000011',expiresAt:Date.now()+600000,returned:true,uncertain}))
}

it('requires final confirmation after OAuth and preserves guest records after verified deletion',async()=>{
 pendingDeletion()
 await db.bills.put(bill('Device copy'))
 mount();await ready()
 expect(current.deletionReady).toBe(true)
 expect(auth.invoke).not.toHaveBeenCalled()
 await act(async()=>{await current.deleteAccount()})
 expect(auth.invoke).toHaveBeenCalledWith('delete-account',{body:{challengeId:'00000000-0000-4000-8000-000000000011',confirmation:'DELETE'},headers:{Authorization:'Bearer A-token'}})
 expect(screen.getByTestId('owner').textContent).toBe('guest')
 expect(current.accountDeleted).toBe(true)
 expect(await db.bills.get('Device copy')).toBeTruthy()
 expect(sessionStorage.getItem('capycash-account-deletion')).toBeNull()
})

it('cancels a deletion intent when OAuth returns a different account',async()=>{
 pendingDeletion('B')
 mount();await ready()
 expect(current.deletionReady).toBe(false)
 await act(async()=>{await expect(current.deleteAccount()).rejects.toThrow(/sign in again/i)})
 expect(auth.invoke).not.toHaveBeenCalled()
})

it('does not send an expired deletion confirmation',async()=>{
 pendingDeletion()
 const pending=JSON.parse(sessionStorage.getItem('capycash-account-deletion')!)
 sessionStorage.setItem('capycash-account-deletion',JSON.stringify({...pending,expiresAt:Date.now()-1}))
 mount();await ready()
 expect(current.deletionReady).toBe(false)
 await act(async()=>{await expect(current.deleteAccount()).rejects.toThrow(/sign in again/i)})
 expect(auth.invoke).not.toHaveBeenCalled()
})

it('keeps verified deletion success if browser sign-out throws',async()=>{
 pendingDeletion()
 auth.signOut.mockRejectedValueOnce(new Error('browser cleanup failed'))
 mount();await ready()
 await act(async()=>{await current.deleteAccount()})
 expect(current.accountDeleted).toBe(true)
 expect(screen.getByTestId('owner').textContent).toBe('guest')
 expect(current.authError).toMatch(/account was deleted/i)
})

it('retains an uncertain result and blocks further mutations, without treating auth failure as deletion',async()=>{
 pendingDeletion()
 auth.invoke.mockResolvedValue({data:null,error:new Error('response lost')})
 mount();await ready()
 await act(async()=>{await expect(current.deleteAccount()).rejects.toThrow(/could not be confirmed/i)})
 expect(current.accountDeleted).toBe(false)
 expect(screen.getByTestId('owner').textContent).toBe('A')
 await act(async()=>{await expect(current.saveBill(bill('Unsafe retry'))).rejects.toThrow(/deletion/i)})
 expect(JSON.parse(sessionStorage.getItem('capycash-account-deletion')!).uncertain).toBe(true)
 expect(auth.signOut).not.toHaveBeenCalled()
})

it('blocks deletion reauthentication while a save is uncertain',async()=>{
 auth.accountClient.mockReturnValue({rpc:async(name:string)=>{if(name==='capycash_mutate')throw new Error('lost');return ok(snapshot('A-record'))}})
 mount();await ready()
 await act(async()=>{await current.saveBill(bill('Pending')).catch(()=>{})})
 await act(async()=>{await expect(current.beginAccountDeletion()).rejects.toThrow(/last save/i)})
 expect(auth.signInWithOAuth).not.toHaveBeenCalled()
})

it('shows a retry message and does not start Google OAuth when deletion preparation is throttled',async()=>{
 auth.accountClient.mockReturnValue({rpc:async(name:string)=>name==='capycash_begin_account_deletion'?{data:null,error:{code:'CAPYCASH_RATE_LIMITED',details:'40'}}:ok(snapshot('A-record'))})
 mount();await ready()
 await act(async()=>{await expect(current.beginAccountDeletion()).rejects.toThrow('Try again in 40 seconds')})
 expect(auth.signInWithOAuth).not.toHaveBeenCalled()
 expect(sessionStorage.getItem('capycash-account-deletion')).toBeNull()
})

it.each([false,true])('handles a throttled deletion without losing prior uncertainty: %s',async uncertain=>{
 pendingDeletion('A',uncertain)
 auth.invoke.mockResolvedValue({data:null,error:new FunctionsHttpError(new Response(JSON.stringify({code:'CAPYCASH_RATE_LIMITED',retryAfterSeconds:45,deletionNotStarted:true}),{status:429}))})
 mount();await ready()
 await act(async()=>{await expect(current.deleteAccount()).rejects.toThrow('Try again in 45 seconds')})
 expect(current.deletionUncertain).toBe(uncertain)
 expect(current.accountDeleted).toBe(false)
 expect(JSON.parse(sessionStorage.getItem('capycash-account-deletion')!).uncertain).toBe(uncertain)
 expect(screen.getByTestId('owner').textContent).toBe('A')
 expect(auth.signOut).not.toHaveBeenCalled()
})

it('does not mistake an upstream 429 for proof that deletion never started',async()=>{
 pendingDeletion()
 auth.invoke.mockResolvedValue({data:null,error:new FunctionsHttpError(new Response('{}',{status:429}))})
 mount();await ready()
 await act(async()=>{await expect(current.deleteAccount()).rejects.toThrow('could not be confirmed')})
 expect(current.deletionUncertain).toBe(true)
 expect(current.accountDeleted).toBe(false)
})

it('does not clear or sign out B when deletion of A finishes after an account switch',async()=>{
 pendingDeletion()
 const deleting=deferred<{data:{deleted:boolean};error:null}>()
 auth.invoke.mockReturnValue(deleting.promise)
 mount();await ready()
 let result!:Promise<void>
 await act(async()=>{result=current.deleteAccount()})
 await emit(session('B'))
 await act(async()=>{deleting.resolve({data:{deleted:true},error:null});await result})
 expect(screen.getByTestId('owner').textContent).toBe('B')
 expect(auth.signOut).not.toHaveBeenCalled()
})
