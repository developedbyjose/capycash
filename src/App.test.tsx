// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { beforeAll, beforeEach, afterEach, expect, it, vi } from 'vitest'
import { render, screen, waitFor, cleanup, within, act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { db } from './workspace/db'
import * as storage from './workspace/db'
import { today } from './domain'
beforeAll(()=>{HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')};HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')};Element.prototype.scrollIntoView=function(){}})
beforeEach(async()=>{await db.bills.clear();await db.payments.clear()})
afterEach(cleanup)
it('lets a user add a bill, record a partial payment, edit it and duplicate a clean billing cycle',async()=>{
 const user=userEvent.setup()
 render(<MemoryRouter><App/></MemoryRouter>)
 await screen.findByText('No bills yet')
 await user.click(screen.getByRole('button',{name:'Add your first bill'}))
 let dialog=screen.getByRole('dialog')
 await user.type(within(dialog).getByLabelText('Bill name'),'Demo Credit Card')
 await user.type(within(dialog).getByLabelText('Amount due (₱)'),'18000.00')
 await user.click(within(dialog).getByRole('button',{name:'Add bill'}))
 await screen.findByRole('button',{name:'View Demo Credit Card'})
 await user.click(screen.getByRole('button',{name:'Record payment'}))
 dialog=screen.getByRole('dialog')
 await user.type(within(dialog).getByLabelText('Payment amount (₱)'),'7000')
 await user.click(within(dialog).getByRole('button',{name:'Record payment'}))
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 expect(await db.payments.count()).toBe(1)
 await user.click(screen.getByRole('button',{name:'View Demo Credit Card'}))
 dialog=screen.getByRole('dialog')
 expect(within(dialog).getByText('₱11,000.00')).toBeTruthy()
 await user.click(within(dialog).getByRole('button',{name:/Edit payment/}))
 dialog=screen.getByRole('dialog')
 await user.clear(within(dialog).getByLabelText('Payment amount (₱)'))
 await user.type(within(dialog).getByLabelText('Payment amount (₱)'),'10000')
 await user.click(within(dialog).getByRole('button',{name:'Save payment'}))
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 expect((await db.payments.toArray())[0].amount).toBe(1000000)
 await user.click(screen.getByRole('button',{name:'View Demo Credit Card'}))
 await user.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Duplicate bill'}))
 dialog=screen.getByRole('dialog')
 await user.click(within(dialog).getByRole('button',{name:'Add bill'}))
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 const bills=await db.bills.toArray()
 expect(bills).toHaveLength(2)
 const paid=(await db.payments.toArray())[0]
 expect(bills.filter(b=>b.id!==paid.billId)).toHaveLength(1)
 expect(bills.find(b=>b.id===paid.billId)?.dueDate).toBe(today())
})
it('shows upcoming reminders and calendar actions from the overview',async()=>{
 await db.bills.put({id:'b',name:'Internet',category:'Utilities',amount:10000,dueDate:today(),notes:''})
 const user=userEvent.setup();render(<MemoryRouter><App/></MemoryRouter>)
 await screen.findByRole('button',{name:'View Internet'})
 await user.click(screen.getByRole('button',{name:/bills needing attention/}))
 const dialog=screen.getByRole('dialog')
 expect(within(dialog).getByText('Due today')).toBeTruthy()
 expect(within(dialog).getByText('Internet')).toBeTruthy()
 expect(within(dialog).getByRole('button',{name:'Add Internet to calendar'})).toBeTruthy()
})

