import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, saveBill, savePayment, removePayment, restoreBackup } from './db'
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
