-- Unknown historical creation/update times stay NULL; defaults apply only to new rows.
alter table public.bills add column created_at timestamptz, add column updated_at timestamptz;
alter table public.bills alter column created_at set default date_trunc('milliseconds',clock_timestamp()), alter column updated_at set default date_trunc('milliseconds',clock_timestamp());
alter table public.bills add constraint timestamps_order check (created_at is null or updated_at is null or updated_at>=created_at);
alter table public.payments add column created_at timestamptz, add column updated_at timestamptz;
alter table public.payments alter column created_at set default date_trunc('milliseconds',clock_timestamp()), alter column updated_at set default date_trunc('milliseconds',clock_timestamp());
alter table public.payments add constraint timestamps_order check (created_at is null or updated_at is null or updated_at>=created_at);
alter table private.account_state add column created_at timestamptz, add column updated_at timestamptz;
alter table private.account_state alter column created_at set default date_trunc('milliseconds',clock_timestamp()), alter column updated_at set default date_trunc('milliseconds',clock_timestamp());
alter table private.account_state add constraint timestamps_order check (created_at is null or updated_at is null or updated_at>=created_at);
alter table private.mutation_receipts add column created_at timestamptz, add column updated_at timestamptz;
alter table private.mutation_receipts alter column created_at set default date_trunc('milliseconds',clock_timestamp()), alter column updated_at set default date_trunc('milliseconds',clock_timestamp());
alter table private.mutation_receipts add constraint timestamps_order check (created_at is null or updated_at is null or updated_at>=created_at);
alter table private.account_deletions add column created_at timestamptz, add column updated_at timestamptz;
alter table private.account_deletions alter column created_at set default date_trunc('milliseconds',clock_timestamp()), alter column updated_at set default date_trunc('milliseconds',clock_timestamp());
alter table private.account_deletions add constraint timestamps_order check (created_at is null or updated_at is null or updated_at>=created_at);
alter table private.account_rate_limits add column created_at timestamptz, add column updated_at timestamptz;
alter table private.account_rate_limits alter column created_at set default date_trunc('milliseconds',clock_timestamp()), alter column updated_at set default date_trunc('milliseconds',clock_timestamp());
alter table private.account_rate_limits add constraint timestamps_order check (created_at is null or updated_at is null or updated_at>=created_at);

create function private.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
 new.created_at:=old.created_at;
 new.updated_at:=greatest(date_trunc('milliseconds',clock_timestamp()),old.updated_at,old.created_at);
 return new;
end $$;
revoke all on function private.touch_updated_at() from public,anon,authenticated;
create trigger touch_updated_at before update on public.bills for each row execute function private.touch_updated_at();
create trigger touch_updated_at before update on public.payments for each row execute function private.touch_updated_at();
create trigger touch_updated_at before update on private.account_state for each row execute function private.touch_updated_at();
create trigger touch_updated_at before update on private.mutation_receipts for each row execute function private.touch_updated_at();
create trigger touch_updated_at before update on private.account_deletions for each row execute function private.touch_updated_at();
create trigger touch_updated_at before update on private.account_rate_limits for each row execute function private.touch_updated_at();

create or replace function private.validate_record(value jsonb, kind text) returns void
language plpgsql set search_path = '' as $$
declare key text; date_value text;
begin
 if jsonb_typeof(value) is distinct from 'object' then raise exception 'CAPYCASH_INVALID_RECORD'; end if;
 foreach key in array case when kind='bill' then array['id','name','category','dueDate','notes'] else array['id','billId','date'] end loop
  if jsonb_typeof(value->key) is distinct from 'string' then raise exception 'CAPYCASH_INVALID_RECORD'; end if;
 end loop;
 if length(value->>'id') not between 1 and 100 or
    jsonb_typeof(value->'amount') is distinct from 'number' then raise exception 'CAPYCASH_INVALID_RECORD'; end if;
 if (value->>'amount')::numeric not between 1 and 9007199254740991 or
    trunc((value->>'amount')::numeric) <> (value->>'amount')::numeric then raise exception 'CAPYCASH_INVALID_AMOUNT'; end if;
 date_value := value->>case when kind='bill' then 'dueDate' else 'date' end;
 if date_value !~ '^\d{4}-\d{2}-\d{2}$' or date_value::date not between date '1900-01-01' and date '9999-12-31' or to_char(date_value::date,'YYYY-MM-DD') <> date_value then raise exception 'CAPYCASH_INVALID_DATE'; end if;
 foreach key in array array['createdAt','updatedAt'] loop
  if value ? key and value->key<>'null'::jsonb then
   if jsonb_typeof(value->key)<>'string' or
      value->>key !~ '^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$' or
      not isfinite((value->>key)::timestamptz) then raise exception 'CAPYCASH_INVALID_TIMESTAMP'; end if;
  end if;
 end loop;
 if (value->>'updatedAt')::timestamptz<(value->>'createdAt')::timestamptz then raise exception 'CAPYCASH_INVALID_TIMESTAMP'; end if;
 if kind='bill' then
  if length(btrim(value->>'name')) not between 1 and 100 or length(value->>'notes') > 1000 or
    (value->>'category') not in ('Credit card','Utilities','Loan','Subscription','Other') then raise exception 'CAPYCASH_INVALID_RECORD'; end if;
 else
  if length(value->>'billId') not between 1 and 100 then raise exception 'CAPYCASH_INVALID_RECORD'; end if;
 end if;
