import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '../../components/ui/button'
import { categories, dateSchema, moneyInput, nextMonth, toCentavos, today, type Bill } from '../../domain'
import { errorMessage } from '../../errorMessage'
import { useWorkspace } from '../../workspace/workspace'

const amountInput=z.string().refine(v=>{try{toCentavos(v);return true}catch{return false}},'Enter a positive amount with up to two decimal places')
const billFormSchema=z.object({name:z.string().trim().min(1,'Enter a bill name').max(100),category:z.enum(categories),amount:amountInput,dueDate:dateSchema,notes:z.string().max(1000)})
type BillFormValues=z.infer<typeof billFormSchema>
function Field({label,error,children}:{label:string;error?:string;children:ReactNode}) {return <div className="field"><label>{label}{children}</label>{error&&<span role="alert" className="field-error">{error}</span>}</div>}
export function BillForm({bill,duplicate,onClose,onBusyChange}:{bill?:Bill;duplicate?:boolean;onClose:()=>void;onBusyChange:(busy:boolean)=>void}) {
 const {saveBill,revision}=useWorkspace()
 const openedRevision=useRef(revision)
 const [newId]=useState(()=>crypto.randomUUID())
 const [error,setError]=useState('')
 const {register,handleSubmit,formState:{errors,isSubmitting}}=useForm<BillFormValues>({resolver:zodResolver(billFormSchema),defaultValues:{name:bill?.name??'',category:bill?.category??'Credit card',amount:bill?moneyInput(bill.amount):'',dueDate:bill?(duplicate?nextMonth(bill.dueDate):bill.dueDate):today(),notes:bill?.notes??''}})
 useEffect(()=>{onBusyChange(isSubmitting);return()=>onBusyChange(false)},[isSubmitting,onBusyChange])
 return <form onSubmit={handleSubmit(async values=>{setError('');try{await saveBill({...values,id:!duplicate&&bill?bill.id:newId,amount:toCentavos(values.amount)},openedRevision.current);onClose()}catch(e){setError(errorMessage(e))}})}><Field label="Bill name" error={errors.name?.message}><input {...register('name')} placeholder="e.g. Internet" autoFocus maxLength={100}/></Field><Field label="Category"><select {...register('category')}>{categories.map(c=><option key={c}>{c}</option>)}</select></Field><div className="form-columns"><Field label="Amount due (₱)" error={errors.amount?.message}><input {...register('amount')} inputMode="decimal" placeholder="0.00"/></Field><Field label="Due date" error={errors.dueDate?.message}><input {...register('dueDate')} type="date" min="1900-01-01" max="9999-12-31"/></Field></div><Field label="Notes (optional)" error={errors.notes?.message}><textarea {...register('notes')} rows={2}/></Field>{duplicate&&<p className="notice">Creates a separate bill. Previous payments stay with the original bill.</p>}{error&&<p role="alert" className="error-box">{error}</p>}<div className="form-actions"><Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>Cancel</Button><Button disabled={isSubmitting}>{isSubmitting?'Saving…':bill&&!duplicate?'Save changes':'Add bill'}</Button></div></form>
}
export function DemoForm({onClose,onBusyChange}:{onClose:()=>void;onBusyChange:(busy:boolean)=>void}) {
 const {saveDemo,revision}=useWorkspace()
 const openedRevision=useRef(revision)
 const [demoBillId]=useState(()=>crypto.randomUUID())
 const [demoPaymentId]=useState(()=>crypto.randomUUID())
 const [date,setDate]=useState('');const [dueDate,setDueDate]=useState(`${new Date().getFullYear()}-11-26`);const [error,setError]=useState('');const [busy,setBusy]=useState(false)
 useEffect(()=>{onBusyChange(busy);return()=>onBusyChange(false)},[busy,onBusyChange])
 return <form onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);try{dateSchema.parse(date);dateSchema.parse(dueDate);const id=demoBillId;await saveDemo({id,name:'Demo Credit Card',category:'Credit card',amount:1800000,dueDate,notes:'Fictional demo bill — these amounts are illustrative only.'},{id:demoPaymentId,billId:id,amount:700000,date},openedRevision.current);onClose()}catch(e){setError(errorMessage(e));setBusy(false)}}}><p className="muted">Sample bill: ₱18,000.00 due, ₱7,000.00 already paid, and <strong>₱11,000.00 remaining</strong>.</p><Field label="Bill due date"><input type="date" required value={dueDate} onChange={e=>setDueDate(e.target.value)}/></Field><Field label="Actual payment date"><input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></Field>{error&&<p role="alert" className="error-box">{error}</p>}<div className="form-actions"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy}>{busy?'Adding…':'Add sample bill'}</Button></div></form>
}
