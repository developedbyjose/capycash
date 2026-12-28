// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { Workspace } from '../../workspace/workspace'
import App from '../../App'
import { BalanceChangedError } from '../../workspace/db'

const state=vi.hoisted(()=>({workspace:null as Workspace|null}))
vi.mock('../../workspace/workspace',()=>({useWorkspace:()=>state.workspace!}))
const bill={id:'private-a',name:'Account A private bill',category:'Utilities' as const,amount:10000,dueDate:'2026-12-25',notes:''}
function workspace(overrides:Partial<Workspace>={}):Workspace {
 return {
  revision:7,data:{bills:[],payments:[],error:''},user:{id:'account-a',email:'account-a@example.test'},checking:false,
  configured:true,authBusy:false,authError:'',unconfirmedSave:false,checkLastSave:vi.fn(async()=>{}),guestCounts:{bills:2,payments:3},
  signIn:vi.fn(async()=>{}),signOut:vi.fn(async()=>{}),refresh:vi.fn(async()=>{}),
  deletionReady:false,deletionUncertain:false,accountDeleted:false,
  beginAccountDeletion:vi.fn(async()=>{}),deleteAccount:vi.fn(async()=>{}),cancelAccountDeletion:vi.fn(),
  saveBill:vi.fn(async()=>{}),savePayment:vi.fn(async()=>{}),removePayment:vi.fn(async()=>{}),
  restoreBackup:vi.fn(async()=>{}),importGuest:vi.fn(async()=>{}),saveDemo:vi.fn(async()=>{}),
  exportBackup:vi.fn(async()=>({version:1 as const,bills:[],payments:[]})),
  exportGuestBackup:vi.fn(async()=>({version:1 as const,bills:[],payments:[]})),...overrides,
 }
}
const app=(route='/settings')=><MemoryRouter initialEntries={[route]}><App/></MemoryRouter>
beforeAll(()=>{
 HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')}
 HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')}
})
beforeEach(()=>{state.workspace=workspace()})
afterEach(cleanup)

it('waits for account verification before showing financial records or account actions',()=>{
 state.workspace=workspace({checking:true,data:{bills:[bill],payments:[],error:''}})
 render(app('/bills'))
 expect(screen.getByRole('status').textContent).toContain('Checking your account')
 expect(screen.queryByText(bill.name)).toBeNull()
 expect(screen.queryByRole('button',{name:'Add bill'})).toBeNull()
 expect(screen.queryByRole('link',{name:'Account'})).toBeNull()
})

it('clears the previous account’s open financial dialog when the account changes',async()=>{
 state.workspace=workspace({data:{bills:[bill],payments:[],error:''}})
 const user=userEvent.setup(),view=render(app('/bills'))
 await user.click(screen.getByRole('button',{name:`View ${bill.name}`}))
 expect(screen.getByRole('dialog')).toBeTruthy()
 state.workspace=workspace({user:{id:'account-b',email:'account-b@example.test'},data:undefined})
 view.rerender(app('/bills'))
 expect(screen.queryByRole('dialog')).toBeNull()
 expect(screen.queryByText(bill.name)).toBeNull()
 expect(screen.getByRole('status').textContent).toContain('Loading records')
 state.workspace=workspace({user:{id:'account-b',email:'account-b@example.test'},data:{bills:[{...bill,id:'b',name:'Account B bill'}],payments:[],error:''}})
 view.rerender(app('/bills'))
 expect(screen.getByRole('button',{name:'View Account B bill'})).toBeTruthy()
 expect(screen.queryByText(bill.name)).toBeNull()
})

it('requires explicit confirmation with counts and destination before adding device records',async()=>{
 const user=userEvent.setup(),view=render(app())
 expect(state.workspace!.importGuest).not.toHaveBeenCalled()
 await user.click(screen.getByRole('button',{name:'Add device records to account'}))
 const dialog=screen.getByRole('dialog')
 expect(dialog.textContent).toContain('2 bills and 3 payments')
 expect(within(dialog).getByText('account-a@example.test')).toBeTruthy()
 expect(dialog.textContent).toContain('Existing account records will be kept')
 expect(within(dialog).getByRole('button',{name:'Export device backup'})).toBeTruthy()
 expect(state.workspace!.importGuest).not.toHaveBeenCalled()
 await user.click(within(dialog).getByRole('button',{name:'Not now'}))
 expect(state.workspace!.importGuest).not.toHaveBeenCalled()
 await user.click(screen.getByRole('button',{name:'Add device records to account'}))
 state.workspace={...state.workspace!,revision:8}
 view.rerender(app())
 await user.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Add to my account'}))
 expect(state.workspace!.importGuest).toHaveBeenCalledTimes(1)
 expect(state.workspace!.importGuest).toHaveBeenCalledWith(7)
 expect(screen.queryByRole('dialog')).toBeNull()
 expect(screen.getByRole('status').textContent).toContain('Your device copy is unchanged')
})

