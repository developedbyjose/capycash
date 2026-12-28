import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/button'
import { Modal } from '../../components/ui/Modal'
import { errorMessage } from '../../errorMessage'
import type { Workspace } from '../../workspace/workspace'

function DeletionHelp(){return <a className="text-link" href="mailto:developedbyjose@gmail.com?subject=CapyCash%20account%20deletion">Email for account deletion help</a>}

export function DeleteAccountPanel({workspace,offline,backupBusy,onExportBackup}:{workspace:Workspace;offline:boolean;backupBusy:boolean;onExportBackup:()=>void}){
 const [open,setOpen]=useState(workspace.deletionReady)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const saving=useRef(false)
 useEffect(()=>{if(workspace.deletionReady)setOpen(true)},[workspace.deletionReady])
 const close=()=>{workspace.cancelAccountDeletion();setOpen(false);setError('')}
 const proceed=async()=>{
  if(saving.current)return
  saving.current=true;setBusy(true);setError('')
  try{
   if(workspace.deletionReady){await workspace.deleteAccount();setOpen(false)}
   else await workspace.beginAccountDeletion()
  }catch(error){setError(errorMessage(error))}
  finally{saving.current=false;setBusy(false)}
 }
 return <section className="panel settings-panel account-panel">
  <h2>Delete account</h2>
  {workspace.accountDeleted&&<p role="status" className="success-box">Your CapyCash account and cloud records were deleted. Device records are unchanged.</p>}
  <p>Permanently delete your CapyCash account and all its cloud bills, payments, and save records. Export a backup first if you want a copy.</p>
  {workspace.deletionUncertain&&<p role="alert" className="error-box">Account deletion is unconfirmed. Contact us before signing in again to check. Your account may already be deleted.</p>}
  {workspace.user&&<div className="settings-actions"><Button variant="destructive" disabled={offline||backupBusy||workspace.authBusy||workspace.unconfirmedSave} onClick={()=>setOpen(true)}>Delete account</Button></div>}
  <p>Can’t sign in, or need help with deletion? <DeletionHelp/>.</p>
  {open&&workspace.user&&<Modal title="Delete your account?" busy={busy||workspace.authBusy} onClose={close}>
   <p>Account: <strong className="account-email">{workspace.user.email??'your signed-in Google account'}</strong></p>
   <p>This permanently deletes your CapyCash account and all its active cloud records. This cannot be undone.</p>
   <p className="notice">Device records, downloaded backups, calendar events, and your Google account are not deleted. Provider logs and backups follow their own retention rules.</p>
   <Button variant="outline" disabled={busy||workspace.authBusy||backupBusy} onClick={onExportBackup}>Export backup</Button>
   <p>{workspace.deletionReady?'Google sign-in finished. Confirm below to delete this account.':'Sign in again with the same Google account, then review and confirm deletion. Signing in alone does not delete anything.'}</p>
   {error&&<p role="alert" className="error-box">{error}</p>}
   {workspace.deletionUncertain&&<p className="notice">The previous request may have completed. Retrying cannot restore deleted records; use email help if the result remains uncertain.</p>}
   <p><DeletionHelp/></p>
   <div className="form-actions">
    <Button variant="outline" disabled={busy||workspace.authBusy} onClick={close}>{workspace.deletionUncertain?'Close':'Cancel'}</Button>
    <Button variant={workspace.deletionReady?'destructive':'default'} disabled={busy||workspace.authBusy||offline||backupBusy||workspace.unconfirmedSave} onClick={()=>{void proceed()}}>{busy?'Please wait…':workspace.deletionReady?'Permanently delete my account and cloud records':'Continue with Google'}</Button>
   </div>
  </Modal>}
 </section>
}
