-- Donor emails: a private "stop" link for each donor, and a note when their address refuses our mail.
alter table public.donors
  add column stop_token text not null default replace(gen_random_uuid()::text, '-', ''),
  add column email_problem text check (email_problem in ('bounced','complained'));
create unique index donors_stop_token_idx on public.donors (stop_token);

-- Emails count towards the same hard daily ceiling as maps and place search.
alter table public.usage_daily drop constraint usage_daily_kind_check;
alter table public.usage_daily add constraint usage_daily_kind_check check (kind in ('places','map','email'));
