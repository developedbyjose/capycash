-- Run with an administrative SQL connection on a disposable/staging project.
-- Synthetic users and records exist only inside this rolled-back transaction.
begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-0000000000a1','capycash-a@example.invalid'),
 ('00000000-0000-4000-8000-0000000000b2','capycash-b@example.invalid');
insert into auth.sessions(id,user_id,created_at) values
 ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-0000000000a1',clock_timestamp()),
 ('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-0000000000b2',clock_timestamp());
create function pg_temp.expect_error(query text, expected text) returns void language plpgsql as $$
declare result jsonb;
begin
 begin
  execute query into result;
  if result ? 'code' and position(expected in result::text)>0 then return; end if;
 exception when others then
  if position(expected in sqlerrm)>0 then return; end if;
  raise exception 'Unexpected error: % (expected %)',sqlerrm,expected;
 end;
 raise exception 'Expected error did not occur: %',expected;
end $$;
set local role anon;
select pg_temp.expect_error('select public.capycash_snapshot()','permission denied');
select pg_temp.expect_error('select * from public.bills','permission denied');
set local role authenticated;
select set_config('request.jwt.claim.sub','',true);
select pg_temp.expect_error('select public.capycash_snapshot()','CAPYCASH_AUTH_REQUIRED');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
select set_config('request.jwt.claims','{"session_id":"00000000-0000-4000-8000-000000000011"}',true);
do $$ begin
 assert (public.capycash_snapshot()->>'revision')::bigint=0;
 assert public.capycash_snapshot()->'bills'='[]'::jsonb;
end $$;
select pg_temp.expect_error($q$select public.capycash_mutate('save_bill','{"operationId":"missing-revision","bill":{"id":"a-only","name":"Synthetic","category":"Other","amount":10000,"dueDate":"2026-12-24","notes":""}}')$q$,'CAPYCASH_CONFLICT');
select public.capycash_mutate('save_bill','{"operationId":"bill-a","bill":{"id":"a-only","name":"Synthetic","category":"Other","amount":10000,"dueDate":"2026-12-24","notes":""}}',0);
select pg_temp.expect_error($q$select public.capycash_mutate('save_bill','{"operationId":"stale","bill":{"id":"a-only","name":"Stale","category":"Other","amount":10000,"dueDate":"2026-12-24","notes":""}}',0)$q$,'CAPYCASH_CONFLICT');
select public.capycash_mutate('save_payment','{"operationId":"partial","payment":{"id":"payment-a","billId":"a-only","amount":4000,"date":"2026-12-24"}}',1);
select pg_temp.expect_error($q$select public.capycash_mutate('save_payment','{"operationId":"overpay","payment":{"id":"too-much","billId":"a-only","amount":7000,"date":"2026-12-24"}}',2)$q$,'CAPYCASH_OVERPAYMENT');
select pg_temp.expect_error($q$select public.capycash_mutate('save_payment','{"operationId":"stale-full","requireFullBalance":true,"payment":{"id":"full","billId":"a-only","amount":10000,"date":"2026-12-24"}}',1)$q$,'CAPYCASH_BALANCE_CHANGED');
select public.capycash_mutate('save_payment','{"operationId":"full","requireFullBalance":true,"payment":{"id":"full","billId":"a-only","amount":6000,"date":"2026-12-24"}}',2);
-- Response-loss retry and stable payment-ID replay must not add or revise records.
select public.capycash_mutate('save_payment','{"operationId":"full","requireFullBalance":true,"payment":{"id":"full","billId":"a-only","amount":6000,"date":"2026-12-24"}}',2);
select public.capycash_mutate('save_payment','{"operationId":"full-other-request","requireFullBalance":true,"payment":{"id":"full","billId":"a-only","amount":6000,"date":"2026-12-24"}}',0);
select pg_temp.expect_error($q$select public.capycash_mutate('save_payment','{"operationId":"full","requireFullBalance":true,"payment":{"id":"full","billId":"a-only","amount":5000,"date":"2026-12-24"}}',3)$q$,'CAPYCASH_OPERATION_CONFLICT');
do $$ begin
 assert (public.capycash_snapshot()->>'revision')::bigint=3;
 assert jsonb_array_length(public.capycash_snapshot()->'payments')=2;
 assert (select sum((p->>'amount')::bigint) from jsonb_array_elements(public.capycash_snapshot()->'payments') p)=10000;
