-- Rikyu's database. Paste into Supabase's SQL editor and run. Safe to run again.

-- Who has Pro. Not used while accounts are free. People can read their own row; only the server (and you, in the dashboard) can change it.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  pro_until timestamptz
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.add_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke execute on function public.add_profile() from public, anon, authenticated;
drop trigger if exists add_profile on auth.users;
create trigger add_profile after insert on auth.users for each row execute function public.add_profile();
insert into public.profiles (user_id) select id from auth.users on conflict do nothing;

create or replace function public.is_pro() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where user_id = (select auth.uid()) and pro_until > now())
$$;
revoke execute on function public.is_pro() from public, anon;
grant execute on function public.is_pro() to authenticated;

-- Every blunder someone has practised, with its review schedule.
create table if not exists public.blunders (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null check (length(id) <= 100),
  account text not null check (length(account) <= 100),  -- the chess player, e.g. "name" or "lichess/name"
  puzzle jsonb not null check (length(puzzle::text) <= 20000),
  box smallint not null default 0,
  due timestamptz not null,
  tries integer not null default 0,
  wins integer not null default 0,
  practised_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists blunders_newest on public.blunders (user_id, practised_at desc);
alter table public.blunders enable row level security;
revoke all on public.blunders from anon, authenticated;
grant select, insert, update, delete on public.blunders to authenticated;
drop policy if exists "pro members keep their own blunders" on public.blunders;
drop policy if exists "people keep their own blunders" on public.blunders;
create policy "people keep their own blunders" on public.blunders for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
