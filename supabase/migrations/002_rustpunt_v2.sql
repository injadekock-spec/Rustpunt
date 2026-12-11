-- Rustpunt v2: samen-taken, ruim plannen, meldingen, piekerparking, avondafsluiting

-- ── Taken: samen + ruim plannen ───────────────────────────────
alter table public.tasks
  add column together boolean not null default false,
  add column due_scope text not null default 'dag' check (due_scope in ('dag','week','maand'));

-- ── Meldingen: voorkeuren per persoon ─────────────────────────
alter table public.members
  add column notify_enabled boolean not null default false,
  add column notify_morning time default '06:30',
  add column notify_evening time default null;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy "eigen abonnementen" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Enkel voor de server (geen policies = niet bereikbaar voor app-gebruikers)
create table public.notification_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  day date not null,
  primary key (user_id, kind, day)
);
alter table public.notification_log enable row level security;

create table public.app_secrets (
  name text primary key,
  value text not null
);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
revoke all on public.notification_log from anon, authenticated;

-- ── Piekerparking: strikt privé per persoon ───────────────────
create table public.worries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  text text not null,
  look_at date,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.worries enable row level security;
create policy "eigen piekers" on public.worries for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── Avondafsluiting: wat lukte vandaag (privé) ────────────────
create table public.day_notes (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  good text,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.day_notes enable row level security;
create policy "eigen dagnotities" on public.day_notes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── Planner voor meldingen (elke 5 minuten) ───────────────────
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

select cron.schedule(
  'rustpunt-meldingen',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://cogyljknypknsvqjiooy.supabase.co/functions/v1/meldingen',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select value from public.app_secrets where name = 'cron_secret')),
    body := '{"mode":"cron"}'::jsonb
  );
  $$
);
-- De geheime waarden (cron_secret, vapid_public, vapid_private) worden apart
-- in public.app_secrets gezet en staan niet in deze code.
