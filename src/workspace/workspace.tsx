import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Session } from '@supabase/supabase-js'
import * as guest from './db'
import { billSchema, paymentSchema, parseBackup, type Backup, type Bill, type Payment } from '../domain'
import { CloudWorkspace } from './cloud'
import { accountClient, authReturnUrl, configured, initializeAuth, supabase } from './supabase'
import { readDeletionIntent, writeDeletionIntent, type DeletionIntent } from './deletionIntent'
import { rateLimitError } from './rateLimit'

type Data = { bills: Bill[]; payments: Payment[]; error: string }
export type Workspace = {
 revision?: number
 data: Data | undefined
 user: { id: string; email?: string } | null
 checking: boolean; configured: boolean; authBusy: boolean; authError: string
 unconfirmedSave: boolean; checkLastSave: () => Promise<void>
 signIn: () => Promise<void>; signOut: () => Promise<void>; refresh: () => Promise<void>
 deletionReady:boolean; deletionUncertain:boolean; accountDeleted:boolean
 beginAccountDeletion:()=>Promise<void>; deleteAccount:()=>Promise<void>; cancelAccountDeletion:()=>void
 saveBill: (bill: Bill, expectedRevision?: number) => Promise<void>
 savePayment: (payment: Payment, options?: { requireFullBalance?: boolean; expectedRevision?: number }) => Promise<void>
 removePayment: (id: string) => Promise<void>
 restoreBackup: (input: unknown, expectedRevision?: number) => Promise<void>
 exportBackup: () => Promise<Backup>; exportGuestBackup: () => Promise<Backup>
 importGuest: (expectedRevision?: number) => Promise<void>; guestCounts: { bills: number; payments: number }
 saveDemo: (bill: Bill, payment: Payment, expectedRevision?: number) => Promise<void>
}
const Context = createContext<Workspace | null>(null)
const noAccount = async () => { throw new Error('Google sign-in is not configured in this deployment.') }
function useGuest(enabled = true): Workspace {
 const data = useLiveQuery(async () => {
  if (!enabled) return undefined
  try {
   const backup = await guest.exportBackup()
   return { bills: backup.bills, payments: backup.payments, error: '' }
  } catch { return { bills: [], payments: [], error: 'Could not open device records. Please reload.' } }
 }, [enabled])
 return {
  data, user: null, checking: false, configured: false, authBusy: false, authError: '', unconfirmedSave: false, checkLastSave: async () => {},
  signIn: noAccount, signOut: noAccount, refresh: async () => {},
  deletionReady:false,deletionUncertain:false,accountDeleted:false,
  beginAccountDeletion:noAccount,deleteAccount:noAccount,cancelAccountDeletion:()=>{},
  saveBill: input => guest.saveBill(input), savePayment: (input, options) => guest.savePayment(input, options),
  removePayment: id => guest.removePayment(id), restoreBackup: input => guest.restoreBackup(input),
  exportBackup: () => guest.exportBackup(), exportGuestBackup: () => guest.exportBackup(),
  importGuest: noAccount,
  guestCounts: { bills: data?.bills.length ?? 0, payments: data?.payments.length ?? 0 },
  saveDemo: (bill, payment) => guest.db.transaction('rw', guest.db.bills, guest.db.payments, async () => {
   await guest.saveBill(bill); await guest.savePayment(payment)
  }),
 }
}

