-- Reminders for circle turns. One row is written before each email, so nobody gets the same one twice.
create table public.circle_mails (
  id         uuid primary key default gen_random_uuid(),
  circle_id  uuid not null references public.circles(id) on delete cascade,
  donor_id   text not null references public.donors(user_id) on delete cascade,
  day        date not null,
  kind       text not null check (kind in ('ask','remind')),
  sent_at    timestamptz not null default now(),
  unique (circle_id, donor_id, day, kind)
);
create index circle_mails_donor_idx on public.circle_mails (donor_id);
alter table public.circle_mails enable row level security;   -- server only

-- Reminders have their own daily ceiling, so they can never use up the emails kept for emergencies.
alter table public.usage_daily drop constraint usage_daily_kind_check;
alter table public.usage_daily add constraint usage_daily_kind_check check (kind in ('places','map','email','voice','turns'));
