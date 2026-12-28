create table private.account_rate_limits (
 owner_id uuid not null references auth.users(id) on delete cascade,
 bucket text not null check(bucket in ('read','write','delete_start','delete_confirm')),
 window_start timestamptz not null,
 hits integer not null check(hits>0),
 primary key(owner_id,bucket)
);
alter table private.account_rate_limits enable row level security;
revoke all on private.account_rate_limits from public,anon,authenticated;

-- Every browser read must use the guarded RPC, including older installed clients.
revoke select on public.bills,public.payments from authenticated;
revoke execute on function private.snapshot(),private.mutate(text,jsonb,bigint),private.begin_account_deletion(),private.prepare_account_deletion(uuid) from authenticated;

create function private.rate_limited_call(bucket text, action text default null, payload jsonb default null, expected_revision bigint default null, challenge_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare allowance integer; seconds integer; window_now timestamptz; window_time timestamptz; retry_after integer;
begin
 case bucket
  when 'read' then allowance:=60; seconds:=60;
  when 'write' then allowance:=30; seconds:=60;
  when 'delete_start' then allowance:=3; seconds:=600;
  when 'delete_confirm' then allowance:=5; seconds:=600;
  else raise exception 'CAPYCASH_INVALID_OPERATION' using errcode='22023';
 end case;
 if auth.uid() is null then raise exception 'CAPYCASH_AUTH_REQUIRED' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 if not exists(select 1 from auth.sessions s where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id') then
  raise exception 'CAPYCASH_ACCOUNT_UNAVAILABLE' using errcode='42501';
 end if;
 window_now:=clock_timestamp();
 insert into private.account_rate_limits as r(owner_id,bucket,window_start,hits)
 values(auth.uid(),bucket,window_now,1)
 on conflict on constraint account_rate_limits_pkey do update set
  window_start=case when r.window_start<=window_now-make_interval(secs=>seconds) then window_now else r.window_start end,
  hits=case when r.window_start<=window_now-make_interval(secs=>seconds) then 1 else r.hits+1 end
 where r.window_start<=window_now-make_interval(secs=>seconds) or r.hits<allowance
 returning window_start into window_time;
 if not found then
  select r.window_start into window_time from private.account_rate_limits r where r.owner_id=auth.uid() and r.bucket=rate_limited_call.bucket;
  retry_after:=greatest(1,ceil(extract(epoch from window_time+make_interval(secs=>seconds)-window_now))::integer);
  perform set_config('response.status','429',true);
  perform set_config('response.headers',jsonb_build_array(jsonb_build_object('Retry-After',retry_after::text),jsonb_build_object('Cache-Control','no-store'))::text,true);
  return jsonb_build_object('code','CAPYCASH_RATE_LIMITED','message','Too many requests. Try again in '||retry_after||' seconds.','details',retry_after::text,'retryAfterSeconds',retry_after);
 end if;
 -- Catch business failures inside a savepoint so their quota usage still commits.
 begin
  case bucket
   when 'read' then return private.snapshot();
   when 'write' then return private.mutate(action,payload,expected_revision);
   when 'delete_start' then return private.begin_account_deletion();
   when 'delete_confirm' then
    perform private.prepare_account_deletion(challenge_id);
    return jsonb_build_object('prepared',true);
  end case;
 exception when others then
  perform set_config('response.status',case when sqlstate='42501' then '403' else '400' end,true);
  return jsonb_build_object('code',sqlstate,'message',sqlerrm,'details',null);
 end;
end $$;
revoke all on function private.rate_limited_call(text,text,jsonb,bigint,uuid) from public,anon,authenticated;
grant execute on function private.rate_limited_call(text,text,jsonb,bigint,uuid) to authenticated;

create or replace function public.capycash_snapshot() returns jsonb language sql security invoker set search_path = '' as $$ select private.rate_limited_call('read') $$;
create or replace function public.capycash_mutate(action text,payload jsonb,expected_revision bigint default null) returns jsonb language sql security invoker set search_path = '' as $$ select private.rate_limited_call('write',action,payload,expected_revision) $$;
create or replace function public.capycash_begin_account_deletion() returns jsonb language sql security invoker set search_path = '' as $$ select private.rate_limited_call('delete_start') $$;
drop function public.capycash_prepare_account_deletion(uuid);
create function public.capycash_prepare_account_deletion(challenge_id uuid) returns jsonb language sql security invoker set search_path = '' as $$ select private.rate_limited_call('delete_confirm',challenge_id=>challenge_id) $$;
revoke all on function public.capycash_prepare_account_deletion(uuid) from public,anon,authenticated;
grant execute on function public.capycash_prepare_account_deletion(uuid) to authenticated;

create or replace function private.deletion_complete(account_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select account_id is not null
 and not exists(select 1 from auth.users where id=account_id)
 and not exists(select 1 from auth.sessions where user_id=account_id)
 and not exists(select 1 from public.bills where owner_id=account_id)
 and not exists(select 1 from public.payments where owner_id=account_id)
 and not exists(select 1 from private.account_state where owner_id=account_id)
 and not exists(select 1 from private.mutation_receipts where owner_id=account_id)
 and not exists(select 1 from private.account_deletions where owner_id=account_id)
 and not exists(select 1 from private.account_rate_limits where owner_id=account_id)
$$;
