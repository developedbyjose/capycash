-- Administrative connection to a disposable local database; no real accounts.
begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-0000000000d1','limits-a@example.invalid'),
 ('00000000-0000-4000-8000-0000000000d2','limits-b@example.invalid');
insert into auth.sessions(id,user_id) values
 ('00000000-0000-4000-8000-0000000000e1','00000000-0000-4000-8000-0000000000d1'),
 ('00000000-0000-4000-8000-0000000000e2','00000000-0000-4000-8000-0000000000d2');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-0000000000d1","session_id":"00000000-0000-4000-8000-0000000000e1"}',true);
do $$ declare result jsonb; begin
 for i in 1..60 loop assert public.capycash_snapshot()->>'revision'='0'; end loop;
 result:=public.capycash_snapshot();
 assert result->>'code'='CAPYCASH_RATE_LIMITED';
 assert (result->>'retryAfterSeconds')::integer between 1 and 60;
 assert current_setting('response.status')='429';
 assert current_setting('response.headers')::jsonb @> jsonb_build_array(jsonb_build_object('Retry-After',result->>'retryAfterSeconds'));
 -- Failed business requests consume quota, but their writes must roll back.
 for i in 1..30 loop
  result:=public.capycash_mutate('invalid',jsonb_build_object('operationId','invalid-'||i),0);
  assert result->>'code'='P0001';
 end loop;
 assert public.capycash_mutate('invalid','{"operationId":"blocked"}',0)->>'code'='CAPYCASH_RATE_LIMITED';
 for i in 1..3 loop assert public.capycash_begin_account_deletion() ? 'challengeId'; end loop;
 result:=public.capycash_begin_account_deletion();
 assert result->>'code'='CAPYCASH_RATE_LIMITED';
 assert (result->>'retryAfterSeconds')::integer between 1 and 600;
 for i in 1..5 loop
  result:=public.capycash_prepare_account_deletion('00000000-0000-4000-8000-0000000000ff');
  assert result->>'code'='42501';
 end loop;
 assert public.capycash_prepare_account_deletion('00000000-0000-4000-8000-0000000000ff')->>'code'='CAPYCASH_RATE_LIMITED';
end $$;
reset role;
do $$ begin
 assert (select count(*) from private.account_rate_limits)=4;
 assert (select hits from private.account_rate_limits where bucket='read')=60;
 assert (select hits from private.account_rate_limits where bucket='write')=30;
 assert not exists(select 1 from private.account_state);
 assert not exists(select 1 from private.mutation_receipts);
 assert not exists(select 1 from private.account_deletions where deleting);
 assert not has_table_privilege('authenticated','private.account_rate_limits','select');
 assert not has_table_privilege('authenticated','private.account_rate_limits','update');
 assert not has_function_privilege('authenticated','private.snapshot()','execute');
 assert not has_function_privilege('authenticated','private.mutate(text,jsonb,bigint)','execute');
 assert not has_function_privilege('authenticated','private.begin_account_deletion()','execute');
 assert not has_function_privilege('authenticated','private.prepare_account_deletion(uuid)','execute');
 assert not has_function_privilege('anon','private.rate_limited_call(text,text,jsonb,bigint,uuid)','execute');
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-0000000000d2","session_id":"00000000-0000-4000-8000-0000000000e2"}',true);
do $$ begin assert public.capycash_snapshot()->>'revision'='0'; end $$;
reset role;
-- Reset in place; no growing request history or scheduler is necessary.
update private.account_rate_limits set window_start=clock_timestamp()-interval '11 minutes'
where owner_id='00000000-0000-4000-8000-0000000000d1';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-0000000000d1","session_id":"00000000-0000-4000-8000-0000000000e1"}',true);
do $$ begin
 assert public.capycash_snapshot()->>'revision'='0';
 assert public.capycash_mutate('invalid','{"operationId":"after-reset"}',0)->>'code'='P0001';
 assert public.capycash_begin_account_deletion() ? 'challengeId';
 assert public.capycash_prepare_account_deletion('00000000-0000-4000-8000-0000000000ff')->>'code'='42501';
end $$;
reset role;
do $$ begin
 assert (select count(*) from private.account_rate_limits)=5;
 assert not exists(select 1 from private.account_rate_limits where hits<>1);
end $$;
delete from auth.users where id='00000000-0000-4000-8000-0000000000d1';
set local role service_role;
do $$ begin
 assert public.capycash_deletion_complete('00000000-0000-4000-8000-0000000000d1');
 assert not public.capycash_deletion_complete('00000000-0000-4000-8000-0000000000d2');
end $$;
reset role;
select 'Rate boundaries, failed-attempt accounting, reset, owner isolation, bypass denial, and deletion cleanup passed' as result;
rollback;
