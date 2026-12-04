-- Rustpunt — gezinsapp
-- Alle gegevens zijn per gezin afgeschermd met Row Level Security:
-- enkel ingelogde leden van hetzelfde gezin kunnen iets lezen of wijzigen.

create extension if not exists pgcrypto with schema extensions;

-- ── Gezin en leden ─────────────────────────────────────────────
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Ons gezin',
  join_code text not null unique,
  agenda_enabled boolean not null default false,   -- enkel door de eigenaar (via SQL) aan te zetten
  created_at timestamptz not null default now()
);

create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  display_name text not null,
  color text not null default '#7c9a82',
  created_at timestamptz not null default now()
);

-- Welk gezin hoort bij de ingelogde gebruiker?
create or replace function public.my_household()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select household_id from public.members where user_id = auth.uid()
$$;

-- ── Inhoud ─────────────────────────────────────────────────────
create table public.inbox_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household() references public.households(id) on delete cascade,
  text text,
  photo_path text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household() references public.households(id) on delete cascade,
  title text not null,
  notes text,
  size text not null default 'klein' check (size in ('klein','groot')),
  due_date date,
  assignee uuid references auth.users(id) on delete set null,   -- null = nog niemand
  photo_path text,
  done_at timestamptz,
  done_by uuid references auth.users(id) on delete set null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household() references public.households(id) on delete cascade,
  name text not null,
  section text not null default 'Overige',
  done boolean not null default false,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.rest_moments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household() references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  activity text not null,
  kind text not null default 'week' check (kind in ('week','mini')),
  planned_at timestamptz,
  duration_min int not null default 30,
  done_at timestamptz,
  created_at timestamptz not null default now()
);

create index on public.tasks (household_id, done_at);
create index on public.inbox_items (household_id);
create index on public.shopping_items (household_id);
create index on public.rest_moments (household_id, user_id);
create index on public.members (household_id);

-- ── Row Level Security ─────────────────────────────────────────
alter table public.households     enable row level security;
alter table public.members        enable row level security;
alter table public.inbox_items    enable row level security;
alter table public.tasks          enable row level security;
alter table public.shopping_items enable row level security;
alter table public.rest_moments   enable row level security;

create policy "eigen gezin lezen" on public.households
  for select to authenticated using (id = public.my_household());

create policy "gezinsleden lezen" on public.members
  for select to authenticated using (household_id = public.my_household());
create policy "eigen profiel aanpassen" on public.members
  for update to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and household_id = public.my_household());

create policy "gezin" on public.inbox_items for all to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());
create policy "gezin" on public.tasks for all to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());
create policy "gezin" on public.shopping_items for all to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());
create policy "gezin lezen" on public.rest_moments for select to authenticated
  using (household_id = public.my_household());
create policy "eigen rustmomenten" on public.rest_moments for insert to authenticated
  with check (household_id = public.my_household() and user_id = auth.uid());
create policy "eigen rustmomenten wijzigen" on public.rest_moments for update to authenticated
  using (user_id = auth.uid()) with check (household_id = public.my_household() and user_id = auth.uid());
create policy "eigen rustmomenten wissen" on public.rest_moments for delete to authenticated
  using (user_id = auth.uid());

-- ── Gezin aanmaken / aansluiten ────────────────────────────────
create or replace function public.create_household(p_display_name text, p_name text default 'Ons gezin')
returns public.households
language plpgsql security definer
set search_path = public
as $$
declare
  h public.households;
  code text;
begin
  if auth.uid() is null then raise exception 'Niet ingelogd'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'Je hoort al bij een gezin';
  end if;
  loop
    code := upper(substr(translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/=0O1lI', ''), 1, 6));
    exit when length(code) = 6 and not exists (select 1 from public.households where join_code = code);
  end loop;
  insert into public.households (name, join_code) values (coalesce(nullif(trim(p_name), ''), 'Ons gezin'), code)
    returning * into h;
  insert into public.members (user_id, household_id, display_name)
    values (auth.uid(), h.id, trim(p_display_name));
  return h;
end;
$$;

create or replace function public.join_household(p_code text, p_display_name text)
returns public.households
language plpgsql security definer
set search_path = public
as $$
declare
  h public.households;
begin
  if auth.uid() is null then raise exception 'Niet ingelogd'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'Je hoort al bij een gezin';
  end if;
  select * into h from public.households where join_code = upper(trim(p_code));
  if h.id is null then raise exception 'Deze gezinscode bestaat niet'; end if;
  if (select count(*) from public.members where household_id = h.id) >= 6 then
    raise exception 'Dit gezin is vol';
  end if;
  insert into public.members (user_id, household_id, display_name, color)
    values (auth.uid(), h.id, trim(p_display_name), '#c08a6b');
  return h;
end;
$$;

revoke execute on function public.create_household(text, text) from public, anon;
revoke execute on function public.join_household(text, text) from public, anon;
revoke execute on function public.my_household() from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;
grant execute on function public.my_household() to authenticated;

-- ── Foto's (schoolbrieven e.d.) — privé bucket, per gezin ─────
insert into storage.buckets (id, name, public) values ('dump', 'dump', false)
  on conflict (id) do nothing;

create policy "dump lezen" on storage.objects for select to authenticated
  using (bucket_id = 'dump' and (storage.foldername(name))[1] = public.my_household()::text);
create policy "dump opladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'dump' and (storage.foldername(name))[1] = public.my_household()::text);
create policy "dump wissen" on storage.objects for delete to authenticated
  using (bucket_id = 'dump' and (storage.foldername(name))[1] = public.my_household()::text);

-- ── Live bijwerken tussen toestellen ───────────────────────────
alter publication supabase_realtime add table public.tasks, public.inbox_items, public.shopping_items, public.rest_moments;
