-- Betly: Freundesliste mit Tag (Name#CODE). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
drop function if exists public.my_friends();
create or replace function public.my_friends() returns table (id bigint, uid uuid, name text, code text, guest boolean, title text, state text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return query
    select x.id, x.uid, x.name, x.code, x.guest, x.title, x.state from (
      select f.id, p.id as uid, p.name, p.friend_code as code, p.guest, p.title,
        case when f.accepted then 'friend' when f.to_id = auth.uid() then 'incoming' else 'outgoing' end as state
      from public.friends f
      join public.profiles p on p.id = case when f.from_id = auth.uid() then f.to_id else f.from_id end
      where auth.uid() in (f.from_id, f.to_id) and not p.banned
    ) x order by x.state, x.name, x.id;
end $$;
revoke all on function public.my_friends() from public, anon, authenticated;
grant execute on function public.my_friends() to authenticated;
