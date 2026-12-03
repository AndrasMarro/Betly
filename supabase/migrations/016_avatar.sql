-- Betly: Profilbild aus der eigenen Sammlung (v3.12.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- avatar = Karten-ID, die man besitzt, oder null (Google-Bild bzw. Initiale). Freunde sehen es in der Freundesliste.

alter table public.profiles add column if not exists avatar text references public.cards on delete set null;
grant select (avatar) on public.profiles to anon, authenticated;

-- Fehler: login, card (unbekannt oder nicht im Besitz)
create or replace function public.set_avatar(p_card text) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  if p_card is not null and not exists (select 1 from public.inventory v where v.user_id = u and v.card_id = p_card and v.qty > 0) then
    raise exception 'card';
  end if;
  update public.profiles set avatar = p_card where id = u;
  return p_card;
end $$;
revoke all on function public.set_avatar(text) from public, anon, authenticated;
grant execute on function public.set_avatar(text) to authenticated;

drop function if exists public.my_friends();
create or replace function public.my_friends() returns table (id bigint, uid uuid, name text, code text, guest boolean, title text, frame text, avatar text, state text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return query
    select x.id, x.uid, x.name, x.code, x.guest, x.title, x.frame, x.avatar, x.state from (
      select f.id, p.id as uid, p.name, p.friend_code as code, p.guest, p.title, p.frame, p.avatar,
        case when f.accepted then 'friend' when f.to_id = auth.uid() then 'incoming' else 'outgoing' end as state
      from public.friends f
      join public.profiles p on p.id = case when f.from_id = auth.uid() then f.to_id else f.from_id end
      where auth.uid() in (f.from_id, f.to_id) and not p.banned
    ) x order by x.state, x.name, x.id;
end $$;
revoke all on function public.my_friends() from public, anon, authenticated;
grant execute on function public.my_friends() to authenticated;
