-- Corrected map positions for blood centres whose official position is missing or a shared placeholder.
-- exact = the hospital itself was found. Otherwise the point is only its town.
create table public.centre_places (
  centre_id   text primary key check (char_length(centre_id) between 1 and 40),
  state_code  smallint not null,
  lat         double precision not null check (lat between 6 and 38),
  lon         double precision not null check (lon between 68 and 98),
  exact       boolean not null,
  found_at    timestamptz not null default now()
);
create index centre_places_state_idx on public.centre_places (state_code);
alter table public.centre_places enable row level security;    -- server only
