create table private.account_deletions (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 challenge_id uuid not null default gen_random_uuid(),
 original_session uuid not null,
 requested_at timestamptz not null default clock_timestamp(),
 deleting boolean not null default false
);
alter table private.account_deletions enable row level security;
revoke all on private.account_deletions from public,anon,authenticated;

create function private.account_access_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null
 and exists (select 1 from auth.sessions s where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id')
 and not exists (select 1 from private.account_deletions d where d.owner_id=auth.uid() and d.deleting)
$$;

-- Keep the billing rules intact, but guard every historically callable entry point.
alter function private.snapshot() rename to snapshot_before_account_deletion;
alter function private.mutate(text,jsonb,bigint) rename to mutate_before_account_deletion;
revoke all on function private.snapshot_before_account_deletion(),private.mutate_before_account_deletion(text,jsonb,bigint) from public,anon,authenticated;

create function private.snapshot() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null then raise exception 'CAPYCASH_AUTH_REQUIRED' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 if not private.account_access_allowed() then raise exception 'CAPYCASH_ACCOUNT_UNAVAILABLE' using errcode='42501'; end if;
 return private.snapshot_before_account_deletion();
end $$;

create function private.mutate(action text,payload jsonb,expected_revision bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null then raise exception 'CAPYCASH_AUTH_REQUIRED' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 if not private.account_access_allowed() then raise exception 'CAPYCASH_ACCOUNT_UNAVAILABLE' using errcode='42501'; end if;
 return private.mutate_before_account_deletion(action,payload,expected_revision);
end $$;

create or replace function public.capycash_snapshot() returns jsonb language sql security invoker set search_path = '' as $$ select private.snapshot() $$;
create or replace function public.capycash_mutate(action text,payload jsonb,expected_revision bigint default null) returns jsonb language sql security invoker set search_path = '' as $$ select private.mutate(action,payload,expected_revision) $$;
alter policy own_bills on public.bills using (owner_id=(select auth.uid()) and (select private.account_access_allowed()));
alter policy own_payments on public.payments using (owner_id=(select auth.uid()) and (select private.account_access_allowed()));

create function private.begin_account_deletion() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pending private.account_deletions;
begin
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 if not private.account_access_allowed() then raise exception 'CAPYCASH_ACCOUNT_UNAVAILABLE' using errcode='42501'; end if;
 insert into private.account_deletions(owner_id,original_session)
 values(auth.uid(),(auth.jwt()->>'session_id')::uuid)
 on conflict(owner_id) do update set challenge_id=gen_random_uuid(), original_session=excluded.original_session, requested_at=clock_timestamp()
 returning * into pending;
 return jsonb_build_object('challengeId',pending.challenge_id,'expiresAt',extract(epoch from pending.requested_at+interval '10 minutes')*1000);
end $$;

create function private.prepare_account_deletion(challenge_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pending private.account_deletions; current_session auth.sessions;
begin
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 select * into current_session from auth.sessions s where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id';
 if not found then raise exception 'CAPYCASH_ACCOUNT_UNAVAILABLE' using errcode='42501'; end if;
 select * into pending from private.account_deletions d where d.owner_id=auth.uid() and d.challenge_id=prepare_account_deletion.challenge_id for update;
 if not found or pending.requested_at<clock_timestamp()-interval '10 minutes'
 or current_session.id=pending.original_session or current_session.created_at<pending.requested_at
 or not coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"oauth"}]'::jsonb then
  raise exception 'CAPYCASH_REAUTH_REQUIRED' using errcode='42501';
 end if;
 update private.account_deletions set deleting=true where owner_id=auth.uid();
end $$;

create function private.deletion_complete(account_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select account_id is not null
 and not exists(select 1 from auth.users where id=account_id)
 and not exists(select 1 from auth.sessions where user_id=account_id)
 and not exists(select 1 from public.bills where owner_id=account_id)
 and not exists(select 1 from public.payments where owner_id=account_id)
 and not exists(select 1 from private.account_state where owner_id=account_id)
 and not exists(select 1 from private.mutation_receipts where owner_id=account_id)
 and not exists(select 1 from private.account_deletions where owner_id=account_id)
$$;

create function public.capycash_begin_account_deletion() returns jsonb language sql security invoker set search_path = '' as $$ select private.begin_account_deletion() $$;
create function public.capycash_prepare_account_deletion(challenge_id uuid) returns void language sql security invoker set search_path = '' as $$ select private.prepare_account_deletion(challenge_id) $$;
create function public.capycash_deletion_complete(account_id uuid) returns boolean language sql security invoker set search_path = '' as $$ select private.deletion_complete(account_id) $$;

revoke all on function private.account_access_allowed(),private.snapshot(),private.mutate(text,jsonb,bigint),private.begin_account_deletion(),private.prepare_account_deletion(uuid),private.deletion_complete(uuid) from public,anon,authenticated;
grant execute on function private.account_access_allowed(),private.snapshot(),private.mutate(text,jsonb,bigint),private.begin_account_deletion(),private.prepare_account_deletion(uuid) to authenticated;
grant usage on schema private to service_role;
grant execute on function private.deletion_complete(uuid) to service_role;
revoke all on function public.capycash_begin_account_deletion(),public.capycash_prepare_account_deletion(uuid),public.capycash_deletion_complete(uuid) from public,anon,authenticated;
grant execute on function public.capycash_begin_account_deletion(),public.capycash_prepare_account_deletion(uuid) to authenticated;
grant execute on function public.capycash_deletion_complete(uuid) to service_role;
