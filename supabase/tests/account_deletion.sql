-- Administrative connection to a disposable database; all synthetic data rolls back.
begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-0000000000a1','delete-a@example.invalid'),
 ('00000000-0000-4000-8000-0000000000b2','delete-b@example.invalid');
insert into auth.sessions(id,user_id,created_at) values
 ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-0000000000a1',clock_timestamp()-interval '1 day'),
 ('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-0000000000b2',clock_timestamp());
create function pg_temp.expect_error(query text, expected text) returns void language plpgsql as $$
declare result jsonb;
begin
 begin execute query into result;
  if result ? 'code' and position(expected in result::text)>0 then return; end if;
 exception when others then
  if position(expected in sqlerrm)>0 then return; end if;
  raise exception 'Unexpected error: % (expected %)',sqlerrm,expected;
 end;
 raise exception 'Expected error did not occur: %',expected;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-0000000000a1","session_id":"00000000-0000-4000-8000-000000000011"}',true);
select public.capycash_mutate('save_bill','{"operationId":"bill","bill":{"id":"bill","name":"Synthetic","category":"Other","amount":10000,"dueDate":"2026-12-24","notes":""}}',0);
select public.capycash_mutate('save_payment','{"operationId":"payment","payment":{"id":"payment","billId":"bill","amount":1000,"date":"2026-12-24"}}',1);
select set_config('test.deletion_challenge',public.capycash_begin_account_deletion()->>'challengeId',true);
-- A fresh token issued for the original session is not reauthentication.
select pg_temp.expect_error($q$select public.capycash_prepare_account_deletion(current_setting('test.deletion_challenge')::uuid)$q$,'CAPYCASH_REAUTH_REQUIRED');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-0000000000b2","session_id":"00000000-0000-4000-8000-000000000022"}',true);
select pg_temp.expect_error($q$select public.capycash_prepare_account_deletion(current_setting('test.deletion_challenge')::uuid)$q$,'CAPYCASH_REAUTH_REQUIRED');
select public.capycash_mutate('save_bill','{"operationId":"bill-b","bill":{"id":"bill-b","name":"Other account","category":"Other","amount":100,"dueDate":"2026-12-24","notes":""}}',0);
reset role;
insert into auth.sessions(id,user_id) values('00000000-0000-4000-8000-000000000033','00000000-0000-4000-8000-0000000000a1');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-0000000000a1","session_id":"00000000-0000-4000-8000-000000000033","amr":[{"method":"token_refresh"}]}',true);
select pg_temp.expect_error($q$select public.capycash_prepare_account_deletion(current_setting('test.deletion_challenge')::uuid)$q$,'CAPYCASH_REAUTH_REQUIRED');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-0000000000a1","session_id":"00000000-0000-4000-8000-000000000033","amr":[{"method":"oauth"}]}',true);
reset role;
update private.account_deletions set requested_at=clock_timestamp()-interval '11 minutes';
set local role authenticated;
select pg_temp.expect_error($q$select public.capycash_prepare_account_deletion(current_setting('test.deletion_challenge')::uuid)$q$,'CAPYCASH_REAUTH_REQUIRED');
reset role;
update private.account_deletions set requested_at=clock_timestamp()-interval '1 second';
update auth.sessions set created_at=clock_timestamp() where id='00000000-0000-4000-8000-000000000033';
set local role authenticated;
select public.capycash_prepare_account_deletion(current_setting('test.deletion_challenge')::uuid);
-- Freeze protects every entry point, including the historically callable private functions.
select pg_temp.expect_error('select public.capycash_snapshot()','CAPYCASH_ACCOUNT_UNAVAILABLE');
select pg_temp.expect_error('select private.snapshot()','permission denied');
select pg_temp.expect_error('select private.snapshot_before_account_deletion()','permission denied');
select pg_temp.expect_error($q$select private.mutate_before_account_deletion('remove_payment','{}',2)$q$,'permission denied');
select pg_temp.expect_error($q$select public.capycash_mutate('remove_payment','{"operationId":"late","id":"payment"}',2)$q$,'CAPYCASH_ACCOUNT_UNAVAILABLE');
select pg_temp.expect_error($q$select private.mutate('remove_payment','{"operationId":"late-private","id":"payment"}',2)$q$,'permission denied');
select pg_temp.expect_error('select * from public.bills','permission denied');
-- Retrying the same confirmation is safe while the Auth user still exists.
select public.capycash_prepare_account_deletion(current_setting('test.deletion_challenge')::uuid);
select pg_temp.expect_error($q$select public.capycash_deletion_complete('00000000-0000-4000-8000-0000000000a1')$q$,'permission denied');
reset role;
delete from auth.users where id='00000000-0000-4000-8000-0000000000a1';
set local role service_role;
do $$ begin
 assert public.capycash_deletion_complete('00000000-0000-4000-8000-0000000000a1');
 assert not public.capycash_deletion_complete('00000000-0000-4000-8000-0000000000b2');
end $$;
set local role authenticated;
-- The old, still-signed token cannot recreate an account or read after deletion.
select pg_temp.expect_error('select public.capycash_snapshot()','CAPYCASH_ACCOUNT_UNAVAILABLE');
select pg_temp.expect_error($q$select public.capycash_mutate('save_bill','{"operationId":"recreate"}',0)$q$,'CAPYCASH_ACCOUNT_UNAVAILABLE');
select pg_temp.expect_error('select public.capycash_begin_account_deletion()','CAPYCASH_ACCOUNT_UNAVAILABLE');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-0000000000b2","session_id":"00000000-0000-4000-8000-000000000022"}',true);
do $$ begin assert jsonb_array_length(public.capycash_snapshot()->'bills')=1; end $$;
reset role;
delete from auth.sessions where id='00000000-0000-4000-8000-000000000022';
set local role authenticated;
select pg_temp.expect_error('select public.capycash_snapshot()','CAPYCASH_ACCOUNT_UNAVAILABLE');
set local role anon;
select pg_temp.expect_error('select public.capycash_begin_account_deletion()','permission denied');
select pg_temp.expect_error($q$select public.capycash_prepare_account_deletion(gen_random_uuid())$q$,'permission denied');
reset role;
select 'Deletion ownership, fresh-session proof, freeze, cascade, stale-token denial, and other-account isolation passed' as result;
rollback;