end $$;

create or replace function private.snapshot_before_account_deletion() returns jsonb language plpgsql security definer set search_path = '' as $$
declare owner uuid := auth.uid(); result jsonb;
begin
 if owner is null then raise exception 'CAPYCASH_AUTH_REQUIRED' using errcode='42501'; end if;
 -- One SQL statement gives a consistent bills/payments/revision snapshot.
 select jsonb_build_object('version',1,'revision',coalesce((select revision from private.account_state where owner_id=owner),0),
 'bills',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'category',category,'amount',amount,'dueDate',to_char(due_date,'YYYY-MM-DD'),'notes',notes,'createdAt',to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'updatedAt',to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) order by due_date,id) from public.bills where owner_id=owner),'[]'::jsonb),
 'payments',coalesce((select jsonb_agg(jsonb_build_object('id',id,'billId',bill_id,'amount',amount,'date',to_char(payment_date,'YYYY-MM-DD'),'createdAt',to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'updatedAt',to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) order by payment_date,id) from public.payments where owner_id=owner),'[]'::jsonb)) into result;
 return result;
end $$;

create or replace function private.mutate_before_account_deletion(action text,payload jsonb,expected_revision bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 owner uuid := auth.uid(); current_revision bigint; operation text; receipt private.mutation_receipts;
 bill jsonb; payment jsonb; backup jsonb; existing_bill public.bills; existing_payment public.payments;
 balance numeric; record jsonb; unchanged boolean := false;
begin
 if owner is null then raise exception 'CAPYCASH_AUTH_REQUIRED' using errcode='42501'; end if;
 if jsonb_typeof(payload) is distinct from 'object' or jsonb_typeof(payload->'operationId') is distinct from 'string' or length(payload->>'operationId') not between 1 and 100 then raise exception 'CAPYCASH_OPERATION_REQUIRED'; end if;
 if action not in ('save_bill','save_payment','remove_payment','import','restore','demo') or action is null then raise exception 'CAPYCASH_INVALID_ACTION'; end if;
 operation := payload->>'operationId';
 perform pg_advisory_xact_lock(hashtextextended(owner::text,0));
 select * into receipt from private.mutation_receipts where owner_id=owner and operation_id=operation;
 if found then
  if receipt.action<>action or receipt.payload<>payload then raise exception 'CAPYCASH_OPERATION_CONFLICT'; end if;
  return private.snapshot();
 end if;
 insert into private.account_state(owner_id) values(owner) on conflict do nothing;
 select revision into current_revision from private.account_state where owner_id=owner;
 -- Identical stable payment IDs reconcile a committed write whose response was lost.
 if action='save_payment' then
  payment:=payload->'payment'; perform private.validate_record(payment,'payment');
  if payload ? 'requireFullBalance' and jsonb_typeof(payload->'requireFullBalance') is distinct from 'boolean' then raise exception 'CAPYCASH_INVALID_RECORD'; end if;
  select * into existing_payment from public.payments where owner_id=owner and id=payment->>'id';
  unchanged := found and existing_payment.bill_id=payment->>'billId' and existing_payment.amount=(payment->>'amount')::bigint and existing_payment.payment_date=(payment->>'date')::date;
 end if;
 if not unchanged and (expected_revision is null or expected_revision<>current_revision) then
  if action='save_payment' and payload->'requireFullBalance'='true'::jsonb then raise exception 'CAPYCASH_BALANCE_CHANGED'; end if;
  raise exception 'CAPYCASH_CONFLICT';
 end if;
 if not unchanged then
  if action='save_bill' or action='demo' then
   bill:=payload->'bill'; perform private.validate_record(bill,'bill');
   if action='demo' and exists(select 1 from public.bills where owner_id=owner and id=bill->>'id') then raise exception 'CAPYCASH_RECORD_CONFLICT'; end if;
   if (select coalesce(sum(amount),0) from public.payments where owner_id=owner and bill_id=bill->>'id')>(bill->>'amount')::bigint then raise exception 'CAPYCASH_OVERPAYMENT'; end if;
   insert into public.bills(owner_id,id,name,category,amount,due_date,notes) values(owner,bill->>'id',btrim(bill->>'name'),bill->>'category',(bill->>'amount')::bigint,(bill->>'dueDate')::date,bill->>'notes')
   on conflict(owner_id,id) do update set name=excluded.name,category=excluded.category,amount=excluded.amount,due_date=excluded.due_date,notes=excluded.notes;
  end if;
  if action='save_payment' or action='demo' then
   payment:=payload->'payment'; perform private.validate_record(payment,'payment');
   select * into existing_payment from public.payments where owner_id=owner and id=payment->>'id';
   if found and (existing_payment.bill_id<>payment->>'billId' or action='demo') then raise exception 'CAPYCASH_RECORD_CONFLICT'; end if;
   if found and payload->'requireFullBalance'='true'::jsonb then raise exception 'CAPYCASH_BALANCE_CHANGED'; end if;
   select * into existing_bill from public.bills where owner_id=owner and id=payment->>'billId';
   if not found then raise exception 'CAPYCASH_ORPHAN_PAYMENT'; end if;
   select existing_bill.amount-coalesce(sum(amount),0) into balance from public.payments where owner_id=owner and bill_id=existing_bill.id and id<>payment->>'id';
   if payload->'requireFullBalance'='true'::jsonb and balance<>(payment->>'amount')::bigint then raise exception 'CAPYCASH_BALANCE_CHANGED'; end if;
   if (payment->>'amount')::bigint>balance then raise exception 'CAPYCASH_OVERPAYMENT'; end if;
   insert into public.payments(owner_id,id,bill_id,amount,payment_date) values(owner,payment->>'id',payment->>'billId',(payment->>'amount')::bigint,(payment->>'date')::date)
   on conflict(owner_id,id) do update set amount=excluded.amount,payment_date=excluded.payment_date;
  elsif action='remove_payment' then
   if jsonb_typeof(payload->'id') is distinct from 'string' or length(payload->>'id') not between 1 and 100 then raise exception 'CAPYCASH_INVALID_RECORD'; end if;
   delete from public.payments where owner_id=owner and id=payload->>'id';
  elsif action in ('import','restore') then
   backup:=payload->'backup'; perform private.validate_backup(backup);
   if action='restore' then delete from public.bills where owner_id=owner; end if;
   for record in select v from jsonb_array_elements(backup->'bills') v loop
    select * into existing_bill from public.bills where owner_id=owner and id=record->>'id';
    if found then
     if existing_bill.name<>btrim(record->>'name') or existing_bill.category<>record->>'category' or existing_bill.amount<>(record->>'amount')::bigint or existing_bill.due_date<>(record->>'dueDate')::date or existing_bill.notes<>record->>'notes' then raise exception 'CAPYCASH_RECORD_CONFLICT'; end if;
    else
     insert into public.bills(owner_id,id,name,category,amount,due_date,notes,created_at,updated_at) values(owner,record->>'id',btrim(record->>'name'),record->>'category',(record->>'amount')::bigint,(record->>'dueDate')::date,record->>'notes',(record->>'createdAt')::timestamptz,(record->>'updatedAt')::timestamptz);
    end if;
   end loop;
   for record in select v from jsonb_array_elements(backup->'payments') v loop
    select * into existing_payment from public.payments where owner_id=owner and id=record->>'id';
    if found then
     if existing_payment.bill_id<>record->>'billId' or existing_payment.amount<>(record->>'amount')::bigint or existing_payment.payment_date<>(record->>'date')::date then raise exception 'CAPYCASH_RECORD_CONFLICT'; end if;
    else
     insert into public.payments(owner_id,id,bill_id,amount,payment_date,created_at,updated_at) values(owner,record->>'id',record->>'billId',(record->>'amount')::bigint,(record->>'date')::date,(record->>'createdAt')::timestamptz,(record->>'updatedAt')::timestamptz);
    end if;
   end loop;
  end if;
  if (select coalesce(sum(amount),0) from public.bills where owner_id=owner)>9007199254740991 then raise exception 'CAPYCASH_TOTAL_TOO_LARGE'; end if;
  if exists(select 1 from public.bills b where b.owner_id=owner and (select coalesce(sum(p.amount),0) from public.payments p where p.owner_id=owner and p.bill_id=b.id)>b.amount) then raise exception 'CAPYCASH_OVERPAYMENT'; end if;
  update private.account_state set revision=revision+1 where owner_id=owner;
 end if;
 insert into private.mutation_receipts(owner_id,operation_id,action,payload) values(owner,operation,action,payload);
 return private.snapshot();
end $$;