it('requires an explicit payment date for the sample',async()=>{
 const user=userEvent.setup();render(<MemoryRouter><App/></MemoryRouter>)
 await screen.findByText('No bills yet')
 await user.click(screen.getByRole('button',{name:'Add sample bill'}))
 expect((within(screen.getByRole('dialog')).getByLabelText('Actual payment date') as HTMLInputElement).value).toBe('')
})
it('shows restore failure inside the confirmation dialog',async()=>{
 const user=userEvent.setup();render(<MemoryRouter initialEntries={['/settings']}><App/></MemoryRouter>)
 const file=new File([JSON.stringify({version:1,bills:[],payments:[]})],'backup.json',{type:'application/json'})
 Object.defineProperty(file,'text',{value:async()=>JSON.stringify({version:1,bills:[],payments:[]})})
 await user.upload(await screen.findByLabelText('Import backup'),file)
 const dialog=await screen.findByRole('dialog')
 const spy=vi.spyOn(storage,'restoreBackup').mockRejectedValueOnce(new Error('Storage unavailable'))
 await user.click(within(dialog).getByRole('button',{name:'Replace & restore'}))
 expect(await within(dialog).findByRole('alert')).toBeTruthy()
 spy.mockRestore()
})
it('shows delete failure inside bill details',async()=>{
 await db.bills.put({id:'b',name:'Internet',category:'Utilities',amount:10000,dueDate:today(),notes:''})
 await db.payments.put({id:'p',billId:'b',amount:100,date:today()})
 const user=userEvent.setup();render(<MemoryRouter><App/></MemoryRouter>)
 await user.click(await screen.findByRole('button',{name:'View Internet'}))
 const dialog=screen.getByRole('dialog')
 const confirmSpy=vi.spyOn(window,'confirm').mockReturnValue(true)
 const spy=vi.spyOn(storage,'removePayment').mockRejectedValueOnce(new Error('Could not delete'))
 await user.click(within(dialog).getByRole('button',{name:/Delete payment/}))
 expect(await within(dialog).findByRole('alert')).toBeTruthy()
 spy.mockRestore();confirmSpy.mockRestore()
})

it('confirms the remaining balance, records once, and removes full-payment actions',async()=>{
 await db.bills.put({id:'b',name:'Demo Credit Card',category:'Credit card',amount:1800000,dueDate:today(),notes:''})
 await db.payments.put({id:'partial',billId:'b',amount:700000,date:today()})
 const user=userEvent.setup();render(<MemoryRouter><App/></MemoryRouter>)
 await user.click(await screen.findByRole('button',{name:'Record full payment'}))
 const dialog=screen.getByRole('dialog')
 const amount=within(dialog).getByLabelText('Payment amount (₱)') as HTMLInputElement
 expect(amount.value).toBe('11000.00');expect(amount.readOnly).toBe(true)
 expect(await db.payments.count()).toBe(1)
 await user.clear(within(dialog).getByLabelText('Actual payment date'))
 await user.type(within(dialog).getByLabelText('Actual payment date'),'2026-11-24')
 const button=within(dialog).getByRole('button',{name:'Confirm full payment'})
 await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false))
 await user.dblClick(button)
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 expect(await db.payments.count()).toBe(2)
 expect((await db.payments.filter(p=>p.id!=='partial').first())?.amount).toBe(1100000)
 expect((await db.payments.filter(p=>p.id!=='partial').first())?.date).toBe('2026-11-24')
 await waitFor(()=>expect(screen.queryByRole('button',{name:'Record full payment'})).toBeNull())
})
it('validates payment limits immediately and leaves rejected amounts unsaved',async()=>{
 await db.bills.put({id:'b',name:'Demo Credit Card',category:'Credit card',amount:1800000,dueDate:today(),notes:''})
 await db.payments.put({id:'partial',billId:'b',amount:700000,date:today()})
 const user=userEvent.setup();render(<MemoryRouter><App/></MemoryRouter>)
 await user.click(await screen.findByRole('button',{name:'Record payment'}))
 const dialog=screen.getByRole('dialog'),input=within(dialog).getByLabelText('Payment amount (₱)'),button=within(dialog).getByRole('button',{name:'Record payment'}) as HTMLButtonElement
 for(const invalid of ['11000.01','0','-1','1.001']){
  await user.clear(input);await user.type(input,invalid)
  await waitFor(()=>expect(button.disabled).toBe(true))
  expect(within(dialog).getByRole('alert')).toBeTruthy()
  expect(await db.payments.count()).toBe(1)
 }
 await user.clear(input);await user.type(input,'11000.00')
 await waitFor(()=>expect(button.disabled).toBe(false))
 await user.click(button)
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 expect(await db.payments.count()).toBe(2)
})
it('canceling full payment records nothing',async()=>{
 await db.bills.put({id:'b',name:'Internet',category:'Utilities',amount:10000,dueDate:today(),notes:''})
 const user=userEvent.setup();render(<MemoryRouter><App/></MemoryRouter>)
 await user.click(await screen.findByRole('button',{name:'Record full payment'}))
 await user.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Cancel'}))
 expect(await db.payments.count()).toBe(0)
})

