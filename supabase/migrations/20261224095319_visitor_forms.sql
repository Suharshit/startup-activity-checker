-- The three visitor forms: report a mistake, ask for a check, and get news.
alter table public.visitor_requests
  add column link text check (char_length(link) <= 500 and link ~ '^https?://'),
  -- A scrambled form of the sender's address, only used to stop floods. It is cleared after a day.
  add column sender text check (char_length(sender) <= 64);

create unique index visitor_requests_news_email_idx on public.visitor_requests (lower(email)) where type = 'updates';
create index visitor_requests_created_idx on public.visitor_requests (created_at);

-- Saves one message, unless too many came in. Only the server may call it.
create function public.add_visitor_request(
  request_type text, startup_slug text, request_message text, request_link text, request_email text, request_sender text
)
returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  about bigint;
begin
  -- One at a time, so that many messages at the same moment cannot pass the limits together.
  perform pg_advisory_xact_lock(hashtext('add_visitor_request'));

  update public.visitor_requests set sender = null
  where sender is not null and created_at < now() - interval '1 day';

  if (select count(*) from public.visitor_requests
      where sender = request_sender and created_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.visitor_requests where created_at > now() - interval '1 day') >= 300
  then
    return 'too_many';
  end if;

  if startup_slug is not null then
    select s.id into about from public.startups s where s.slug = startup_slug and s.published;
  end if;
  if request_type = 'mistake' and about is null then
    raise exception 'A report needs a published startup';
  end if;

  insert into public.visitor_requests (type, startup_id, message, link, email, sender)
  values (request_type, about, request_message, request_link, request_email, request_sender)
  -- Someone who is already on the news list gets the same answer, so the form never shows who is on it.
  on conflict (lower(email)) where type = 'updates' do nothing;
  return 'saved';
end
$$;

revoke execute on function public.add_visitor_request(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.add_visitor_request(text, text, text, text, text, text) to service_role;
