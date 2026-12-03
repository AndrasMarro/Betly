-- Betly: Profil (v3.13.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Name: einmal pro 7 Tage gratis, sonst für 10 000 Credits. Google-Foto für Freunde sichtbar. Profil eines Freundes ansehen.

alter table public.profiles add column if not exists name_changed_at timestamptz;
alter table public.profiles add column if not exists photo text check (photo is null or (char_length(photo) <= 500 and photo ~ '^https://[a-z0-9.-]+\.googleusercontent\.com/'));
-- photo bleibt ohne Spalten-Grant: nur Freunde sehen es über my_friends / friend_profile

-- Fehler: login, name, cooldown, funds. Gibt {name, next_free_at, balance} zurück; gleicher Name ändert nichts.
drop function if exists public.rename(text);
create or replace function public.rename(p_name text, p_pay boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); n text := btrim(p_name); p public.profiles; bal numeric; price constant int := 10000;
begin
  if u is null then raise exception 'login'; end if;
  if n is null or char_length(n) not between 2 and 20 or n !~ '^[[:alnum:] ._-]+$' then raise exception 'name'; end if;
  if exists (select 1 from public.blocked_names b where position(lower(b.word) in lower(n)) > 0) then raise exception 'name'; end if;
  select * into p from public.profiles x where x.id = u for update;
  if not found then raise exception 'login'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if n is distinct from p.name then
    if p.name_changed_at is not null and p.name_changed_at > now() - interval '7 days' then
      if not p_pay then raise exception 'cooldown'; end if;
      if coalesce(bal, 0) < price then raise exception 'funds'; end if;
      update public.wallets set balance = balance - price where user_id = u returning balance into bal;
      insert into public.ledger (user_id, delta, reason) values (u, -price, 'shop');
    end if;
    update public.profiles set name = n, name_changed_at = now() where id = u returning * into p;
  end if;
  return jsonb_build_object('name', p.name, 'balance', bal,
    'next_free_at', case when p.name_changed_at is null then null else p.name_changed_at + interval '7 days' end);
end $$;
revoke all on function public.rename(text, boolean) from public, anon, authenticated;
grant execute on function public.rename(text, boolean) to authenticated;

-- Eigener Name und ab wann er wieder gratis geändert werden kann
create or replace function public.my_name() returns table (name text, next_free_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.name, p.name_changed_at + interval '7 days' from public.profiles p where p.id = auth.uid()
$$;
revoke all on function public.my_name() from public, anon, authenticated;
grant execute on function public.my_name() to authenticated;

-- Google-Foto des eigenen Kontos hinterlegen (null löscht). Fehler: login, photo
create or replace function public.set_photo(p_url text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  if p_url is not null and (char_length(p_url) > 500 or p_url !~ '^https://[a-z0-9.-]+\.googleusercontent\.com/') then raise exception 'photo'; end if;
  update public.profiles set photo = p_url where id = auth.uid() and not guest;
end $$;
revoke all on function public.set_photo(text) from public, anon, authenticated;
grant execute on function public.set_photo(text) to authenticated;

drop function if exists public.my_friends();
create or replace function public.my_friends() returns table (id bigint, uid uuid, name text, code text, guest boolean, title text, frame text, avatar text, photo text, state text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return query
    select x.id, x.uid, x.name, x.code, x.guest, x.title, x.frame, x.avatar, x.photo, x.state from (
      select f.id, p.id as uid, p.name, p.friend_code as code, p.guest, p.title, p.frame, p.avatar,
        case when f.accepted then p.photo end as photo,
        case when f.accepted then 'friend' when f.to_id = auth.uid() then 'incoming' else 'outgoing' end as state
      from public.friends f
      join public.profiles p on p.id = case when f.from_id = auth.uid() then f.to_id else f.from_id end
      where auth.uid() in (f.from_id, f.to_id) and not p.banned
    ) x order by x.state, x.name, x.id;
end $$;
revoke all on function public.my_friends() from public, anon, authenticated;
grant execute on function public.my_friends() to authenticated;

-- Profil eines Freundes: Kopf und Sammelstand (Karten über friend_album). Fehler: login, friend
create or replace function public.friend_profile(p_friend uuid)
returns table (uid uuid, name text, code text, title text, frame text, avatar text, photo text, since timestamptz, kinds int, cards int)
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); s timestamptz;
begin
  if u is null then raise exception 'login'; end if;
  select f.created_at into s from public.friends f
    where f.accepted and ((f.from_id = u and f.to_id = p_friend) or (f.from_id = p_friend and f.to_id = u));
  if not found then raise exception 'friend'; end if;
  return query select p.id, p.name, p.friend_code, p.title, p.frame, p.avatar, p.photo, s,
      (select count(*)::int from public.inventory v where v.user_id = p.id and v.qty > 0),
      (select coalesce(sum(v.qty), 0)::int from public.inventory v where v.user_id = p.id)
    from public.profiles p where p.id = p_friend and not p.banned;
end $$;
revoke all on function public.friend_profile(uuid) from public, anon, authenticated;
grant execute on function public.friend_profile(uuid) to authenticated;
