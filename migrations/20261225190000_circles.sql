-- Thalassemia circles: a small group of donors who take turns for one child. The child's name is never asked for.
create table public.circles (
  id           uuid primary key default gen_random_uuid(),
  owner_id     text not null references auth."user"(id) on delete cascade,
  share_token  text not null unique check (char_length(share_token) >= 22),
  name         text not null check (char_length(name) between 2 and 60),
  blood_group  text not null check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-','Oh+','Oh-')),
  units        smallint not null check (units between 1 and 3),
  every_days   smallint not null check (every_days in (14, 21, 28, 35)),
  next_day     date not null,
  hospital     text not null check (char_length(hospital) between 2 and 160),
  lat          double precision not null check (lat between 6 and 38),
  lon          double precision not null check (lon between 68 and 98),
  open         boolean not null default true,    -- shown to matching donors nearby
  ended        boolean not null default false,
  created_at   timestamptz not null default now()
);
create index circles_owner_idx on public.circles (owner_id);
create index circles_near_idx on public.circles (lat, lon) where open and not ended;
alter table public.circles enable row level security;         -- server only: no grants, no policies

create table public.circle_members (
  id          bigint generated always as identity primary key,
  circle_id   uuid not null references public.circles(id) on delete cascade,
  donor_id    text not null unique references public.donors(user_id) on delete cascade,   -- one circle each: a donor gives three or four times a year
  phone       text check (phone ~ '^\+91[6-9][0-9]{9}$'),
  created_at  timestamptz not null default now()
);
create index circle_members_idx on public.circle_members (circle_id, id);
alter table public.circle_members enable row level security;  -- server only

create table public.circle_turns (
  id          bigint generated always as identity primary key,
  circle_id   uuid not null references public.circles(id) on delete cascade,
  donor_id    text references public.donors(user_id) on delete set null,   -- a gift still counts after the donor leaves, without a name
  day         date not null,
  answer      text not null check (answer in ('yes','no','gave')),
  at          timestamptz not null default now(),
  unique (circle_id, donor_id, day)
);
create index circle_turns_donor_idx on public.circle_turns (donor_id);
alter table public.circle_turns enable row level security;    -- server only
