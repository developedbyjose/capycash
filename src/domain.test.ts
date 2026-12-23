import { describe, it, expect } from 'vitest'
import { billSchema, paymentSchema, remaining, paymentStatus, dueStatus, parseBackup, calendarEvent, toCentavos, addDays, nextMonth, type Bill, type Payment } from './domain'
const bill: Bill = { id:'demo-card', name:'Demo Credit Card', category:'Credit card', amount:1800000, dueDate:'2026-11-26', notes:'' }
const payment: Payment = { id:'p1', billId:'demo-card', amount:700000, date:'2026-11-25' }
const backup = () => ({ version:1, bills:[bill], payments:[payment] })
describe('money and statuses', () => {
 it('computes the exact Demo partial balance and paid status', () => {
  expect(remaining(bill,[payment])).toBe(1100000)
  expect(paymentStatus(bill,[payment])).toBe('Partially paid')
  expect(remaining(bill,[payment,{...payment,id:'p2',amount:1100000}])).toBe(0)
  expect(paymentStatus(bill,[{...payment,amount:1800000}])).toBe('Paid')
 })
 it('parses decimal pesos without rounding ambiguous input', () => {
  expect(toCentavos('18,000.00')).toBe(1800000)
  for (const value of ['1.001','-5','1e3','NaN','0','1,2','900719925474099']) expect(() => toCentavos(value)).toThrow()
 })
 it('separates due status from payment status', () => {
  expect(dueStatus(bill,[payment],'2026-11-25')).toBe('Upcoming')
  expect(dueStatus(bill,[payment],'2026-11-26')).toBe('Due today')
  expect(dueStatus(bill,[payment],'2026-11-27')).toBe('Overdue')
  expect(dueStatus(bill,[{...payment,amount:bill.amount}],'2026-11-27')).toBe('Paid')
 })
 it('rejects invalid dates, unsafe money and empty bill names', () => {
  expect(billSchema.safeParse({...bill,dueDate:'2026-02-29'}).success).toBe(false)
  expect(billSchema.safeParse({...bill,dueDate:'2028-02-29'}).success).toBe(true)
  expect(billSchema.safeParse({...bill,name:' '}).success).toBe(false)
  expect(paymentSchema.safeParse({...payment,amount:0}).success).toBe(false)
  expect(paymentSchema.safeParse({...payment,amount:Number.MAX_SAFE_INTEGER+1}).success).toBe(false)
 })
})
describe('backups', () => {
 it('accepts a complete valid backup', () => expect(parseBackup(backup())).toEqual(backup()))
 it('rejects bad version, duplicate ids, orphans, invalid dates and overpayments', () => {
  const invalid = [ {...backup(),version:2}, {...backup(),bills:[bill,bill]}, {...backup(),payments:[payment,payment]}, {...backup(),payments:[{...payment,billId:'missing'}]}, {...backup(),payments:[{...payment,amount:bill.amount+1}]}, {...backup(),bills:[{...bill,dueDate:'2026-13-01'}]} ]
  for (const data of invalid) expect(()=>parseBackup(data)).toThrow()
 })
})
describe('date-only calendar', () => {
 it('handles leap days, year rollover and month end duplication', () => {
  expect(addDays('2026-12-31',1)).toBe('2027-01-01')
  expect(addDays('2028-02-28',1)).toBe('2028-02-29')
  expect(nextMonth('2026-01-31')).toBe('2026-02-28')
 })
 it('escapes text, exports an all-day local due date and two alarms', () => {
  const result=calendarEvent({...bill,name:'Card, A;B\nHello'})
  expect(result).toContain('DTSTART;VALUE=DATE:20261126')
  expect(result).toContain('DTEND;VALUE=DATE:20261127')
  expect(result).toContain('Card\\, A\\;B\\nHello')
  expect(result).toContain('TRIGGER:-P1D')
  expect(result).toContain('TRIGGER:PT0S')
  expect(result.match(/BEGIN:VALARM/g)).toHaveLength(2)
  expect(result).not.toContain('\nSUMMARY:Hello')
 })
})
it('can restore a valid export with more than 10,000 bills',()=>{
 const bills=Array.from({length:10001},(_,i)=>({...bill,id:`bill-${i}`}))
 expect(parseBackup({version:1,bills,payments:[]}).bills).toHaveLength(10001)
})
it('round-trips large safe amounts without losing a cent',async()=>{
 const {moneyInput}=await import('./domain')
 const value=9007199254740960
 expect(moneyInput(value)).toBe('90071992547409.60')
 expect(toCentavos(moneyInput(value))).toBe(value)
 expect((await import('./domain')).formatMoney(value)).toBe('₱90,071,992,547,409.60')
 expect(toCentavos('90071992547409.91')).toBe(Number.MAX_SAFE_INTEGER)
 expect(()=>toCentavos('90071992547409.92')).toThrow()
})
