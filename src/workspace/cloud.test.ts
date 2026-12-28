// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { CloudWorkspace, parseSnapshot, type CloudSnapshot, type Rpc } from './cloud'
import { BalanceChangedError } from './db'

const bill = { id: 'bill', name: 'Fictional utility', category: 'Utilities' as const, amount: 10000, dueDate: '2026-12-24', notes: '' }
const payment = { id: 'payment', billId: bill.id, amount: 10000, date: '2026-12-24' }
const snapshot = (revision = 0, paid = false): CloudSnapshot => ({ version: 1, bills: [bill], payments: paid ? [payment] : [], revision })
const ok = (data: unknown) => ({ data, error: null })
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r }); return { resolve, promise } }
afterEach(() => vi.restoreAllMocks())

it('keeps newer balances when a pre-save refresh resolves late', async () => {
 const stale = deferred<Awaited<ReturnType<Rpc>>>()
 let reads = 0
 const rpc = vi.fn<Rpc>(async name => name === 'capycash_mutate' ? ok(snapshot(1, true)) : ++reads === 1 ? ok(snapshot()) : stale.promise)
 const cloud = new CloudWorkspace(rpc, () => true)
 await cloud.load()
 const refresh = cloud.load()
 await cloud.mutate('save_payment', { payment })
 stale.resolve(ok(snapshot()))
 await refresh
 expect(cloud.snapshot).toEqual(snapshot(1, true))
})

it('retains a newer refresh when an earlier mutation response resolves later', async () => {
 const mutation = deferred<Awaited<ReturnType<Rpc>>>()
 let reads = 0
 const rpc = vi.fn<Rpc>(async name => name === 'capycash_mutate' ? mutation.promise : ok(snapshot(++reads === 1 ? 0 : 2, true)))
 const cloud = new CloudWorkspace(rpc, () => true)
 await cloud.load()
 const save = cloud.mutate('save_bill', { bill })
 await cloud.load()
 mutation.resolve(ok(snapshot(1)))
 await save
 expect(cloud.snapshot?.revision).toBe(2)
})

it('reconciles a lost payment response independently of its closed form using the original operation', async () => {
 let fail = true
 const attempts: Record<string, unknown>[] = []
 const rpc = vi.fn<Rpc>(async (name, args) => {
  if (name === 'capycash_snapshot') return ok(snapshot())
  attempts.push(args!)
  if (fail) { fail = false; return { data: null, error: { message: 'network lost' } } }
  return ok(snapshot(1, true))
 })
 const cloud = new CloudWorkspace(rpc, () => true)
 await cloud.load()
 await expect(cloud.mutate('save_payment', { payment })).rejects.toThrow('could not be confirmed')
 expect(cloud.hasUnconfirmedSave).toBe(true)
 await expect(cloud.mutate('save_bill', { bill })).rejects.toThrow('previous save')
 await cloud.checkLastSave()
 expect(attempts).toHaveLength(2)
 expect(attempts[1]).toEqual(attempts[0])
 expect(cloud.hasUnconfirmedSave).toBe(false)
 expect(cloud.snapshot?.payments).toEqual([payment])
})

it('serializes overlapping calls and preserves tracking until the original completes', async () => {
 const mutation = deferred<Awaited<ReturnType<Rpc>>>()
 const rpc = vi.fn<Rpc>(async name => name === 'capycash_snapshot' ? ok(snapshot()) : mutation.promise)
 const cloud = new CloudWorkspace(rpc, () => true)
 await cloud.load()
 const first = cloud.mutate('save_payment', { payment })
 await expect(cloud.mutate('save_payment', { payment })).rejects.toThrow('current save')
 expect(rpc).toHaveBeenCalledTimes(2)
 mutation.resolve(ok(snapshot(1, true)))
 await first
 expect(cloud.hasUnconfirmedSave).toBe(false)
})

it('rejects stale account responses and never publishes them', async () => {
 let current = true
 const response = deferred<Awaited<ReturnType<Rpc>>>()
 const rpc = vi.fn<Rpc>(() => response.promise)
 const cloud = new CloudWorkspace(rpc, () => current)
 const loading = cloud.load()
 current = false
 response.resolve(ok(snapshot()))
 await expect(loading).rejects.toThrow('account changed')
 expect(cloud.snapshot).toBeUndefined()
 await expect(cloud.mutate('save_bill', { bill })).rejects.toThrow('account changed')
 expect(rpc).toHaveBeenCalledTimes(1)
})

