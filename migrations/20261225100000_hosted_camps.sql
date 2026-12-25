-- Blood camps planned by people on RaktRelay. A licensed blood centre must agree before a camp counts as confirmed.
create table public.hosted_camps (
  id            uuid primary key default gen_random_uuid(),
  owner_id      text not null references auth."user"(id) on delete cascade,
  share_token   text not null unique check (char_length(share_token) >= 22),
  title         text not null check (char_length(title) between 2 and 80),
  venue         text not null check (char_length(venue) between 2 and 160),
  lat           double precision not null check (lat between 6 and 38),
  lon           double precision not null check (lon between 68 and 98),
  day           date not null,
  from_hour     smallint not null check (from_hour between 6 and 19),
  to_hour       smallint not null check (to_hour between 7 and 20),
  expected      smallint not null check (expected between 20 and 500),
  status        text not null default 'planning' check (status in ('planning','confirmed','cancelled')),
  centre_id     text check (char_length(centre_id) between 1 and 40),
  centre_name   text check (char_length(centre_name) <= 200),
  centre_phones text[] not null default '{}',
  done          text[] not null default '{}' check (cardinality(done) <= 12),
  created_at    timestamptz not null default now(),
  check (to_hour > from_hour),
  check (status <> 'confirmed' or centre_id is not null)
);
create index hosted_camps_owner_idx on public.hosted_camps (owner_id, created_at desc);
alter table public.hosted_camps enable row level security;   -- server only: no grants, no policies

create table public.camp_joins (
  id           bigint generated always as identity primary key,
  camp_id      uuid not null references public.hosted_camps(id) on delete cascade,
  user_id      text not null references auth."user"(id) on delete cascade,
  first_name   text not null check (char_length(first_name) between 1 and 40),
  blood_group  text check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-','Oh+','Oh-')),   -- null: they do not know it
  hour         smallint not null check (hour between 6 and 19),
  created_at   timestamptz not null default now(),
  unique (camp_id, user_id)
);
create index camp_joins_user_idx on public.camp_joins (user_id);
alter table public.camp_joins enable row level security;     -- server only