it('requires review of the new balance after another payment changes an open full-payment dialog',async()=>{
 await db.bills.put({id:'b',name:'Internet',category:'Utilities',amount:10000,dueDate:today(),notes:''})
 const user=userEvent.setup();render(<MemoryRouter><App/></MemoryRouter>)
 await user.click(await screen.findByRole('button',{name:'Record full payment'}))
 const dialog=screen.getByRole('dialog')
 expect((within(dialog).getByLabelText('Payment amount (₱)') as HTMLInputElement).value).toBe('100.00')
 await act(async()=>{await storage.savePayment({id:'other',billId:'b',amount:1000,date:today()})})
 await waitFor(()=>expect((within(dialog).getByLabelText('Payment amount (₱)') as HTMLInputElement).value).toBe('90.00'))
 expect(within(dialog).getByRole('alert').textContent).toContain('confirm again')
 expect(await db.payments.count()).toBe(1)
 const confirmButton=within(dialog).getByRole('button',{name:'Confirm full payment'})
 await waitFor(()=>expect((confirmButton as HTMLButtonElement).disabled).toBe(false))
 await user.click(confirmButton)
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 expect((await db.payments.filter(p=>p.id!=='other').first())?.amount).toBe(9000)
})
it('allows payment edits up to the balance excluding the original payment',async()=>{
 await db.bills.put({id:'b',name:'Internet',category:'Utilities',amount:10000,dueDate:today(),notes:''})
 await db.payments.bulkAdd([{id:'p',billId:'b',amount:4000,date:today()},{id:'q',billId:'b',amount:1000,date:today()}])
 const user=userEvent.setup();render(<MemoryRouter><App/></MemoryRouter>)
 await user.click(await screen.findByRole('button',{name:'View Internet'}))
 await user.click(within(screen.getByRole('dialog')).getByRole('button',{name:/Edit payment ₱40.00/}))
 const dialog=screen.getByRole('dialog'),input=within(dialog).getByLabelText('Payment amount (₱)'),button=within(dialog).getByRole('button',{name:'Save payment'}) as HTMLButtonElement
 await user.clear(input);await user.type(input,'90.01')
 await waitFor(()=>expect(button.disabled).toBe(true))
 expect((await db.payments.get('p'))?.amount).toBe(4000)
 await user.clear(input);await user.type(input,'90.00')
 await waitFor(()=>expect(button.disabled).toBe(false))
 await user.click(button)
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 expect((await db.payments.get('p'))?.amount).toBe(9000)
})
it('shows full-payment storage errors without closing or saving',async()=>{
 await db.bills.put({id:'b',name:'Internet',category:'Utilities',amount:10000,dueDate:today(),notes:''})
 const user=userEvent.setup();render(<MemoryRouter><App/></MemoryRouter>)
 await user.click(await screen.findByRole('button',{name:'View Internet'}))
 await user.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Record full payment'}))
 const dialog=screen.getByRole('dialog'),button=within(dialog).getByRole('button',{name:'Confirm full payment'}) as HTMLButtonElement
 await waitFor(()=>expect(button.disabled).toBe(false))
 const spy=vi.spyOn(storage,'savePayment').mockRejectedValueOnce(new Error('Could not save'))
 try{
  await user.click(button)
  expect((await within(dialog).findByRole('alert')).textContent).toContain('Could not save')
  expect(await db.payments.count()).toBe(0)
 }finally{spy.mockRestore()}
})