it('refreshes a rejected full payment and exposes the latest balance for review', async () => {
 let reads = 0
 const rpc = vi.fn<Rpc>(async name => name === 'capycash_mutate'
  ? { data: null, error: { code: 'P0001', message: 'CAPYCASH_BALANCE_CHANGED' } }
  : ok({ ...snapshot(++reads === 1 ? 0 : 1), payments: reads === 1 ? [] : [{ ...payment, id: 'partial', amount: 2500 }] }))
 const cloud = new CloudWorkspace(rpc, () => true)
 await cloud.load()
 await expect(cloud.mutate('save_payment', { payment, requireFullBalance: true })).rejects.toMatchObject({ remaining: 7500, revision: 1, name: BalanceChangedError.name })
 expect(cloud.hasUnconfirmedSave).toBe(false)
})

it('submits the revision originally reviewed even after a background refresh', async () => {
 let reads = 0
 const rpc = vi.fn<Rpc>(async name => name === 'capycash_mutate'
  ? { data: null, error: { code: 'P0001', message: 'CAPYCASH_CONFLICT' } }
  : ok(snapshot(++reads === 1 ? 0 : 1)))
 const cloud = new CloudWorkspace(rpc, () => true)
 await cloud.load()
 const reviewed = cloud.snapshot!.revision
 await cloud.load()
 await expect(cloud.mutate('save_bill', { bill: { ...bill, name: 'Old edit' } }, reviewed)).rejects.toThrow('Close this form')
 expect(rpc.mock.calls.find(([name]) => name === 'capycash_mutate')?.[1]?.expected_revision).toBe(0)
 expect(cloud.snapshot?.revision).toBe(1)
})

it('does not send cloud writes offline and rejects unsafe snapshot numbers', async () => {
 const rpc = vi.fn<Rpc>(async () => ok(snapshot()))
 const cloud = new CloudWorkspace(rpc, () => true)
 await cloud.load()
 vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
 await expect(cloud.mutate('save_payment', { payment })).rejects.toThrow('internet connection')
 expect(rpc).toHaveBeenCalledTimes(1)
 expect(() => parseSnapshot({ ...snapshot(), revision: Number.MAX_SAFE_INTEGER + 1 })).toThrow()
 expect(() => parseSnapshot({ ...snapshot(), payments: [{ ...payment, amount: 10001 }] })).toThrow()
})

it('shows the server retry message without discarding the last loaded records',async()=>{
 const rpc=vi.fn<Rpc>().mockResolvedValueOnce(ok(snapshot())).mockResolvedValue({data:null,error:{code:'CAPYCASH_RATE_LIMITED',details:'23'}})
 const cloud=new CloudWorkspace(rpc,()=>true)
 await cloud.load()
 await expect(cloud.load()).rejects.toThrow('Try again in 23 seconds')
 expect(cloud.snapshot).toEqual(snapshot())
})

it('treats a new throttled save as not started and does not trigger extra reads',async()=>{
 const rpc=vi.fn<Rpc>().mockResolvedValueOnce(ok(snapshot())).mockResolvedValueOnce({data:null,error:{code:'CAPYCASH_RATE_LIMITED',details:'23'}}).mockResolvedValue(ok(snapshot(1)))
 const cloud=new CloudWorkspace(rpc,()=>true)
 await cloud.load()
 await expect(cloud.mutate('save_bill',{bill})).rejects.toThrow('Try again in 23 seconds')
 expect(cloud.hasUnconfirmedSave).toBe(false)
 expect(cloud.snapshot).toEqual(snapshot())
 expect(rpc).toHaveBeenCalledTimes(2)
 await cloud.mutate('save_bill',{bill:{...bill,name:'Updated'}})
 expect(cloud.snapshot?.revision).toBe(1)
})

it('keeps the original operation when a previously uncertain save is rate limited on retry',async()=>{
 const rpc=vi.fn<Rpc>().mockResolvedValueOnce(ok(snapshot()))
  .mockResolvedValueOnce({data:null,error:{message:'response lost'}})
  .mockResolvedValueOnce({data:null,error:{code:'CAPYCASH_RATE_LIMITED',details:'23'}})
  .mockResolvedValue(ok(snapshot(1,true)))
 const cloud=new CloudWorkspace(rpc,()=>true)
 await cloud.load()
 await expect(cloud.mutate('save_payment',{payment})).rejects.toThrow('could not be confirmed')
 await expect(cloud.checkLastSave()).rejects.toThrow('Try again in 23 seconds')
 expect(cloud.hasUnconfirmedSave).toBe(true)
 await cloud.checkLastSave()
 expect(rpc.mock.calls[1][1]).toEqual(rpc.mock.calls[2][1])
 expect(rpc.mock.calls[1][1]).toEqual(rpc.mock.calls[3][1])
 expect(cloud.hasUnconfirmedSave).toBe(false)
})
