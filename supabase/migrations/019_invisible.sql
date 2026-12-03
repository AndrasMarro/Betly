-- Betly: unsichtbar (v3.16.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Wer unsichtbar ist, schreibt kein Lebenszeichen mehr; Freunde sehen ihn damit als offline.
alter table public.profiles add column if not exists invisible boolean not null default false;

create or replace function public.set_invisible(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  update public.profiles set invisible = coalesce(p_on, false),
    last_seen = case when coalesce(p_on, false) then null else now() end
  where id = auth.uid();
end $$;
revoke all on function public.set_invisible(boolean) from public, anon, authenticated;
grant execute on function public.set_invisible(boolean) to authenticated;

create or replace function public.ping() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set last_seen = now() where id = auth.uid() and not invisible and (last_seen is null or last_seen < now() - interval '30 seconds')
$$;
revoke all on function public.ping() from public, anon, authenticated;
grant execute on function public.ping() to authenticated;

drop function if exists public.my_profile();
create or replace function public.my_profile() returns table (avatar text, upload text, frame text, show_cards text[], show_weapons text[], invisible boolean)
language sql stable security definer set search_path = '' as $$
  select p.avatar, p.upload, p.frame, p.show_cards, p.show_weapons, p.invisible from public.profiles p where p.id = auth.uid()
$$;
revoke all on function public.my_profile() from public, anon, authenticated;
grant execute on function public.my_profile() to authenticated;
