import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db, saveBill, savePayment, removePayment, restoreBackup, exportBackup } from './db'
import { remaining, type Bill } from '../domain'
const bill: Bill={id:'b',name:'Demo Credit Card',category:'Credit card',amount:1800000,dueDate:'2026-11-26',notes:''}
beforeEach(async()=>{await db.bills.clear();await db.payments.clear()})
describe('transactional storage',()=>{
 it('persists, edits, deletes payments and enforces the remaining balance',async()=>{
  await saveBill(bill)
  await savePayment({id:'p',billId:'b',amount:700000,date:'2026-11-25'})
  expect(remaining(bill,await db.payments.toArray())).toBe(1100000)
  await expect(savePayment({id:'x',billId:'b',amount:1100001,date:'2026-11-25'})).rejects.toThrow()
  await expect(saveBill({...bill,amount:1})).rejects.toThrow()
  await savePayment({id:'p',billId:'b',amount:1800000,date:'2026-11-25'})
  expect(remaining(bill,await db.payments.toArray())).toBe(0)
  await removePayment('p')
  expect(remaining(bill,await db.payments.toArray())).toBe(bill.amount)
 })
 it('rejects an orphan payment',async()=>{
  await expect(savePayment({id:'p',billId:'absent',amount:100,date:'2026-11-25'})).rejects.toThrow()
 })
 it('rejects invalid restores before deleting existing data',async()=>{
  await saveBill(bill)
  await expect(restoreBackup({version:1,bills:[],payments:[{id:'x',billId:'missing',amount:1,date:'2026-11-25'}]})).rejects.toThrow()
  expect(await db.bills.count()).toBe(1)
 })
 it('restores both tables and survives a database close/reopen',async()=>{
  await restoreBackup({version:1,bills:[bill],payments:[{id:'p',billId:'b',amount:700000,date:'2026-11-25'}]})
  db.close(); await db.open()
  expect(await db.bills.get('b')).toEqual(bill)
  expect(remaining(bill,await db.payments.toArray())).toBe(1100000)
 })
})

describe('full-payment confirmation',()=>{
 it('pays an untouched bill in full on the selected date',async()=>{
  await saveBill(bill)
  await savePayment({id:'full',billId:'b',amount:1800000,date:'2026-11-24'},{requireFullBalance:true})
  expect(remaining(bill,await db.payments.toArray())).toBe(0)
  expect((await db.payments.get('full'))?.date).toBe('2026-11-24')
 })
 it('rejects a stale confirmation even when its amount is below the new balance',async()=>{
  await saveBill(bill)
  await savePayment({id:'partial',billId:'b',amount:700000,date:'2026-11-25'})
  const stale=1100000
  await removePayment('partial')
  await expect(savePayment({id:'full',billId:'b',amount:stale,date:'2026-11-26'},{requireFullBalance:true})).rejects.toMatchObject({remaining:1800000})
  expect(await db.payments.count()).toBe(0)
 })
 it('records only one of two concurrent confirmations',async()=>{
  await saveBill(bill)
  await savePayment({id:'partial',billId:'b',amount:700000,date:'2026-11-25'})
  const results=await Promise.allSettled(['a','b'].map(id=>savePayment({id,billId:'b',amount:1100000,date:'2026-11-26'},{requireFullBalance:true})))
  expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1)
  expect(await db.payments.count()).toBe(2)
  expect(remaining(bill,await db.payments.toArray())).toBe(0)
 })
})

it('stamps new records, preserves creation on edits and gives duplicates fresh times',async()=>{
 vi.useFakeTimers({toFake:['Date']})
 vi.setSystemTime(new Date('2026-12-28T09:00:00.000Z'))
 try{
  await saveBill(bill)
  await savePayment({id:'p',billId:bill.id,amount:1,date:'2026-01-01'})
  vi.setSystemTime(new Date('2026-12-28T10:00:00.000Z'))
  await saveBill({...bill,name:'Edited'})
  await savePayment({id:'p',billId:bill.id,amount:2,date:'2026-01-01'})
  for(const record of [(await db.bills.get(bill.id))!, (await db.payments.get('p'))!]){
   expect(record.createdAt).toBe('2026-12-28T09:00:00.000Z')
   expect(record.updatedAt).toBe('2026-12-28T10:00:00.000Z')
  }
  await saveBill({...bill,id:'duplicate',createdAt:'2020-01-01T00:00:00Z'})
  expect((await db.bills.get('duplicate'))?.createdAt).toBe('2026-12-28T10:00:00.000Z')
  const backup=await exportBackup()
  await restoreBackup(backup)
  expect(await exportBackup()).toEqual(backup)
 }finally{vi.useRealTimers()}
})
it('upgrades version 1 guest records without inventing historical timestamps',async()=>{
 await db.delete()
 const legacy=new Dexie('talabuddy')
 legacy.version(1).stores({bills:'id, dueDate',payments:'id, billId, date'})
 await legacy.table('bills').put(bill)
 await legacy.table('payments').put({id:'p',billId:bill.id,amount:1,date:'2026-01-01'})
 legacy.close()
 await db.open()
 expect(await db.bills.get(bill.id)).toEqual({...bill,createdAt:null,updatedAt:null})
 expect((await db.payments.get('p'))?.createdAt).toBeNull()
 await saveBill({...bill,name:'Edited legacy'})
 expect((await db.bills.get(bill.id))?.createdAt).toBeNull()
 expect((await db.bills.get(bill.id))?.updatedAt).toEqual(expect.any(String))
})

it('keeps restored timestamps valid when the device clock moves backward',async()=>{
 const createdAt='2030-01-01T00:00:00.000Z',updatedAt='2030-01-02T00:00:00.000Z'
 await restoreBackup({version:1,bills:[{...bill,createdAt,updatedAt}],payments:[{id:'p',billId:bill.id,amount:1,date:'2026-01-01',createdAt,updatedAt}]})
 vi.useFakeTimers({toFake:['Date']})
 vi.setSystemTime(new Date('2026-12-28T09:00:00Z'))
 try{
  await saveBill({...bill,name:'Edited'})
  await savePayment({id:'p',billId:bill.id,amount:2,date:'2026-01-01'})
  const backup=await exportBackup()
  expect(backup.bills[0]).toMatchObject({createdAt,updatedAt})
  expect(backup.payments[0]).toMatchObject({createdAt,updatedAt})
  await restoreBackup(backup)
 }finally{vi.useRealTimers()}
})