export function useWorkspace() {
 const context = useContext(Context)
 const local = useGuest(!context)
 return context ?? local
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
 const local = useGuest()
 const [session, setSession] = useState<Session | null>(null)
 const [checking, setChecking] = useState(configured)
 const [authError, setAuthError] = useState('')
 const [authBusy, setAuthBusy] = useState(false)
 const [deletionIntent,setDeletionIntent]=useState(readDeletionIntent)
 const deletion=useRef(deletionIntent)
 const [accountDeleted,setAccountDeleted]=useState(false)
 const updateDeletion=(next:DeletionIntent|null)=>{
  writeDeletionIntent(next);deletion.current=next;setDeletionIntent(next)
 }
 const [cloudData, setCloudData] = useState<{ owner: string; data: Data; revision?: number }>()
 const [, updatePending] = useState(0)
 const identity = useRef({ id: null as string | null, generation: 0 })
 const activeSaves = useRef(0)
 const changingAuth = useRef(false)
 const token = useRef('')
 useEffect(() => {
  if (!supabase) return
  let mounted = true, events = 0
  const accept = (next: Session | null) => {
   if (!mounted) return
   const id = next?.user.id ?? null
   if(id&&deletion.current&&deletion.current.owner!==id)updateDeletion(null)
   if (identity.current.id !== id) {
    identity.current = { id, generation: identity.current.generation + 1 }
    setCloudData(undefined)
   }
   token.current = next?.access_token ?? ''
   setSession(next)
  }
  const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
   events++; accept(next)
   if(_event==='SIGNED_OUT'&&!deletion.current?.uncertain)updateDeletion(null)
  })
  const initialEvents = events
  void initializeAuth().then(async () => {
   const { data, error } = await supabase!.auth.getSession()
   if (error) throw error
   if (events === initialEvents) accept(data.session)
  }).catch(() => {
   if (mounted) setAuthError('Sign-in could not finish. Please try again. Your device records are unchanged.')
  }).finally(() => { if (mounted) {
   const pending=readDeletionIntent();deletion.current=pending;setDeletionIntent(pending)
   setChecking(false)
  } })
  return () => { mounted = false; subscription.unsubscribe() }
 }, [])
 const user = session?.user ?? null
 const owner = user?.id ?? null
 const generation = identity.current.generation
 const cloud = useMemo(() => {
  if (!owner) return null
  return new CloudWorkspace(async (name, args) => {
   const request = accountClient(token.current)
   const result = await request.rpc(name, args)
   return { data: result.data, error: result.error }
  }, () => identity.current.id === owner && identity.current.generation === generation)
 }, [owner, generation])
 const publish = () => {
  if (cloud?.snapshot && identity.current.id === owner && identity.current.generation === generation) {
   setCloudData({ owner: owner!, revision: cloud.snapshot.revision, data: { bills: cloud.snapshot.bills, payments: cloud.snapshot.payments, error: '' } })
  }
 }
 const refresh = async () => {
  if (!cloud) return
  try { await cloud.load(); publish() }
  catch (error) {
   if (identity.current.id !== owner || identity.current.generation !== generation) return
   setCloudData(previous => ({ owner: owner!, revision: previous?.owner === owner ? previous.revision : undefined, data: { bills: previous?.owner === owner ? previous.data.bills : [], payments: previous?.owner === owner ? previous.data.payments : [], error: error instanceof Error ? error.message : 'Could not load account records.' } }))
  }
 }
 useEffect(() => {
  if (!cloud) return
  void refresh()
  const focus = () => { void refresh() }
  window.addEventListener('focus', focus); window.addEventListener('online', focus)
  return () => { window.removeEventListener('focus', focus); window.removeEventListener('online', focus) }
 }, [cloud])
 const revision = cloudData?.owner === owner ? cloudData.revision : undefined
 const mutate = async (action: string, payload: Record<string, unknown>, expectedRevision = revision) => {
  if (!cloud || changingAuth.current) throw new Error('Wait for your account to finish changing.')
  if(deletion.current?.uncertain&&deletion.current.owner===owner)throw new Error('Account deletion is unconfirmed. Contact developedbyjose@gmail.com before making changes.')
  if (expectedRevision === undefined) throw new Error('Wait for your account records to load before saving.')
  activeSaves.current++
  try { await cloud.mutate(action, payload, expectedRevision); publish() }
  catch (error) { publish(); throw error }
  finally { activeSaves.current--; updatePending(n => n + 1) }
 }
 const accountAction = async (action: () => Promise<void>) => {
  if (changingAuth.current) return
  changingAuth.current = true; setAuthBusy(true); setAuthError('')
  try { await action() }
  catch (error) { setAuthError(error instanceof Error ? error.message : 'Could not update your account. Please retry.') }
  finally { changingAuth.current = false; setAuthBusy(false) }
 }
 const common = {
  user, checking, configured, authError, authBusy,
  deletionReady:!!owner&&deletionIntent?.owner===owner&&deletionIntent.returned&&deletionIntent.expiresAt>Date.now(),
  deletionUncertain:deletionIntent?.owner===owner&&deletionIntent.uncertain,
  accountDeleted,
  cancelAccountDeletion:()=>{if(!deletion.current?.uncertain)updateDeletion(null)},
  beginAccountDeletion:async()=>{
   if(!supabase||!owner||identity.current.id!==owner)throw new Error('Please sign in again before deleting your account.')
   if(!navigator.onLine)throw new Error('Connect to the internet before deleting your account.')
   if(changingAuth.current||activeSaves.current)throw new Error('Wait for the current save or account change to finish.')
   if(cloud?.hasUnconfirmedSave)throw new Error('Check the last save before deleting your account.')
   if(deletion.current?.uncertain)throw new Error('Deletion is unconfirmed. Contact developedbyjose@gmail.com before signing in again.')
   changingAuth.current=true;setAuthBusy(true)
   try{
    const {data,error}=await accountClient(token.current).rpc('capycash_begin_account_deletion')
    if(error)throw rateLimitError(error)??new Error('Account deletion is unavailable. Contact developedbyjose@gmail.com for help.')
    if(identity.current.id!==owner||identity.current.generation!==generation)throw new Error('Account changed. Account deletion was canceled.')
    if(typeof data?.challengeId!=='string'||!/^[0-9a-f-]{36}$/i.test(data.challengeId)||typeof data.expiresAt!=='number'||!Number.isFinite(data.expiresAt)||data.expiresAt<=Date.now())throw new Error('Could not prepare account deletion. Please try again.')
    updateDeletion({owner,challengeId:data.challengeId,expiresAt:data.expiresAt,returned:false,uncertain:false})
    const {error:signInError}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:authReturnUrl(),scopes:'openid email profile',queryParams:{prompt:'select_account'}}})
    if(signInError)throw new Error('Google sign-in could not start. Account deletion was canceled.')
   }catch(error){updateDeletion(null);throw error}
   finally{changingAuth.current=false;setAuthBusy(false)}
  },
  deleteAccount:async()=>{
   const pending=deletion.current
   if(!supabase||!owner||identity.current.id!==owner||!pending||pending.owner!==owner||!pending.returned||pending.expiresAt<=Date.now())throw new Error('Please sign in again before deleting your account.')
   if(!navigator.onLine)throw new Error('Connect to the internet before deleting your account.')
   if(changingAuth.current||activeSaves.current)throw new Error('Wait for the current save or account change to finish.')
   if(cloud?.hasUnconfirmedSave)throw new Error('Check the last save before deleting your account.')
   changingAuth.current=true;setAuthBusy(true)
   let retryError:Error|null=null
   try{
    updateDeletion({...pending,uncertain:true})
    const {data,error}=await supabase.functions.invoke('delete-account',{body:{challengeId:pending.challengeId,confirmation:'DELETE'},headers:{Authorization:`Bearer ${token.current}`}})
    if(error?.context instanceof Response&&error.context.status===429){
     const body=await error.context.clone().json().catch(()=>null)
     const limited=rateLimitError(body)
     if(limited&&body.deletionNotStarted===true){
      if(identity.current.id===owner&&identity.current.generation===generation&&!pending.uncertain)updateDeletion(pending)
      retryError=new Error(pending.uncertain?`${limited.message} A previous deletion is still unconfirmed; contact developedbyjose@gmail.com.`:limited.message)
      throw retryError
     }
    }
    if(error||data?.deleted!==true)throw new Error('Account deletion could not be confirmed. Contact developedbyjose@gmail.com before signing in again to check.')
    if(identity.current.id===owner&&identity.current.generation===generation){
     updateDeletion(null)
     try{await supabase.auth.signOut({scope:'local'})}catch{
      if(identity.current.id===owner)setAuthError('Your account was deleted, but browser sign-out did not finish. Reload this page.')
     }finally{
      if(identity.current.id===owner||identity.current.id===null){
       identity.current={id:null,generation:identity.current.generation+1};token.current=''
       setSession(null);setCloudData(undefined);setAccountDeleted(true)
      }
     }
    }
   }catch(error){
    if(retryError)throw retryError
    if(deletion.current?.uncertain)throw new Error('Account deletion could not be confirmed. Contact developedbyjose@gmail.com before signing in again to check.')
    throw error
   }finally{changingAuth.current=false;setAuthBusy(false)}
  },
  guestCounts: local.guestCounts, exportGuestBackup: local.exportGuestBackup,
  unconfirmedSave: cloud?.hasUnconfirmedSave ?? false,
  checkLastSave: async () => {
   if (!cloud || changingAuth.current) return
   activeSaves.current++
   try { await cloud.checkLastSave(); publish() }
   catch (error) { publish(); throw error }
   finally { activeSaves.current--; updatePending(n => n + 1) }
  },
  signIn: () => accountAction(async () => {
   if (!supabase) return noAccount()
   if(deletion.current?.uncertain)throw new Error('Account deletion is unconfirmed. Contact developedbyjose@gmail.com before signing in again.')
   updateDeletion(null);setAccountDeleted(false)
   if (!navigator.onLine) throw new Error('Connect to the internet to sign in.')
   if (activeSaves.current) throw new Error('Wait for the current save to finish before signing in.')
   const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: authReturnUrl(), scopes: 'openid email profile' } })
   if (error) throw new Error('Google sign-in is unavailable. Please check the provider configuration and try again.')
  }),
  signOut: () => accountAction(async () => {
   if (!supabase) return
   if (activeSaves.current) throw new Error('Wait for the current save to finish before signing out.')
   if (cloud?.hasUnconfirmedSave) throw new Error('Check the last save before signing out so its result can be confirmed.')
   const { error } = await supabase.auth.signOut({ scope: 'local' })
   if (error) throw new Error('Sign-out could not finish. Check your connection and try again.')
  }),
 }
 const guestMutation = async (operation: () => Promise<void>) => {
  if (changingAuth.current || checking || identity.current.id) throw new Error('Wait for your account to finish changing.')
  activeSaves.current++
  try { await operation() }
  finally { activeSaves.current-- }
 }
 const value: Workspace = cloud ? {
  ...common, revision, data: cloudData?.owner === owner ? cloudData.data : undefined, refresh,
  saveBill: (bill, expectedRevision) => mutate('save_bill', { bill: billSchema.parse(bill) }, expectedRevision),
  savePayment: (payment, options) => mutate('save_payment', { payment: paymentSchema.parse(payment), requireFullBalance: options?.requireFullBalance ?? false }, options?.expectedRevision),
  removePayment: id => mutate('remove_payment', { id }),
  restoreBackup: (input, expectedRevision) => mutate('restore', { backup: parseBackup(input) }, expectedRevision),
  exportBackup: async () => { const snapshot = await cloud.load(); publish(); return { version: 1, bills: snapshot.bills, payments: snapshot.payments } },
  importGuest: async expectedRevision => { await mutate('import', { backup: await guest.exportBackup() }, expectedRevision) },
  saveDemo: (bill, payment, expectedRevision) => mutate('demo', { bill: billSchema.parse(bill), payment: paymentSchema.parse(payment) }, expectedRevision),
 } : { ...local, ...common,
  saveBill: bill => guestMutation(() => local.saveBill(bill)),
  savePayment: (payment, options) => guestMutation(() => local.savePayment(payment, options)),
  removePayment: id => guestMutation(() => local.removePayment(id)),
  restoreBackup: input => guestMutation(() => local.restoreBackup(input)),
  saveDemo: (bill, payment) => guestMutation(() => local.saveDemo(bill, payment)),
 }
 return <Context.Provider value={value}>{children}</Context.Provider>
}