it('keeps the import dialog open with a retry action when the cloud save fails',async()=>{
 state.workspace=workspace({importGuest:vi.fn().mockRejectedValueOnce(new Error('Could not save account records.'))})
 const user=userEvent.setup();render(app())
 await user.click(screen.getByRole('button',{name:'Add device records to account'}))
 const dialog=screen.getByRole('dialog')
 await user.click(within(dialog).getByRole('button',{name:'Add to my account'}))
 expect(within(dialog).getByRole('alert').textContent).toContain('Could not save account records')
 expect((within(dialog).getByRole('button',{name:'Add to my account'}) as HTMLButtonElement).disabled).toBe(false)
 expect(screen.queryByRole('status')).toBeNull()
})

it('keeps sign-out available while cloud records load and exposes retry after a load failure',async()=>{
 state.workspace=workspace({data:undefined})
 const user=userEvent.setup(),view=render(app())
 expect(screen.getByRole('button',{name:'Sign out'})).toBeTruthy()
 state.workspace=workspace({data:{bills:[],payments:[],error:'Could not load account records.'}})
 view.rerender(app())
 expect(screen.getByRole('alert').textContent).toContain('Could not load account records')
 await user.click(screen.getByRole('button',{name:'Try again'}))
 expect(state.workspace!.refresh).toHaveBeenCalledTimes(1)
 await user.click(screen.getByRole('button',{name:'Sign out'}))
 expect(state.workspace!.signOut).toHaveBeenCalledTimes(1)
})

it('offers recovery of an unconfirmed save on Settings and prevents duplicate checks',async()=>{
 let finish!:()=>void
 const pending=new Promise<void>(resolve=>{finish=resolve})
 state.workspace=workspace({unconfirmedSave:true,checkLastSave:vi.fn(()=>pending)})
 const user=userEvent.setup();render(app())
 expect(screen.getByRole('status').textContent).toContain('The last save could not be confirmed')
 await user.click(screen.getByRole('button',{name:'Check last save'}))
 expect((screen.getByRole('button',{name:'Checking save…'}) as HTMLButtonElement).disabled).toBe(true)
 expect(state.workspace!.checkLastSave).toHaveBeenCalledTimes(1)
 finish()
 expect(await screen.findByText('The last save has been confirmed.')).toBeTruthy()
})

it('preserves a bill edit and its original revision after a conflicting background refresh',async()=>{
 const save=vi.fn().mockRejectedValue(new Error('Records changed. Close and reopen this form to review them.'))
 state.workspace=workspace({data:{bills:[bill],payments:[],error:''},saveBill:save})
 const user=userEvent.setup(),view=render(app('/bills'))
 await user.click(screen.getByRole('button',{name:`View ${bill.name}`}))
 await user.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Edit bill'}))
 const dialog=screen.getByRole('dialog'),name=within(dialog).getByLabelText('Bill name') as HTMLInputElement
 await user.clear(name);await user.type(name,'My unsaved edit')
 state.workspace={...state.workspace!,revision:8}
 view.rerender(app('/bills'))
 await user.click(within(dialog).getByRole('button',{name:'Save changes'}))
 expect(save).toHaveBeenLastCalledWith(expect.objectContaining({name:'My unsaved edit'}),7)
 expect(within(dialog).getByRole('alert').textContent).toContain('Close and reopen')
 expect(name.value).toBe('My unsaved edit')
 state.workspace={...state.workspace!,revision:9}
 view.rerender(app('/bills'))
 await user.click(within(dialog).getByRole('button',{name:'Save changes'}))
 expect(save).toHaveBeenLastCalledWith(expect.objectContaining({name:'My unsaved edit'}),7)
 expect(screen.getByRole('dialog')).toBe(dialog)
})

