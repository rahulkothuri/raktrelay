-- RaktRelay core. Browsers never query these tables directly except for their own rows.
-- Matching, alerts and the shared family page go through our server, which decides what may be shown.

create table public.donors (
  user_id         text primary key default auth.uid() references auth."user"(id) on delete cascade,
  first_name      text not null check (char_length(first_name) between 1 and 40),
  blood_group     text not null check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-','Oh+','Oh-')),
  sex             text not null check (sex in ('male','female')),
  birth_year      smallint not null check (birth_year between 1940 and 2015),
  weight_ok       boolean not null default false,
  area            text not null check (char_length(area) between 1 and 160),
  -- Rounded to about 1 km, so the database never holds a donor's exact home.
  lat             numeric(4,2) not null check (lat between 6 and 38),
  lon             numeric(5,2) not null check (lon between 68 and 98),
  travel_km       smallint not null default 15 check (travel_km between 2 and 40),
  last_donated    date,
  quiet_from      smallint not null default 22 check (quiet_from between 0 and 23),
  quiet_to        smallint not null default 7 check (quiet_to between 0 and 23),
  wake_if_urgent  boolean not null default false,
  by_email        boolean not null default true,
  by_push         boolean not null default false,
  paused          boolean not null default false,
  consent_at      timestamptz not null default now(),
  created_at      timestamptz not null default now()
);
create index donors_match_idx on public.donors (blood_group, lat, lon) where not paused;
alter table public.donors enable row level security;
create policy donors_select_own on public.donors for select to authenticated using ((select auth.uid()) = user_id);
create policy donors_insert_own on public.donors for insert to authenticated with check ((select auth.uid()) = user_id);
create policy donors_update_own on public.donors for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy donors_delete_own on public.donors for delete to authenticated using ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.donors to authenticated;

create table public.donations (
  id          bigint generated always as identity primary key,
  user_id     text not null default auth.uid() references auth."user"(id) on delete cascade,
  donated_on  date not null check (donated_on between date '1970-01-01' and date '2100-01-01'),
  place       text not null check (char_length(place) between 1 and 120),
  created_at  timestamptz not null default now(),
  unique (user_id, donated_on)
);
alter table public.donations enable row level security;
create policy donations_select_own on public.donations for select to authenticated using ((select auth.uid()) = user_id);
create policy donations_insert_own on public.donations for insert to authenticated with check ((select auth.uid()) = user_id);
create policy donations_delete_own on public.donations for delete to authenticated using ((select auth.uid()) = user_id);
grant select, insert (donated_on, place), delete on public.donations to authenticated;

create table public.push_subs (
  id          bigint generated always as identity primary key,
  user_id     text not null references auth."user"(id) on delete cascade,
  endpoint    text not null unique check (endpoint like 'https://%' and char_length(endpoint) < 1000),
  p256dh      text not null check (char_length(p256dh) < 200),
  auth        text not null check (char_length(auth) < 100),
  created_at  timestamptz not null default now()
);
create index push_subs_user_idx on public.push_subs (user_id);
alter table public.push_subs enable row level security;   -- server only: no grants, no policies

create table public.requests (
  id            uuid primary key default gen_random_uuid(),
  owner_id      text not null references auth."user"(id) on delete cascade,
  share_token   text not null unique check (char_length(share_token) >= 22),
  blood_group   text not null check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-','Oh+','Oh-')),
  component     text not null check (component in ('red_cells','whole_blood','platelets','plasma')),
  units         smallint not null check (units between 1 and 20),
  hospital      text not null check (char_length(hospital) between 2 and 160),
  lat           double precision not null check (lat between 6 and 38),
  lon           double precision not null check (lon between 68 and 98),
  needed        text not null check (needed in ('now','today','tomorrow','later')),
  status        text not null default 'open' check (status in ('open','arranged','cancelled','ended')),
  wave          smallint not null default 0 check (wave between 0 and 3),
  next_wave_at  timestamptz,
  created_at    timestamptz not null default now(),
  closed_at     timestamptz
);
create index requests_owner_idx on public.requests (owner_id, created_at desc);
alter table public.requests enable row level security;
create policy requests_select_own on public.requests for select to authenticated using ((select auth.uid()) = owner_id);
grant select on public.requests to authenticated;

create table public.alerts (
  id            uuid primary key default gen_random_uuid(),
  request_id    uuid not null references public.requests(id) on delete cascade,
  donor_id      text not null references public.donors(user_id) on delete cascade,
  token         text not null unique check (char_length(token) >= 22),
  wave          smallint not null check (wave between 1 and 3),
  distance_km   numeric(5,1) not null,
  -- 'held' means nothing left our servers: outside sending is switched off.
  delivery      text not null default 'held' check (delivery in ('held','sent','failed')),
  answer        text check (answer in ('yes','no')),
  shared_phone  text check (shared_phone ~ '^\+91[6-9][0-9]{9}$'),
  answered_at   timestamptz,
  created_at    timestamptz not null default now(),
  unique (request_id, donor_id)
);
create index alerts_donor_idx on public.alerts (donor_id, created_at desc);
alter table public.alerts enable row level security;     -- server only

create table public.request_events (
  id          bigint generated always as identity primary key,
  request_id  uuid not null references public.requests(id) on delete cascade,
  kind        text not null check (kind in ('created','wave','yes','withdrew','arranged','cancelled','ended')),
  detail      jsonb not null default '{}',
  at          timestamptz not null default now()
);
create index request_events_idx on public.request_events (request_id, id);
alter table public.request_events enable row level security;   -- server only

-- One row per state, blood group and day. Built from the public government list, no personal data.
create table public.stock_daily (
  day          date not null,
  state_code   smallint not null,
  blood_group  text not null,
  units        integer not null check (units >= 0),
  fresh_units  integer not null check (fresh_units >= 0),
  centres      integer not null check (centres >= 0),
  primary key (day, state_code, blood_group)
);
alter table public.stock_daily enable row level security;      -- server only for now
