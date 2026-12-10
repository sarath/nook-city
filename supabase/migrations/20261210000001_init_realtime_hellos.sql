-- Initial schema, RLS policies, Realtime publication, and seed data for public.hello_signals

create table if not exists public.hello_signals (
  id uuid primary key default gen_random_uuid(),
  sender_name text not null check (char_length(trim(sender_name)) between 1 and 40),
  message text not null check (char_length(trim(message)) between 1 and 140),
  device_finish text not null default 'Natural Titanium' check (device_finish in ('Natural Titanium', 'Space Black', 'Starlight', 'Deep Cobalt')),
  created_at timestamptz not null default now()
);

create index if not exists hello_signals_created_at_idx
  on public.hello_signals (created_at desc);

alter table public.hello_signals enable row level security;

drop policy if exists "Anyone can read hello_signals" on public.hello_signals;
create policy "Anyone can read hello_signals"
  on public.hello_signals
  for select
  using (true);

drop policy if exists "Anyone can insert hello_signals" on public.hello_signals;
create policy "Anyone can insert hello_signals"
  on public.hello_signals
  for insert
  with check (true);

-- Ensure full row data is replicated on Realtime UPDATE and DELETE events
alter table public.hello_signals replica identity full;

-- Safely add public.hello_signals to the supabase_realtime publication
do $$
begin
  if exists (
    select 1
    from pg_publication
    where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'hello_signals'
  ) then
    alter publication supabase_realtime add table public.hello_signals;
  end if;
end
$$;

-- Seed 3 initial Apple-style greetings only when the table is empty
do $$
begin
  if not exists (select 1 from public.hello_signals) then
    insert into public.hello_signals (sender_name, message, device_finish, created_at)
    values
      ('System', 'Hello, world. Designed for real-time connection.', 'Natural Titanium', now() - interval '2 minutes'),
      ('Cupertino Lab', 'Crafted with precision. Synced instantaneously across every screen.', 'Space Black', now() - interval '1 minute'),
      ('Studio', 'Say hello once. Everyone sees it arrive in real time.', 'Starlight', now());
  end if;
end
$$;