it('keeps a restore confirmation bound to the records reviewed before a background refresh',async()=>{
 const user=userEvent.setup(),view=render(app())
 const backup={version:1,bills:[],payments:[]}
 const file=new File([JSON.stringify(backup)],'backup.json',{type:'application/json'})
 Object.defineProperty(file,'text',{value:async()=>JSON.stringify(backup)})
 await user.upload(screen.getByLabelText('Import backup'),file)
 const dialog=screen.getByRole('dialog')
 expect(dialog.textContent).toContain('account-a@example.test')
 state.workspace={...state.workspace!,revision:8}
 view.rerender(app())
 await user.click(within(dialog).getByRole('button',{name:'Replace & restore'}))
 expect(state.workspace!.restoreBackup).toHaveBeenCalledWith(backup,7)
})

it('keeps the demo save bound to the revision when its form opened',async()=>{
 const user=userEvent.setup(),view=render(app())
 await user.click(screen.getByRole('button',{name:'Add sample bill'}))
 const dialog=screen.getByRole('dialog')
 await user.type(within(dialog).getByLabelText('Actual payment date'),'2026-12-24')
 state.workspace={...state.workspace!,revision:8}
 view.rerender(app())
 await user.click(within(dialog).getByRole('button',{name:'Add sample bill'}))
 expect(state.workspace!.saveDemo).toHaveBeenCalledWith(expect.objectContaining({name:'Demo Credit Card'}),expect.objectContaining({date:'2026-12-24'}),7)
})

it('submits an open payment against its original revision after a background refresh',async()=>{
 const save=vi.fn(async()=>{})
 state.workspace=workspace({revision:0,data:{bills:[bill],payments:[],error:''},savePayment:save})
 const user=userEvent.setup(),view=render(app('/bills'))
 await user.click(screen.getByRole('button',{name:'Record payment'}))
 const dialog=screen.getByRole('dialog')
 await user.type(within(dialog).getByLabelText('Payment amount (₱)'),'50.00')
 state.workspace={...state.workspace!,revision:1}
 view.rerender(app('/bills'))
 const submit=within(dialog).getByRole('button',{name:'Record payment'}) as HTMLButtonElement
 await waitFor(()=>expect(submit.disabled).toBe(false))
 await user.click(submit)
 expect(save).toHaveBeenCalledWith(expect.objectContaining({billId:bill.id,amount:5000}),{requireFullBalance:false,expectedRevision:0})
})

it('requires explicit confirmation of a server-revised full-payment balance and revision',async()=>{
 const save=vi.fn().mockRejectedValueOnce(new BalanceChangedError(7500,1)).mockResolvedValueOnce(undefined)
 state.workspace=workspace({revision:0,data:{bills:[bill],payments:[],error:''},savePayment:save})
 const user=userEvent.setup(),view=render(app('/bills'))
 await user.click(screen.getByRole('button',{name:'Record full payment'}))
 const dialog=screen.getByRole('dialog'),submit=within(dialog).getByRole('button',{name:'Confirm full payment'}) as HTMLButtonElement
 await waitFor(()=>expect(submit.disabled).toBe(false))
 await user.click(submit)
 expect(save).toHaveBeenCalledTimes(1)
 expect(save).toHaveBeenNthCalledWith(1,expect.objectContaining({amount:10000}),{requireFullBalance:true,expectedRevision:0})
 expect(within(dialog).getByRole('alert').textContent).toContain('confirm again')
 expect((within(dialog).getByLabelText('Payment amount (₱)') as HTMLInputElement).value).toBe('75.00')
 state.workspace={...state.workspace!,revision:1,data:{bills:[bill],payments:[{id:'other',billId:bill.id,amount:2500,date:'2026-12-24'}],error:''}}
 view.rerender(app('/bills'))
 expect(save).toHaveBeenCalledTimes(1)
 await waitFor(()=>expect(submit.disabled).toBe(false))
 await user.click(submit)
 expect(save).toHaveBeenNthCalledWith(2,expect.objectContaining({id:save.mock.calls[0][0].id,amount:7500}),{requireFullBalance:true,expectedRevision:1})
 expect(screen.queryByRole('dialog')).toBeNull()
})


