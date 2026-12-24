-- The day a startup was last checked, so a page with nothing to show can still say how fresh it is.
alter table public.startups add column last_checked_on date;
