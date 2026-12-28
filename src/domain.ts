import { z } from 'zod'
export const categories = ['Credit card', 'Utilities', 'Loan', 'Subscription', 'Other'] as const
const validDate = (value:string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '1900-01-01' && value <= '9999-12-31' && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0,10) === value
export const dateSchema = z.string().refine(validDate,'Enter a valid date')
const money = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const timestampSchema = z.iso.datetime({offset:true}).transform(value=>new Date(value).toISOString()).nullable().optional()
const timestamps = {createdAt:timestampSchema,updatedAt:timestampSchema}
const validTimestamps=(record:{createdAt?:string|null;updatedAt?:string|null})=>!record.createdAt||!record.updatedAt||record.updatedAt>=record.createdAt
export const billSchema = z.object({...timestamps,id:z.string().min(1).max(100),name:z.string().trim().min(1,'Enter a name').max(100),category:z.enum(categories),amount:money,dueDate:dateSchema,notes:z.string().max(1000)}).refine(validTimestamps,'Update time cannot precede creation time')
export const paymentSchema = z.object({...timestamps,id:z.string().min(1).max(100),billId:z.string().min(1).max(100),amount:money,date:dateSchema}).refine(validTimestamps,'Update time cannot precede creation time')
export type Bill = z.infer<typeof billSchema>
export type Payment = z.infer<typeof paymentSchema>
export const backupSchema = z.object({version:z.literal(1),bills:z.array(billSchema),payments:z.array(paymentSchema)})
export type Backup = z.infer<typeof backupSchema>
export function toCentavos(input:string):number {
 const value = input.trim()
 if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) throw new Error('Enter a positive amount with at most two decimal places.')
 const [whole,fraction=''] = value.replaceAll(',','').split('.')
 const amount=Number(BigInt(whole)*100n + BigInt(fraction.padEnd(2,'0')))
 if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Enter a valid positive amount.')
 return amount
}
export const moneyInput=(amount:number)=>`${BigInt(amount)/100n}.${String(BigInt(amount)%100n).padStart(2,'0')}`
export const formatMoney=(amount:number)=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).formatToParts(BigInt(amount)/100n).map(part=>part.type==='fraction'?String(BigInt(amount)%100n).padStart(2,'0'):part.value).join('')
export function remaining(bill:Bill,payments:Payment[]) {return bill.amount-payments.filter(p=>p.billId===bill.id).reduce((sum,p)=>sum+p.amount,0)}
// Legacy records have no recorded time; their actual payment date is the best available fallback.
export const paymentRecordedTime=(payment:Payment)=>Date.parse(payment.createdAt??`${payment.date}T00:00:00Z`)
export const comparePayments=(a:Payment,b:Payment)=>paymentRecordedTime(b)-paymentRecordedTime(a)||a.id.localeCompare(b.id)
export function sortBills(bills:Bill[],payments:Payment[]) {
 const latest=new Map<string,number>()
 for(const payment of payments)latest.set(payment.billId,Math.max(latest.get(payment.billId)??-Infinity,paymentRecordedTime(payment)))
 const balances=new Map(bills.map(bill=>[bill.id,remaining(bill,payments)]))
 return [...bills].sort((a,b)=>{
  const aPaid=balances.get(a.id)===0,bPaid=balances.get(b.id)===0
  if(aPaid!==bPaid)return aPaid?1:-1
  return (aPaid?(latest.get(b.id)??0)-(latest.get(a.id)??0):a.dueDate.localeCompare(b.dueDate))||a.id.localeCompare(b.id)
 })
}
export function paymentStatus(bill:Bill,payments:Payment[]) {const balance=remaining(bill,payments);return balance===0?'Paid':balance===bill.amount?'Unpaid':'Partially paid'}
export function today() {const now=new Date();return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`}
export function addDays(date:string,days:number) {const d=new Date(`${date}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
export function nextMonth(date:string) {const d=new Date(`${date}T12:00:00Z`);const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,end));return d.toISOString().slice(0,10)}
export function dueStatus(bill:Bill,payments:Payment[],date=today()) {return remaining(bill,payments)===0?'Paid':bill.dueDate<date?'Overdue':bill.dueDate===date?'Due today':'Upcoming'}
export const displayDate=(date:string)=>new Intl.DateTimeFormat('en-PH',{month:'short',day:'numeric',year:'numeric'}).format(new Date(`${date}T12:00:00`))
export function parseBackup(input:unknown):Backup {
 const data=backupSchema.parse(input)
 const amounts=new Map(data.bills.map(b=>[b.id,BigInt(b.amount)]));const paymentIds=new Set(data.payments.map(p=>p.id))
 if(amounts.size!==data.bills.length||paymentIds.size!==data.payments.length)throw new Error('Backup contains duplicate records.')
 const sums=new Map<string,bigint>()
 for(const p of data.payments){
  if(!amounts.has(p.billId))throw new Error('Backup contains a payment without a bill.')
  const sum=(sums.get(p.billId)??0n)+BigInt(p.amount)
  if(sum>amounts.get(p.billId)!)throw new Error('Backup contains an overpaid bill.')
  sums.set(p.billId,sum)
 }
 const total=data.bills.reduce((sum,b)=>sum+BigInt(b.amount),0n)
 if(total>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('Backup total is too large.')
 return data
}
function escapeICS(text:string) {return text.replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,')}
export function calendarEvent(bill:Bill) {
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//CapyCash//Bills//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT',`UID:${bill.id.replace(/[^a-zA-Z0-9-]/g,'')}@talabuddy`,`DTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'')}`,`DTSTART;VALUE=DATE:${bill.dueDate.replaceAll('-','')}`,`DTEND;VALUE=DATE:${addDays(bill.dueDate,1).replaceAll('-','')}`,`SUMMARY:${escapeICS(`Pay ${bill.name}`)}`,`DESCRIPTION:${escapeICS(`Bill amount: ${formatMoney(bill.amount)}. Check CapyCash for the latest remaining balance.`)}`,...['-P1D','PT0S'].flatMap(trigger=>['BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${escapeICS(`Payment due: ${bill.name}`)}`,`TRIGGER:${trigger}`,'END:VALARM']),'END:VEVENT','END:VCALENDAR']
 // RFC 5545 folding counts UTF-8 octets, not JavaScript characters.
 return lines.map(line=>{let result='',length=0;for(const char of line){const size=new TextEncoder().encode(char).length;if(length+size>75){result+='\r\n ';length=1}result+=char;length+=size}return result}).join('\r\n')+'\r\n'
}
export function downloadFile(name:string,text:string,type:string) {const url=URL.createObjectURL(new Blob([text],{type}));const anchor=document.createElement('a');anchor.href=url;anchor.download=name;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
