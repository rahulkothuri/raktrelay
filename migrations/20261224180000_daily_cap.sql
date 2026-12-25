-- A hard daily ceiling on calls that cost money, shared by every copy of the server.
create table public.usage_daily (
  day   date not null,
  kind  text not null check (kind in ('places','map')),
  used  integer not null default 0,
  primary key (day, kind)
);
alter table public.usage_daily enable row level security;   -- server only

create function public.take_daily(p_kind text, p_max integer) returns boolean
language sql volatile set search_path = '' as $$
  with bump as (
    insert into public.usage_daily as u (day, kind, used)
    values ((now() at time zone 'Asia/Kolkata')::date, p_kind, 1)
    on conflict (day, kind) do update set used = u.used + 1 where u.used < p_max
    returning 1
  )
  select exists (select 1 from bump);
$$;
revoke all on function public.take_daily(text, integer) from public, anon, authenticated;
grant execute on function public.take_daily(text, integer) to service_role;
