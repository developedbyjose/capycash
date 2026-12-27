import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { CreditCard } from 'lucide-react'
import { Button } from './ui/button'
import { BalanceChangedError } from '../db'
import { useWorkspace } from '../workspace'
import { dateSchema, formatMoney, moneyInput, remaining, toCentavos, today, type Bill, type Payment } from '../domain'

type Values={amount:string;date:string}
export function PaymentForm({bill,payment,payments,fullPayment=false,onClose,onBusyChange}:{bill:Bill;payment?:Payment;payments:Payment[];fullPayment?:boolean;onClose:()=>void;onBusyChange:(busy:boolean)=>void}) {
 const { savePayment, revision } = useWorkspace()
 const reviewedRevision = useRef(revision)
 const [error,setError]=useState('')
 const [newId]=useState(()=>crypto.randomUUID())
 const saving=useRef(false)
 const available=remaining(bill,payments)+(payment?(payments.find(p=>p.id===payment.id)?.amount??0):0)
 const previousBalance=useRef(available)
 const schema=z.object({
  amount:z.string().refine(value=>{try{toCentavos(value);return true}catch{return false}},'Enter a positive amount with up to two decimal places')
   .refine(value=>{try{return toCentavos(value)<=available}catch{return true}},`Payment cannot exceed ${formatMoney(available)}.`),
  date:dateSchema,
 })
 const {register,handleSubmit,setValue,trigger,formState:{errors,isSubmitting,isValid}}=useForm<Values>({resolver:zodResolver(schema),mode:'onChange',defaultValues:{amount:payment?moneyInput(payment.amount):fullPayment?moneyInput(available):'',date:payment?.date??today()}})
 useEffect(()=>{
  if(previousBalance.current===available)return
  previousBalance.current=available
  if(fullPayment){
   setValue('amount',moneyInput(available),{shouldValidate:true})
   setError(available>0?'The remaining balance changed. Review the updated amount and confirm again.':'This bill is already fully paid.')
  }else void trigger('amount')
 },[available,fullPayment,setValue,trigger])
 const submit=handleSubmit(async values=>{
  if(saving.current)return
  saving.current=true;onBusyChange(true);setError('')
  try{
   await savePayment({id:payment?.id??newId,billId:bill.id,amount:toCentavos(values.amount),date:values.date},{requireFullBalance:fullPayment,expectedRevision:reviewedRevision.current})
   onClose()
  }catch(e){
   if(e instanceof BalanceChangedError){setValue('amount',moneyInput(e.remaining),{shouldValidate:true});if(e.revision!==undefined)reviewedRevision.current=e.revision}
   setError(e instanceof Error?e.message:'Could not save your payment. Please try again.')
  }finally{saving.current=false;onBusyChange(false)}
 })
 return <form onSubmit={submit} noValidate>
  <div className="payment-context"><CreditCard/><div><strong>{bill.name}</strong><p>Maximum payment: {formatMoney(available)}</p></div></div>
  <div className="field"><label htmlFor="payment-amount">Payment amount (₱)</label>
   <input id="payment-amount" {...register('amount')} inputMode="decimal" readOnly={fullPayment} autoFocus={!fullPayment} placeholder="0.00" aria-invalid={!!errors.amount} aria-describedby={errors.amount?'payment-limit payment-amount-error':'payment-limit'}/>
   <p className="payment-limit" id="payment-limit">{fullPayment?'This records the exact remaining balance.':`You can record up to ${formatMoney(available)}.`}</p>
   {errors.amount&&<span id="payment-amount-error" role="alert" className="field-error">{errors.amount.message}</span>}
  </div>
  <div className="field"><label htmlFor="payment-date">Actual payment date</label><input id="payment-date" {...register('date')} type="date" min="1900-01-01" max="9999-12-31" autoFocus={fullPayment} aria-invalid={!!errors.date} aria-describedby={errors.date?'payment-date-error':undefined}/>{errors.date&&<span id="payment-date-error" role="alert" className="field-error">{errors.date.message}</span>}</div>
  <p className="notice">{fullPayment?'Confirm only after you have paid this balance. ': 'Record payments you have actually made. '}This does not transfer money or pay your bank.</p>
  {error&&<p role="alert" className="error-box">{error}</p>}
  <div className="form-actions"><Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>Cancel</Button><Button disabled={isSubmitting||!isValid||available<=0}>{isSubmitting?'Saving…':fullPayment?'Confirm full payment':payment?'Save payment':'Record payment'}</Button></div>
 </form>
}
