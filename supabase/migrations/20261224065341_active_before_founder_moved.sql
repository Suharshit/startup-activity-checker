-- A startup that is still active keeps "active now" when one founder leaves. The move is shown as a notice instead.
-- A founder who has left does not count as a sign that the startup is active.
create or replace function public.startup_status_on(as_of date)
returns table (startup_id bigint, label text, founder_last_seen date, company_last_active date)
language sql stable security invoker set search_path = ''
as $$
  with dated as (
    select f.startup_id, f.founder_id, f.type, coalesce(f.page_date, f.checked_on) as happened_on
    from public.facts f
    where f.status = 'used' and coalesce(f.page_date, f.checked_on) <= as_of
  ),
  moved as (
    select distinct m.startup_id, m.founder_id
    from dated m
    where m.type = 'founder_moved' and not exists (
      select 1 from dated seen
      where seen.founder_id = m.founder_id and seen.type = 'founder_seen'
        and seen.happened_on >= m.happened_on)
  ),
  closed as (
    select d.startup_id, max(d.happened_on) as closed_on
    from dated d where d.type = 'shutdown' group by d.startup_id
  ),
  -- What counts towards the label: nothing from before a shutdown, and no founder who has left.
  counted as (
    select d.startup_id, d.type, d.happened_on
    from dated d
    left join closed c on c.startup_id = d.startup_id
    where d.type in ('founder_seen', 'company_activity')
      and (c.closed_on is null or d.happened_on > c.closed_on)
      and not (d.type = 'founder_seen' and exists (select 1 from moved m where m.founder_id = d.founder_id))
  )
  select s.id,
    case
      when (select max(c.happened_on) from counted c where c.startup_id = s.id) >= as_of - 60
        then 'active_now'
      when exists (select 1 from moved m where m.startup_id = s.id)
        then 'founder_moved'
      when (select max(c.happened_on) from counted c where c.startup_id = s.id and c.type = 'founder_seen')
        >= (as_of - interval '12 months')::date
        then 'seen_past_year'
      else 'no_recent_activity'
    end,
    (select max(d.happened_on) from dated d where d.startup_id = s.id and d.type = 'founder_seen'),
    (select max(d.happened_on) from dated d where d.startup_id = s.id and d.type = 'company_activity')
  from public.startups s
$$;
