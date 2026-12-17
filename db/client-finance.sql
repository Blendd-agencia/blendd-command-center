create table public.cc_portal_accounts(
 id uuid primary key default gen_random_uuid(),
 email text unique not null check (email=lower(email) and length(email)<=254),
 user_id uuid unique references auth.users(id) on delete cascade,
 invite_hash text unique, invite_until timestamptz, activated_at timestamptz,
 revoked boolean not null default false,
 test_only boolean not null default true check(test_only),
 profile jsonb not null default '{}' check(jsonb_typeof(profile)='object' and octet_length(profile::text)<8192),
 created_at timestamptz default now() not null
);
create table public.cc_portal_invoices(
 id uuid primary key default gen_random_uuid(),
 account_id uuid references public.cc_portal_accounts(id) not null,
 number text not null unique, issued date not null, due date not null check(due>=issued),
 service text not null, net integer not null check(net between 1 and 100000000),
 tax integer not null check(tax in (0,6,13,23)), total integer not null check(total=net+round(net::numeric*tax/100)),
 snapshot jsonb not null, created_at timestamptz not null default now(),
 paid integer not null default 0 check(paid between 0 and total),
 sent_at timestamptz, sending_at timestamptz, provider_id text,
 test_only boolean not null default true check(test_only),
 unique(account_id,issued,service,net,tax)
);
create table public.cc_portal_limits(
 bucket text primary key, since timestamptz not null, hits integer not null
);
alter table public.cc_portal_accounts enable row level security;
alter table public.cc_portal_invoices enable row level security;
alter table public.cc_portal_limits enable row level security;
revoke all on public.cc_portal_accounts,public.cc_portal_invoices,public.cc_portal_limits from public,anon,authenticated;
grant select,insert,update on public.cc_portal_accounts,public.cc_portal_invoices,public.cc_portal_limits to service_role;
create function public.cc_portal_limit(k text) returns boolean language plpgsql set search_path='' as $$
declare n integer;
begin
 insert into public.cc_portal_limits as t values(k,now(),1)
 on conflict(bucket) do update set hits=case when t.since<now()-interval '10 minutes' then 1 else t.hits+1 end,
 since=case when t.since<now()-interval '10 minutes' then now() else t.since end returning hits into n;
 return n<=15;
end $$;
revoke all on function public.cc_portal_limit(text) from public,anon,authenticated;
grant execute on function public.cc_portal_limit(text) to service_role;
