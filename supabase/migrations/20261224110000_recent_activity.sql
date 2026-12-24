-- Titles, older sightings and founder links for the startup page.
alter table public.facts add column title text check (char_length(title) between 1 and 300);
alter table public.founders add column linkedin_url text check (linkedin_url ~ '^https://www\.linkedin\.com/in/[^/?#\s]+$');

-- "older" facts passed every test but are not the newest. Visitors can see them, and they never count towards a label.
alter table public.facts drop constraint facts_status_check;
alter table public.facts add constraint facts_status_check check (status in ('used', 'older', 'left_out', 'hidden'));
update public.facts set status = 'older'
where status = 'left_out' and page_date is not null
  and (reason like 'Not newer than a % fact already in use' or reason like 'Older than a % fact already in use');

alter policy "Visitors read used facts of published startups" on public.facts
  using (status in ('used', 'older') and startup_id in (select id from public.startups where published));
alter policy "Visitors read used facts of published startups" on public.facts
  rename to "Visitors read sound facts of published startups";
