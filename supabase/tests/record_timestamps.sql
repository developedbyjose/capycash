-- Run on a disposable database after all migrations. Synthetic data rolls back.
begin;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-0000000000c3','timestamps@example.invalid');
insert into auth.sessions(id,user_id) values ('00000000-0000-4000-8000-000000000033','00000000-0000-4000-8000-0000000000c3');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c3',true);
select set_config('request.jwt.claims','{"session_id":"00000000-0000-4000-8000-000000000033"}',true);
do $$
declare result jsonb; backup jsonb; bill jsonb; payment jsonb; created text; updated text; revision bigint;
begin
 bill:='{"id":"b","name":"Bill","amount":100,"category":"Other","dueDate":"2026-12-28","notes":"","createdAt":"2000-01-01T00:00:00Z"}';
 payment:='{"id":"p","billId":"b","amount":50,"date":"2026-01-01"}';
 result:=public.capycash_mutate('save_bill',jsonb_build_object('operationId','b','bill',bill),0);
 assert not result ? 'code',result::text;
 created:=result->'bills'->0->>'createdAt';
 assert created is not null and created<>'2000-01-01T00:00:00.000Z';
 result:=public.capycash_mutate('save_payment',jsonb_build_object('operationId','p','payment',payment),1);
 assert not result ? 'code',result::text;
 assert result->'payments'->0->>'createdAt' is not null;
 updated:=result->'payments'->0->>'updatedAt';
 -- Replay with a new operation ID and stale revision must preserve payment timestamps.
 result:=public.capycash_mutate('save_payment',jsonb_build_object('operationId','retry','payment',payment),0);
 assert result->'payments'->0->>'updatedAt'=updated;
 result:=public.capycash_mutate('save_bill',jsonb_build_object('operationId','edit-b','bill',bill||'{"name":"Edited"}'::jsonb),2);
 assert result->'bills'->0->>'createdAt'=created;
 result:=public.capycash_mutate('save_payment',jsonb_build_object('operationId','edit-p','payment',payment||'{"amount":100}'::jsonb),3);
 assert not result ? 'code',result::text;
 assert result->'payments'->0->>'updatedAt'>=updated;
 backup:=result-'revision';
 result:=public.capycash_mutate('restore',jsonb_build_object('operationId','restore','backup',backup),4);
 assert result-'revision'=backup,'Timestamped backup must round-trip exactly';
 result:=public.capycash_mutate('import',jsonb_build_object('operationId','import','backup',backup),5);
 assert result-'revision'=backup,'Import must preserve existing timestamps';
 -- Invalid timestamps must roll back a replacement restore.
 result:=public.capycash_mutate('restore',jsonb_build_object('operationId','bad','backup',jsonb_set(backup,'{payments,0,createdAt}','"yesterday"')),6);
 assert result ? 'code';
 assert public.capycash_snapshot()-'revision'=backup;
 result:=public.capycash_mutate('restore',jsonb_build_object('operationId','bad-order','backup',jsonb_set(backup,'{payments,0,updatedAt}','"1900-01-01T00:00:00Z"')),6);
 assert result ? 'code';
 assert public.capycash_snapshot()-'revision'=backup;
 -- Old backups remain valid and do not acquire fictitious historical times.
 backup:=jsonb_build_object('version',1,'bills',jsonb_build_array(bill-'createdAt'),'payments',jsonb_build_array(payment));
 result:=public.capycash_mutate('restore',jsonb_build_object('operationId','legacy','backup',backup),6);
 assert not result ? 'code',result::text;
 assert result->'bills'->0->'createdAt'='null'::jsonb;
 assert result->'payments'->0->'createdAt'='null'::jsonb;
 result:=public.capycash_mutate('save_payment',jsonb_build_object('operationId','legacy-edit','payment',payment||'{"amount":99}'::jsonb),7);
 assert result->'payments'->0->'createdAt'='null'::jsonb;
 assert result->'payments'->0->>'updatedAt' is not null;
 assert (select created_at is not null from private.account_state where owner_id=auth.uid());
 assert (select bool_and(created_at is not null) from private.mutation_receipts where owner_id=auth.uid());
 assert (select bool_and(created_at is not null and updated_at>=created_at) from private.account_rate_limits where owner_id=auth.uid());
end $$;
rollback;
