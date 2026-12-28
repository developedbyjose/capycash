import { BalanceChangedError } from './db'
import { parseBackup, remaining, type Backup, type Payment } from '../domain'
import { rateLimitError } from './rateLimit'

export type CloudSnapshot = Backup & { revision: number }
type RpcError = { code?: string; message?: string; details?: string }
export type Rpc = (name: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: RpcError | null }>

export function parseSnapshot(value: unknown): CloudSnapshot {
 const backup = parseBackup(value)
 const revision = (value as { revision?: unknown }).revision
 if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) throw new Error('The account response is invalid. Please reload.')
 return { ...backup, revision }
}

export class CloudWorkspace {
 snapshot: CloudSnapshot | undefined
 private pending: { signature: string; action: string; payload: Record<string, unknown>; operationId: string; revision: number } | undefined
 private saving = false
 get hasUnconfirmedSave() { return Boolean(this.pending) }
 constructor(private rpc: Rpc, private isCurrent: () => boolean) {}
 private check() {
  if (!this.isCurrent()) throw new Error('Your account changed. Open the record again before saving.')
 }
 async load() {
  this.check()
  const { data, error } = await this.rpc('capycash_snapshot')
  this.check()
  if (error) throw rateLimitError(error)??new Error('Could not load your account. Check your connection and try again.')
  const next = parseSnapshot(data)
  if (!this.snapshot || next.revision >= this.snapshot.revision) this.snapshot = next
  return this.snapshot
 }
 async mutate(action: string, payload: Record<string, unknown>, expectedRevision?: number) {
  if (this.saving) throw new Error('Wait for the current save to finish.')
  this.saving = true
  try { return await this.performMutation(action, payload, expectedRevision) }
  finally { this.saving = false }
 }
 async checkLastSave() {
  const pending = this.pending
  if (pending) return this.mutate(pending.action, pending.payload)
  return this.load()
 }
 private async performMutation(action: string, payload: Record<string, unknown>, expectedRevision?: number) {
  this.check()
  if (!navigator.onLine) throw new Error('Account changes need an internet connection. Your changes have not been saved.')
  if (!this.snapshot) throw new Error('Wait for your account records to load before saving.')
  const signature = JSON.stringify({ action, payload })
  if (this.pending && this.pending.signature !== signature) throw new Error('A previous save needs confirmation. Retry that save before making another change.')
  const wasUnconfirmed=Boolean(this.pending)
  const attempt = this.pending ?? { signature, action, payload, operationId: crypto.randomUUID(), revision: expectedRevision ?? this.snapshot.revision }
  this.pending = attempt
  let response: Awaited<ReturnType<Rpc>>
  try {
   response = await this.rpc('capycash_mutate', { action, payload: { ...payload, operationId: attempt.operationId }, expected_revision: attempt.revision })
  } catch {
   throw new Error('The save could not be confirmed. Retry with the same values to check its result.')
  }
  this.check()
  if (response.error) {
   const limited=rateLimitError(response.error)
   if(limited){if(!wasUnconfirmed)this.pending=undefined;throw limited}
   // PostgreSQL rejections roll back; transport failures may follow a committed write.
   if (/^(?:22|23|40|42|P0)/.test(response.error.code ?? '')) {
    this.pending = undefined
    await this.load()
    if (action === 'save_payment' && payload.requireFullBalance) {
     const payment = payload.payment as Payment
     const bill = this.snapshot!.bills.find(b => b.id === payment.billId)
     if (bill) throw new BalanceChangedError(remaining(bill, this.snapshot!.payments), this.snapshot!.revision)
    }
    throw new Error('Your records changed or the save was rejected. Close this form, review the latest records, and try again.')
   }
   throw new Error('The save could not be confirmed. Retry with the same values to check its result.')
  }
  const snapshot = parseSnapshot(response.data)
  this.pending = undefined
  if (!this.snapshot || snapshot.revision >= this.snapshot.revision) this.snapshot = snapshot
  return this.snapshot
 }
}
