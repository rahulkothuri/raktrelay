-- Minutes spent talking to the voice helper count towards a hard daily ceiling too.
alter table public.usage_daily drop constraint usage_daily_kind_check;
alter table public.usage_daily add constraint usage_daily_kind_check check (kind in ('places','map','email','voice'));
