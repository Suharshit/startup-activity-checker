-- New objects stay private until a grant below opens them.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges for role postgres revoke execute on functions from public;

create table public.startups (
  id bigint generated always as identity primary key,
  yc_id bigint unique,
  slug text not null unique,
  name text not null,
  website text,
  yc_batch text,
  yc_status text,
  team_size integer check (team_size >= 0),
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.founders (
  id bigint generated always as identity primary key,
  startup_id bigint not null references public.startups (id) on delete cascade,
  name text not null,
  yc_role text,
  created_at timestamptz not null default now(),
  unique (startup_id, name),
  unique (id, startup_id)
);

-- One claim from one source. Rows are never deleted by the app: they are the history.
create table public.facts (
  id bigint generated always as identity primary key,
  startup_id bigint not null references public.startups (id) on delete cascade,
  founder_id bigint,
  type text not null check (type in
    ('founder_seen', 'company_activity', 'founder_moved', 'shutdown', 'sale', 'new_name')),
  summary text not null,
  source_url text not null check (source_url ~ '^https?://'),
  -- If only a month or year is known, this is the earliest possible day.
  page_date date,
  date_precision text check (date_precision in ('day', 'month', 'year')),
  checked_on date not null,
  status text not null check (status in ('used', 'left_out', 'hidden')),
  reason text not null,
  important boolean generated always as
    (type in ('founder_moved', 'shutdown', 'sale', 'new_name')) stored,
  created_at timestamptz not null default now(),
  -- The founder must belong to the same startup.
  foreign key (founder_id, startup_id) references public.founders (id, startup_id),
  check ((page_date is null) = (date_precision is null)),
  check (page_date <= checked_on),
  check (status <> 'used' or type not in ('founder_seen', 'founder_moved') or founder_id is not null),
  -- Only an important change may use the day it was checked as its date.
  check (status <> 'used' or page_date is not null
    or type in ('founder_moved', 'shutdown', 'sale', 'new_name')),
  unique nulls not distinct (startup_id, founder_id, type, source_url, page_date)
);

create table public.label_history (
  id bigint generated always as identity primary key,
  startup_id bigint not null references public.startups (id) on delete cascade,
  label text not null check (label in
    ('founder_moved', 'active_now', 'seen_past_year', 'no_recent_activity')),
  founder_last_seen date,
  company_last_active date,
  changed_on date not null,
  created_at timestamptz not null default now(),
  unique (startup_id, changed_on)
);

create table public.visitor_requests (
  id bigint generated always as identity primary key,
  type text not null check (type in ('mistake', 'check_startup', 'updates')),
  startup_id bigint references public.startups (id) on delete set null,
  message text check (char_length(message) <= 2000),
  email text check (char_length(email) <= 320),
  status text not null default 'new' check (status in ('new', 'done')),
  created_at timestamptz not null default now()
);

create table public.check_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  result text not null default 'running' check (result in ('running', 'succeeded', 'failed')),
  startups_checked integer not null default 0,
  errors jsonb not null default '[]'
);

create index facts_founder_idx on public.facts (founder_id, startup_id);
create index visitor_requests_startup_idx on public.visitor_requests (startup_id);

-- The only place where labels are worked out.
create function public.startup_status_on(as_of date)
returns table (startup_id bigint, label text, founder_last_seen date, company_last_active date)
language sql stable security invoker set search_path = ''
as $$
  with dated as (
    select f.startup_id, f.founder_id, f.type, coalesce(f.page_date, f.checked_on) as happened_on
    from public.facts f
    where f.status = 'used' and coalesce(f.page_date, f.checked_on) <= as_of
  ),
  closed as (
    select d.startup_id, max(d.happened_on) as closed_on
    from dated d where d.type = 'shutdown' group by d.startup_id
  ),
  summary as (
    select s.id as startup_id,
      max(d.happened_on) filter (where d.type = 'founder_seen') as founder_last_seen,
      max(d.happened_on) filter (where d.type = 'company_activity') as company_last_active,
      -- Activity from before a shutdown no longer counts towards the label.
      max(d.happened_on) filter (where d.type = 'founder_seen'
        and (c.closed_on is null or d.happened_on > c.closed_on)) as founder_open,
      max(d.happened_on) filter (where d.type in ('founder_seen', 'company_activity')
        and (c.closed_on is null or d.happened_on > c.closed_on)) as any_open
    from public.startups s
    left join dated d on d.startup_id = s.id
    left join closed c on c.startup_id = s.id
    group by s.id
  )
  select x.startup_id,
    case
      when exists (
        select 1 from dated m
        where m.startup_id = x.startup_id and m.type = 'founder_moved'
          and not exists (
            select 1 from dated seen
            where seen.founder_id = m.founder_id and seen.type = 'founder_seen'
              and seen.happened_on >= m.happened_on)
      ) then 'founder_moved'
      when x.any_open >= as_of - 60 then 'active_now'
      when x.founder_open >= (as_of - interval '12 months')::date then 'seen_past_year'
      else 'no_recent_activity'
    end,
    x.founder_last_seen, x.company_last_active
  from summary x
$$;

create view public.startup_status with (security_invoker = true) as
  select * from public.startup_status_on(current_date);

-- Adds a history row for each published startup whose label changed.
create function public.record_label_changes(as_of date default current_date)
returns integer
language sql security invoker set search_path = ''
as $$
  with added as (
    insert into public.label_history (startup_id, label, founder_last_seen, company_last_active, changed_on)
    select st.startup_id, st.label, st.founder_last_seen, st.company_last_active, as_of
    from public.startup_status_on(as_of) st
    join public.startups s on s.id = st.startup_id and s.published
    left join lateral (
      select h.label from public.label_history h
      where h.startup_id = st.startup_id order by h.changed_on desc limit 1
    ) last on true
    where last.label is distinct from st.label
    on conflict (startup_id, changed_on) do update
      set label = excluded.label, founder_last_seen = excluded.founder_last_seen,
          company_last_active = excluded.company_last_active
    returning 1
  )
  select count(*)::integer from added
$$;

alter table public.startups enable row level security;
alter table public.founders enable row level security;
alter table public.facts enable row level security;
alter table public.label_history enable row level security;
alter table public.visitor_requests enable row level security;
alter table public.check_runs enable row level security;

create policy "Visitors read published startups" on public.startups
  for select to anon, authenticated using (published);
create policy "Visitors read founders of published startups" on public.founders
  for select to anon, authenticated using (startup_id in (select id from public.startups where published));
create policy "Visitors read used facts of published startups" on public.facts
  for select to anon, authenticated
  using (status = 'used' and startup_id in (select id from public.startups where published));
create policy "Visitors read label history of published startups" on public.label_history
  for select to anon, authenticated using (startup_id in (select id from public.startups where published));

-- visitor_requests and check_runs have no visitor access. The server writes them with the secret key.
grant select on public.startups, public.founders, public.facts, public.label_history, public.startup_status
  to anon, authenticated;
grant execute on function public.startup_status_on(date) to anon, authenticated, service_role;
grant select, insert, update, delete on public.startups, public.founders, public.facts,
  public.label_history, public.visitor_requests, public.check_runs to service_role;
grant select on public.startup_status to service_role;
grant execute on function public.record_label_changes(date) to service_role;
