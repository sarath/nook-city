-- Grant table access on public.hello_signals to Supabase API roles (RLS policies enforce row-level rules)

grant usage on schema public to anon, authenticated;
grant select, insert on table public.hello_signals to anon, authenticated;
