create table public.cc_billing_setup (
 scope text primary key,
 rules jsonb not null
);
alter table public.cc_billing_setup enable row level security;
revoke all on public.cc_billing_setup from public, anon, authenticated;
grant select on public.cc_billing_setup to authenticated;
create policy billing_setup_admin on public.cc_billing_setup for select to authenticated using (cc_private.is_workspace_admin());
