-- Qualify the argument because jsonb_array_elements also exposes a value column.
create or replace function private.validate_backup(value jsonb) returns void
language plpgsql set search_path = '' as $$
declare record jsonb;
begin
 if jsonb_typeof(validate_backup.value) is distinct from 'object' or validate_backup.value->'version' is distinct from '1'::jsonb or
 jsonb_typeof(validate_backup.value->'bills') is distinct from 'array' or jsonb_typeof(validate_backup.value->'payments') is distinct from 'array' then raise exception 'CAPYCASH_INVALID_BACKUP'; end if;
 for record in select v from jsonb_array_elements(validate_backup.value->'bills') v loop perform private.validate_record(record,'bill'); end loop;
 for record in select v from jsonb_array_elements(validate_backup.value->'payments') v loop perform private.validate_record(record,'payment'); end loop;
 if exists(select 1 from jsonb_array_elements(validate_backup.value->'bills') b group by b->>'id' having count(*)>1) or
 exists(select 1 from jsonb_array_elements(validate_backup.value->'payments') p group by p->>'id' having count(*)>1) then raise exception 'CAPYCASH_DUPLICATE_RECORD'; end if;
 if exists(select 1 from jsonb_array_elements(validate_backup.value->'payments') p where not exists(select 1 from jsonb_array_elements(validate_backup.value->'bills') b where b->>'id'=p->>'billId')) then raise exception 'CAPYCASH_ORPHAN_PAYMENT'; end if;
 if exists(select 1 from jsonb_array_elements(validate_backup.value->'bills') b where (select coalesce(sum((p->>'amount')::numeric),0) from jsonb_array_elements(validate_backup.value->'payments') p where p->>'billId'=b->>'id') > (b->>'amount')::numeric) then raise exception 'CAPYCASH_OVERPAYMENT'; end if;
 if (select coalesce(sum((b->>'amount')::numeric),0) from jsonb_array_elements(validate_backup.value->'bills') b)>9007199254740991 then raise exception 'CAPYCASH_TOTAL_TOO_LARGE'; end if;
end $$;