end $$;
select pg_temp.expect_error('select * from public.bills','permission denied');
select pg_temp.expect_error('select * from public.payments','permission denied');
select pg_temp.expect_error($q$update public.bills set amount=1$q$,'permission denied');
select pg_temp.expect_error($q$insert into public.payments(owner_id,id,bill_id,amount,payment_date) values('00000000-0000-4000-8000-0000000000a1','bypass','a-only',1,'2026-12-24')$q$,'permission denied');
select pg_temp.expect_error($q$select public.capycash_mutate('save_payment','{"operationId":"fraction","payment":{"id":"fraction","billId":"a-only","amount":1.5,"date":"2026-12-24"}}',3)$q$,'CAPYCASH_INVALID_AMOUNT');
select pg_temp.expect_error($q$select public.capycash_mutate('save_bill','{"operationId":"bad-date","bill":{"id":"invalid","name":"Synthetic","category":"Other","amount":10000,"dueDate":"2026-02-30","notes":""}}',3)$q$,'date/time field value out of range');
select pg_temp.expect_error($q$select public.capycash_mutate('restore','{"operationId":"bad-restore","backup":{"version":1,"bills":[],"payments":[{"id":"orphan","billId":"missing","amount":1,"date":"2026-12-24"}]}}',3)$q$,'CAPYCASH_ORPHAN_PAYMENT');
do $$ begin assert jsonb_array_length(public.capycash_snapshot()->'bills')=1; assert jsonb_array_length(public.capycash_snapshot()->'payments')=2; end $$;
select public.capycash_mutate('import','{"operationId":"import","backup":{"version":1,"bills":[{"id":"new-text-id","name":"Imported","category":"Utilities","amount":99,"dueDate":"2026-12-24","notes":""}],"payments":[{"id":"import-payment","billId":"new-text-id","amount":1,"date":"2026-12-24"}]}}',3);
select public.capycash_mutate('import','{"operationId":"import","backup":{"version":1,"bills":[{"id":"new-text-id","name":"Imported","category":"Utilities","amount":99,"dueDate":"2026-12-24","notes":""}],"payments":[{"id":"import-payment","billId":"new-text-id","amount":1,"date":"2026-12-24"}]}}',3);
select pg_temp.expect_error($q$select public.capycash_mutate('import','{"operationId":"conflicting-import","backup":{"version":1,"bills":[{"id":"new-text-id","name":"Conflicting","category":"Utilities","amount":99,"dueDate":"2026-12-24","notes":""}],"payments":[]}}',4)$q$,'CAPYCASH_RECORD_CONFLICT');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000b2',true);
select set_config('request.jwt.claims','{"session_id":"00000000-0000-4000-8000-000000000022"}',true);
do $$ begin
 assert public.capycash_snapshot()->'bills'='[]'::jsonb;
 assert public.capycash_snapshot()->'payments'='[]'::jsonb;

end $$;
select pg_temp.expect_error($q$select public.capycash_mutate('save_payment','{"operationId":"foreign-payment","payment":{"id":"forged","billId":"a-only","amount":1,"date":"2026-12-24"}}',0)$q$,'CAPYCASH_ORPHAN_PAYMENT');
-- An extra browser-provided owner cannot alter the verified owner.
select public.capycash_mutate('save_bill','{"operationId":"bill-b","owner_id":"00000000-0000-4000-8000-0000000000a1","bill":{"id":"a-only","name":"B own bill","category":"Other","amount":10,"dueDate":"2026-12-24","notes":""}}',0);
do $$ begin assert (public.capycash_snapshot()->'bills'->0->>'name')='B own bill'; end $$;
select public.capycash_mutate('restore','{"operationId":"clear-b","backup":{"version":1,"bills":[],"payments":[]}}',1);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
select set_config('request.jwt.claims','{"session_id":"00000000-0000-4000-8000-000000000011"}',true);
do $$ begin
 assert jsonb_array_length(public.capycash_snapshot()->'bills')=2;
 assert jsonb_array_length(public.capycash_snapshot()->'payments')=3;
 assert (public.capycash_snapshot()->>'revision')::bigint=4;
end $$;
select public.capycash_mutate('restore','{"operationId":"large-exact","backup":{"version":1,"bills":[{"id":"max","name":"Exact safe integer","category":"Other","amount":9007199254740991,"dueDate":"9999-12-31","notes":""}],"payments":[]}}',4);
do $$ begin assert (public.capycash_snapshot()->'bills'->0->>'amount')='9007199254740991'; end $$;
select pg_temp.expect_error($q$select public.capycash_mutate('save_bill','{"operationId":"overflow","bill":{"id":"one-more","name":"Overflow","category":"Other","amount":1,"dueDate":"2026-12-24","notes":""}}',5)$q$,'CAPYCASH_TOTAL_TOO_LARGE');
do $$ begin assert jsonb_array_length(public.capycash_snapshot()->'bills')=1; assert (public.capycash_snapshot()->>'revision')::bigint=5; end $$;
select 'Account isolation, RPC grants, revisions, payment balance/idempotency, imports, restore rollback, and exact integers passed' as result;
rollback;
