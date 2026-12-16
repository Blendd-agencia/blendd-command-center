create table public.cc_moloni_runs (
 run_day date primary key,
 started_at timestamptz not null default now()
);
create table public.cc_moloni_auth (
 singleton boolean primary key default true check(singleton),
 refresh_token text not null
);
create table public.cc_moloni_drafts (
 account text not null,
 period text not null,
 created_at timestamptz not null default now(),
 document_id bigint unique,
 primary key(account,period)
);
alter table public.cc_moloni_runs enable row level security;
alter table public.cc_moloni_auth enable row level security;
alter table public.cc_moloni_drafts enable row level security;
revoke all on public.cc_moloni_runs,public.cc_moloni_auth,public.cc_moloni_drafts from public, anon, authenticated;
grant select,insert,update on public.cc_moloni_runs,public.cc_moloni_auth,public.cc_moloni_drafts to service_role;
