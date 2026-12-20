-- Rustpunt v3: weekmenu (eten) en opvangplanning in de app zelf.
-- Alles blijft binnen het eigen gezin (RLS op household_id), net als de rest.

-- Eigen gerechten (de vaste startlijst zit in de app zelf, recipes.js)
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household() references public.households(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  minutes int not null default 30 check (minutes between 1 and 600),
  make_ahead boolean not null default false,
  seasons text not null default '',
  protein text not null default 'vl',
  base text not null default 'an',
  tip text,
  link text,
  ingredients jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- Avondeten per dag (1 per dag per gezin)
create table public.meals (
  household_id uuid not null default public.my_household() references public.households(id) on delete cascade,
  day date not null,
  recipe_key text,             -- 's:bolo' (startlijst), 'o:<uuid>' (eigen), 'x:restjes' (speciaal)
  title text,
  busy boolean,                -- null = automatisch uit de agenda, true/false = zelf gekozen
  in_agenda boolean not null default false,
  ingredients_done boolean not null default false,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (household_id, day)
);

-- Kinderen en wie kan opvangen (grootmoeders, ...)
create table public.kids (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household() references public.households(id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  sort int not null default 0
);
create table public.helpers (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household() references public.households(id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  phone text,                  -- optioneel: dan opent WhatsApp meteen het juiste gesprek
  sort int not null default 0
);

-- Momenten waarop opvang nodig is
create table public.care_needs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household() references public.households(id) on delete cascade,
  day date not null,
  start_time time,
  end_time time,
  kid_ids uuid[] not null default '{}',
  kind text not null default 'oppassen' check (kind in ('oppassen', 'halen', 'brengen', 'halen-brengen')),
  note text,
  helper_id uuid references public.helpers(id) on delete set null,
  status text not null default 'open' check (status in ('open', 'gevraagd', 'bevestigd', 'geregeld')),
  asked_at timestamptz,
  confirmed_at timestamptz,
  in_agenda boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- Welke weken al nagekeken zijn in de wekelijkse opvangcheck
create table public.care_checks (
  household_id uuid not null default public.my_household() references public.households(id) on delete cascade,
  week date not null,          -- maandag van de eerste week van de check
  done_by uuid default auth.uid(),
  done_at timestamptz not null default now(),
  primary key (household_id, week)
);

create index on public.recipes (household_id);
create index on public.meals (household_id, day);
create index on public.kids (household_id);
create index on public.helpers (household_id);
create index on public.care_needs (household_id, day);
create index on public.care_needs (helper_id);

alter table public.recipes     enable row level security;
alter table public.meals       enable row level security;
alter table public.kids        enable row level security;
alter table public.helpers     enable row level security;
alter table public.care_needs  enable row level security;
alter table public.care_checks enable row level security;

create policy "gezin" on public.recipes for all to authenticated
  using (household_id = (select public.my_household())) with check (household_id = (select public.my_household()));
create policy "gezin" on public.meals for all to authenticated
  using (household_id = (select public.my_household())) with check (household_id = (select public.my_household()));
create policy "gezin" on public.kids for all to authenticated
  using (household_id = (select public.my_household())) with check (household_id = (select public.my_household()));
create policy "gezin" on public.helpers for all to authenticated
  using (household_id = (select public.my_household())) with check (household_id = (select public.my_household()));
create policy "gezin" on public.care_needs for all to authenticated
  using (household_id = (select public.my_household())) with check (household_id = (select public.my_household()));
create policy "gezin" on public.care_checks for all to authenticated
  using (household_id = (select public.my_household())) with check (household_id = (select public.my_household()));

alter publication supabase_realtime add table public.meals, public.care_needs, public.recipes, public.kids, public.helpers;

-- Kinderen en helpers vul je zelf in via de app (Week → Kinderen en oma's).
