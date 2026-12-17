create table public.cc_moloni_catalog (
 singleton boolean primary key default true check(singleton),
 data jsonb, synced timestamptz, locked_until timestamptz not null default '-infinity',
 job_hash text, job_until timestamptz
);
alter table public.cc_moloni_catalog enable row level security;
revoke all on public.cc_moloni_catalog from public,anon,authenticated;
grant select,update on public.cc_moloni_catalog to service_role;
insert into public.cc_moloni_catalog(singleton) values(true);