it('does not present a failed first account load as zero bills or a settled balance',()=>{
 state.workspace=workspace({data:{bills:[],payments:[],error:'Account unavailable'}})
 render(app('/bills'))
 expect(screen.getByRole('alert').textContent).toContain('Account unavailable')
 expect(screen.getByRole('status').textContent).toContain('could not be loaded')
 expect(screen.queryByText('You’re all caught up')).toBeNull()
 expect(screen.queryByText('No bills yet')).toBeNull()
})

it.each([true,false])('keeps backup and storage warnings visible with signed-in=%s',signedIn=>{
 state.workspace=workspace({user:signedIn?{id:'account-a',email:'account-a@example.test'}:null})
 render(app())
 expect(screen.getByText(/Import replaces .* records after confirmation/)).toBeTruthy()
 expect(screen.getByText(/Export a backup first to keep a copy/)).toBeTruthy()
 expect(screen.getByText(/Keep exported financial records somewhere private/)).toBeTruthy()
 expect(screen.getByText(/Exported events don’t update when bills change/)).toBeTruthy()
 expect(screen.getAllByText(/Account records require internet access/).length).toBeGreaterThan(0)
 if(signedIn){
  expect(screen.getByText(/Signing out opens this device’s separate local records/)).toBeTruthy()
  expect(screen.getByText(/They stay separate until you add them/)).toBeTruthy()
 }else{
  expect(screen.getByText(/Clearing browser data, using private browsing, or changing devices/)).toBeTruthy()
 }
})

it('reviews the account and exclusions, offers export, and requires Google before final deletion',async()=>{
 const user=userEvent.setup(),view=render(app())
 expect(screen.getByRole('link',{name:'Email for account deletion help'}).getAttribute('href')).toContain('developedbyjose@gmail.com')
 await user.click(screen.getByRole('button',{name:'Delete account'}))
 let dialog=screen.getByRole('dialog')
 expect(dialog.textContent).toContain('account-a@example.test')
 expect(dialog.textContent).toContain('Device records, downloaded backups, calendar events, and your Google account are not deleted')
 expect(within(dialog).getByRole('button',{name:'Export backup'})).toBeTruthy()
 expect(within(dialog).queryByRole('button',{name:'Permanently delete my account and cloud records'})).toBeNull()
 await user.click(within(dialog).getByRole('button',{name:'Continue with Google'}))
 expect(state.workspace!.beginAccountDeletion).toHaveBeenCalledTimes(1)
 expect(state.workspace!.deleteAccount).not.toHaveBeenCalled()
 state.workspace={...state.workspace!,deletionReady:true}
 view.rerender(app())
 dialog=screen.getByRole('dialog')
 expect(state.workspace.deleteAccount).not.toHaveBeenCalled()
 await user.click(within(dialog).getByRole('button',{name:'Permanently delete my account and cloud records'}))
 expect(state.workspace.deleteAccount).toHaveBeenCalledTimes(1)
})

it('lets the user cancel after returning from Google without deleting anything',async()=>{
 state.workspace=workspace({deletionReady:true})
 const user=userEvent.setup();render(app())
 await user.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Cancel'}))
 expect(state.workspace.cancelAccountDeletion).toHaveBeenCalledOnce()
 expect(state.workspace.deleteAccount).not.toHaveBeenCalled()
 expect(screen.queryByRole('dialog')).toBeNull()
})

it('keeps failures in the deletion dialog with the manual fallback and never announces success',async()=>{
 state.workspace=workspace({deletionReady:true,deleteAccount:vi.fn(async()=>{throw new Error('Deletion could not be confirmed.')})})
 const user=userEvent.setup();render(app())
 const dialog=screen.getByRole('dialog')
 await user.click(within(dialog).getByRole('button',{name:'Permanently delete my account and cloud records'}))
 expect(within(dialog).getByRole('alert').textContent).toContain('could not be confirmed')
 expect(within(dialog).getByRole('link',{name:'Email for account deletion help'})).toBeTruthy()
 expect(screen.queryByText('Your CapyCash account and cloud records were deleted. Device records are unchanged.')).toBeNull()
})

it('offers the manual fallback without exposing Delete account in guest mode',()=>{
 state.workspace=workspace({user:null})
 render(app())
 expect(screen.queryByRole('button',{name:'Delete account'})).toBeNull()
 expect(screen.getByRole('link',{name:'Email for account deletion help'})).toBeTruthy()
})
