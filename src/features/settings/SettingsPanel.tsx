import { Download, Upload } from 'lucide-react'
import { Button } from '../../components/ui/button'
import type { Workspace } from '../../workspace/workspace'
import { DeleteAccountPanel } from './DeleteAccountPanel'

function GoogleMark() {return <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.61 24.46c0-1.36-.12-2.66-.35-3.92H24v7.43h11a9.4 9.4 0 0 1-4.08 6.17v5h6.6c3.86-3.56 6.09-8.8 6.09-14.68Z"/><path fill="#34A853" d="M24 44c5.51 0 10.13-1.83 13.51-4.95l-6.6-5c-1.83 1.22-4.18 1.95-6.91 1.95-5.32 0-9.83-3.59-11.44-8.42H5.74v5.15A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.56 27.58a12 12 0 0 1 0-7.16v-5.15H5.74a20 20 0 0 0 0 17.46l6.82-5.15Z"/><path fill="#EA4335" d="M24 12c3 0 5.69 1.03 7.81 3.05l5.86-5.86A19.65 19.65 0 0 0 24 4 20 20 0 0 0 5.74 15.27l6.82 5.15C14.17 15.59 18.68 12 24 12Z"/></svg>}

type SettingsPanelProps = {
 workspace:Workspace
 offline:boolean
 backupBusy:boolean
 report:(error:unknown)=>void
 onAddDeviceRecords:()=>void
 onImportBackup:(file:File)=>Promise<void>
 onExportBackup:()=>void
 onAddSampleBill:()=>void
}

export function SettingsPanel({workspace,offline,backupBusy,report,onAddDeviceRecords,onImportBackup,onExportBackup,onAddSampleBill}:SettingsPanelProps) {
 const {user,configured,authBusy,authError,signIn,signOut,refresh,guestCounts}=workspace
 return <div className="settings-grid">
  <section className="panel settings-panel account-panel">
   <h2>Account</h2>
   {user?<>
    <p className="account-email">Signed in as <strong>{user.email??'your Google account'}</strong>.</p>
    <p>Account records require internet access. Signing out opens this device’s separate local records.</p>
    <div className="settings-actions">
     <Button variant="outline" disabled={authBusy||backupBusy} onClick={()=>{void signOut().catch(report)}}>{authBusy?'Signing out…':'Sign out'}</Button>
     <Button variant="outline" disabled={offline} onClick={()=>{void refresh().catch(report)}}>Refresh records</Button>
    </div>
    {guestCounts.bills>0&&<div className="notice">
     <p>This device has {guestCounts.bills} local bills and {guestCounts.payments} payments. They stay separate until you add them to this account.</p>
     <Button variant="outline" disabled={offline} onClick={onAddDeviceRecords}>Add device records to account</Button>
    </div>}
   </>:<>
    <p>Use this device, or sign in with Google to access your bills and payments on other devices. Existing device records stay here until you choose to add them to your account.</p>
    {configured?<Button className="google-signin" disabled={authBusy||offline} onClick={()=>{void signIn().catch(report)}}><GoogleMark/>{authBusy?'Opening Google…':'Continue with Google'}</Button>:<p className="notice">Google sign-in is unavailable in this version. Device records still work.</p>}
   </>}
   {authError&&<p role="alert" className="error-box">{authError}</p>}
  </section>
  <section className="panel settings-panel">
   <h2>Backups</h2>
   <p>{user?'Export saves your current account records.':'Records are saved in this browser on this device.'} CapyCash does not connect to your bank.</p>
   <div className="settings-actions">
    <Button onClick={onExportBackup}><Download size={17}/> Export backup</Button>
    <label className="btn btn-outline file-label"><Upload size={17}/> Import backup<input type="file" accept="application/json,.json" className="file-input" aria-label="Import backup" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void onImportBackup(file)}}/></label>
   </div>
   <div className="notice">
    <p><strong>Import replaces {user?'this account’s':'this browser’s'} records after confirmation.</strong> Export a backup first to keep a copy.</p>
    <p>{user?'Account and device records are separate.':'Clearing browser data, using private browsing, or changing devices can remove or separate your records.'} Keep exported financial records somewhere private.</p>
   </div>
  </section>
  <section className="panel settings-panel">
   <h2>Calendar &amp; offline use</h2>
   <p>Open a bill and choose Calendar to export its due date, with reminders one day before and on the due date. Your calendar controls notifications. Exported events don’t update when bills change.</p>
   <p>To install CapyCash, choose “Install app” or “Add to Home Screen” in your browser where supported. Device records work offline after the app loads. Account records require internet access.</p>
  </section>
  <DeleteAccountPanel workspace={workspace} offline={offline} backupBusy={backupBusy} onExportBackup={onExportBackup}/>
  <section className="panel settings-panel">
   <h2>Privacy &amp; terms</h2>
   <p>Read how CapyCash handles your information and the terms for using the app.</p>
   <div className="settings-actions"><a className="btn btn-outline" href="/privacy.html">Privacy Policy</a><a className="btn btn-outline" href="/terms.html">Terms of Use</a></div>
  </section>
  <section className="panel settings-panel demo-panel">
   <div><h2>Sample bill</h2><p>Add a Demo Credit Card bill with a partial payment. Your existing records are kept.</p></div>
   <Button variant="outline" onClick={onAddSampleBill}>Add sample bill</Button>
  </section>
 </div>
}