it('keeps full-payment confirmation open through every dismissal path while saving',async()=>{
 await db.bills.put({id:'b',name:'Internet',category:'Utilities',amount:10000,dueDate:today(),notes:''})
 const user=userEvent.setup();render(<MemoryRouter><App/></MemoryRouter>)
 await user.click(await screen.findByRole('button',{name:'Record full payment'}))
 const dialog=screen.getByRole('dialog'),button=within(dialog).getByRole('button',{name:'Confirm full payment'}) as HTMLButtonElement
 await waitFor(()=>expect(button.disabled).toBe(false))
 const actualSave=storage.savePayment
 let release!:()=>void
 const pending=new Promise<void>(resolve=>{release=resolve})
 const spy=vi.spyOn(storage,'savePayment').mockImplementationOnce(async(...args)=>{await pending;return actualSave(...args)})
 let closeDisabled=false,cancelPrevented=false,stayedOpen=false
 try{
  await user.click(button)
  await within(dialog).findByRole('button',{name:'Saving…'})
  closeDisabled=(within(dialog).getByRole('button',{name:'Close dialog'}) as HTMLButtonElement).disabled
  const cancelEvent=new Event('cancel',{cancelable:true})
  fireEvent(dialog,cancelEvent)
  cancelPrevented=cancelEvent.defaultPrevented
  stayedOpen=screen.queryByRole('dialog')===dialog
  if(stayedOpen){await user.click(dialog);stayedOpen=screen.queryByRole('dialog')===dialog}
 }finally{
  await act(async()=>{release();await pending})
  await waitFor(async()=>expect(await db.payments.count()).toBe(1))
  spy.mockRestore()
 }
 expect(closeDisabled).toBe(true)
 expect(cancelPrevented).toBe(true)
 expect(stayedOpen).toBe(true)
})

it('puts overdue bills before upcoming bills on the overview',async()=>{
 await db.bills.bulkPut([
  {id:'future',name:'Future bill',category:'Utilities',amount:10000,dueDate:'9999-01-01',notes:''},
  {id:'late',name:'Overdue bill',category:'Utilities',amount:10000,dueDate:'2000-01-01',notes:''},
 ])
 render(<MemoryRouter><App/></MemoryRouter>)
 await screen.findByRole('button',{name:'View Overdue bill'})
 expect(screen.getAllByRole('button',{name:/^View .*bill$/}).map(button=>button.getAttribute('aria-label'))).toEqual(['View Overdue bill','View Future bill'])
})

it('opens Bills with working search and filters without overview panels',async()=>{
 await db.bills.bulkPut([
  {id:'internet',name:'Internet',category:'Utilities',amount:10000,dueDate:'2000-01-01',notes:''},
  {id:'rent',name:'Rent',category:'Utilities',amount:20000,dueDate:'9999-01-01',notes:''},
 ])
 const user=userEvent.setup()
 render(<MemoryRouter initialEntries={['/bills']}><App/></MemoryRouter>)
 await screen.findByRole('button',{name:'View Internet'})
 expect(screen.queryByText('Total left to pay')).toBeNull()
 expect(screen.queryByText('Your progress')).toBeNull()
 expect(screen.queryByText('A LITTLE BUDDY TIP')).toBeNull()
 await user.type(screen.getByLabelText('Search bills'),'Rent')
 expect(screen.queryByRole('button',{name:'View Internet'})).toBeNull()
 expect(screen.getByRole('button',{name:'View Rent'})).toBeTruthy()
 await user.clear(screen.getByLabelText('Search bills'))
 await user.click(screen.getByRole('button',{name:'Overdue'}))
 expect(screen.getByRole('button',{name:'View Internet'})).toBeTruthy()
 expect(screen.queryByRole('button',{name:'View Rent'})).toBeNull()
})

it('sorts All bills unpaid first and Paid by latest recorded payment',async()=>{
 const base={category:'Other' as const,amount:100,dueDate:'2026-12-28',notes:''}
 await db.bills.bulkPut([
  {...base,id:'a',name:'Older paid'}, {...base,id:'b',name:'Recent paid'},
  {...base,id:'c',name:'Later unpaid',dueDate:'2026-12-30'}, {...base,id:'d',name:'Soon unpaid'},
 ])
 await db.payments.bulkPut([
  {id:'older',billId:'a',amount:100,date:'2026-12-28',createdAt:'2026-12-28T09:00:00Z'},
  {id:'newer',billId:'b',amount:100,date:'2026-01-01',createdAt:'2026-12-28T10:00:00Z'},
 ])
 const user=userEvent.setup()
 render(<MemoryRouter initialEntries={['/bills']}><App/></MemoryRouter>)
 await screen.findByRole('button',{name:'View Recent paid'})
 const order=()=>screen.getAllByRole('button',{name:/^View (Older paid|Recent paid|Later unpaid|Soon unpaid)$/}).map(button=>button.getAttribute('aria-label'))
 expect(order()).toEqual(['View Soon unpaid','View Later unpaid','View Recent paid','View Older paid'])
 await user.click(screen.getByRole('button',{name:'Paid'}))
 expect(order()).toEqual(['View Recent paid','View Older paid'])
})
