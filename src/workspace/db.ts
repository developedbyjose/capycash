import Dexie, { type EntityTable } from 'dexie'
import { billSchema, paymentSchema, parseBackup, remaining, type Bill, type Payment } from '../domain'
export const db = new Dexie('talabuddy') as Dexie & {bills:EntityTable<Bill,'id'>; payments:EntityTable<Payment,'id'>}
db.version(1).stores({bills:'id, dueDate',payments:'id, billId, date'})
db.version(2).stores({bills:'id, dueDate',payments:'id, billId, date'}).upgrade(async transaction=>{
 for(const table of ['bills','payments'])await transaction.table(table).toCollection().modify(record=>{record.createdAt=null;record.updatedAt=null})
})
export async function saveBill(input:Bill) {
 const bill=billSchema.parse(input)
 await db.transaction('rw',db.bills,db.payments,async()=>{
  if(remaining(bill,await db.payments.where('billId').equals(bill.id).toArray())<0)throw new Error('Bill amount cannot be lower than payments already recorded.')
  const others=await db.bills.toArray()
  if(!Number.isSafeInteger(others.filter(b=>b.id!==bill.id).reduce((sum,b)=>sum+b.amount,bill.amount)))throw new Error('Total amount is too large.')
  const existing=await db.bills.get(bill.id),now=new Date(Math.max(Date.now(),Date.parse(existing?.createdAt??'')||0,Date.parse(existing?.updatedAt??'')||0)).toISOString()
  await db.bills.put({...bill,createdAt:existing?existing.createdAt??null:now,updatedAt:now})
 })
}
export class BalanceChangedError extends Error {
 constructor(public remaining:number, public revision?:number){super('The remaining balance changed. Review the updated amount and confirm again.');this.name='BalanceChangedError'}
}
export async function savePayment(input:Payment, options?:{requireFullBalance?:boolean}) {
 const payment=paymentSchema.parse(input)
 await db.transaction('rw',db.bills,db.payments,async()=>{
  const bill=await db.bills.get(payment.billId)
  if(!bill)throw new Error('The bill could not be found.')
  const existing=await db.payments.get(payment.id)
  if(existing&&existing.billId!==payment.billId)throw new Error('A payment cannot be moved to another bill.')
  const others=(await db.payments.where('billId').equals(bill.id).toArray()).filter(p=>p.id!==payment.id)
  const balance=remaining(bill,others)
  if(options?.requireFullBalance&&existing)throw new Error('This full payment has already been recorded.')
  if(options?.requireFullBalance&&payment.amount!==balance)throw new BalanceChangedError(balance)
  if(payment.amount>balance)throw new Error('Payment exceeds the remaining balance.')
  const now=new Date(Math.max(Date.now(),Date.parse(existing?.createdAt??'')||0,Date.parse(existing?.updatedAt??'')||0)).toISOString()
  await db.payments.put({...payment,createdAt:existing?existing.createdAt??null:now,updatedAt:now})
 })
}
export async function removePayment(id:string) {await db.payments.delete(id)}
export async function restoreBackup(input:unknown) {const data=parseBackup(input);await db.transaction('rw',db.bills,db.payments,async()=>{await db.bills.clear();await db.payments.clear();await db.bills.bulkAdd(data.bills);await db.payments.bulkAdd(data.payments)})}
export async function exportBackup() {return db.transaction('r',db.bills,db.payments,async()=>({version:1 as const,bills:await db.bills.toArray(),payments:await db.payments.toArray()}))}
