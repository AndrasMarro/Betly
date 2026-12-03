-- Betly: eigenes Profilbild, Online-Anzeige, Showcase (v3.14.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Bild: entweder eine eigene Karte (avatar), ein hochgeladenes Bild (upload, Bucket «avatars», Ordner = eigene user id) oder das Google-Foto.
-- Online: last_seen, Freunde sehen «online», wenn es jünger als 3 Minuten ist. Showcase: bis 4 Karten und 3 Waffen, nur Besitz.

alter table public.profiles add column if not exists upload text check (upload is null or upload ~ '^[0-9a-f-]{36}/[a-z0-9]{8,40}\.webp$');
alter table public.profiles add column if not exists last_seen timestamptz;
alter table public.profiles add column if not exists show_cards text[] not null default '{}' check (cardinality(show_cards) <= 4);
alter table public.profiles add column if not exists show_weapons text[] not null default '{}' check (cardinality(show_weapons) <= 3);

-- Speicher: öffentlich lesbar, schreiben nur im eigenen Ordner, nur Google-Konten, WebP bis 200 KB
do $do$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('avatars', 'avatars', true, 204800, array['image/webp'])
      on conflict (id) do update set public = true, file_size_limit = 204800, allowed_mime_types = array['image/webp'];
    execute $p$drop policy if exists avatars_insert on storage.objects$p$;
    execute $p$drop policy if exists avatars_update on storage.objects$p$;
    execute $p$drop policy if exists avatars_delete on storage.objects$p$;
    execute $p$create policy avatars_insert on storage.objects for insert to authenticated with check (
      bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
      and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.guest and not p.banned))$p$;
    execute $p$create policy avatars_update on storage.objects for update to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute $p$create policy avatars_delete on storage.objects for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  end if;
end $do$;

-- Karte als Bild (null = Google/Initiale). Setzt das hochgeladene Bild zurück. Fehler: login, card
create or replace function public.set_avatar(p_card text) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  if p_card is not null and not exists (select 1 from public.inventory v where v.user_id = u and v.card_id = p_card and v.qty > 0) then
    raise exception 'card';
  end if;
  update public.profiles set avatar = p_card, upload = null where id = u;
  return p_card;
end $$;
revoke all on function public.set_avatar(text) from public, anon, authenticated;
grant execute on function public.set_avatar(text) to authenticated;

-- Hochgeladenes Bild (Pfad im Bucket «avatars», muss im eigenen Ordner liegen). Fehler: login, guest, path
create or replace function public.set_upload(p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  if exists (select 1 from public.profiles p where p.id = u and p.guest) then raise exception 'guest'; end if;
  if p_path is not null and (p_path !~ '^[0-9a-f-]{36}/[a-z0-9]{8,40}\.webp$' or split_part(p_path, '/', 1) <> u::text) then raise exception 'path'; end if;
  update public.profiles set upload = p_path, avatar = case when p_path is null then avatar else null end where id = u;
  return p_path;
end $$;
revoke all on function public.set_upload(text) from public, anon, authenticated;
grant execute on function public.set_upload(text) to authenticated;

-- Lebenszeichen (der Client ruft es jede Minute); schreibt höchstens alle 30 s
create or replace function public.ping() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set last_seen = now() where id = auth.uid() and (last_seen is null or last_seen < now() - interval '30 seconds')
$$;
revoke all on function public.ping() from public, anon, authenticated;
grant execute on function public.ping() to authenticated;

-- Showcase: bis 4 eigene Karten, bis 3 eigene Waffen, ohne Doppelte. Fehler: login, card, weapon, size
create or replace function public.set_showcase(p_cards text[], p_weapons text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); c text[] := coalesce(p_cards, '{}'); w text[] := coalesce(p_weapons, '{}');
begin
  if u is null then raise exception 'login'; end if;
  if cardinality(c) > 4 or cardinality(w) > 3 then raise exception 'size'; end if;
  if (select count(distinct x) from unnest(c) x) <> cardinality(c) or (select count(distinct x) from unnest(w) x) <> cardinality(w) then raise exception 'size'; end if;
  if exists (select 1 from unnest(c) x where not exists (select 1 from public.inventory v where v.user_id = u and v.card_id = x and v.qty > 0)) then raise exception 'card'; end if;
  if exists (select 1 from unnest(w) x where not exists (select 1 from public.weapon_inv v where v.user_id = u and v.weapon_id = x and v.qty > 0)) then raise exception 'weapon'; end if;
  update public.profiles set show_cards = c, show_weapons = w where id = u;
end $$;
revoke all on function public.set_showcase(text[], text[]) from public, anon, authenticated;
grant execute on function public.set_showcase(text[], text[]) to authenticated;

-- Eigenes Profil fürs Laden des Dialogs
create or replace function public.my_profile() returns table (avatar text, upload text, frame text, show_cards text[], show_weapons text[])
language sql stable security definer set search_path = '' as $$
  select p.avatar, p.upload, p.frame, p.show_cards, p.show_weapons from public.profiles p where p.id = auth.uid()
$$;
revoke all on function public.my_profile() from public, anon, authenticated;
grant execute on function public.my_profile() to authenticated;

drop function if exists public.my_friends();
create or replace function public.my_friends() returns table (id bigint, uid uuid, name text, code text, guest boolean, title text, frame text, avatar text, photo text, upload text, online boolean, state text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return query
    select x.id, x.uid, x.name, x.code, x.guest, x.title, x.frame, x.avatar, x.photo, x.upload, x.online, x.state from (
      select f.id, p.id as uid, p.name, p.friend_code as code, p.guest, p.title, p.frame, p.avatar,
        case when f.accepted then p.photo end as photo,
        case when f.accepted then p.upload end as upload,
        coalesce(f.accepted and p.last_seen > now() - interval '3 minutes', false) as online,
        case when f.accepted then 'friend' when f.to_id = auth.uid() then 'incoming' else 'outgoing' end as state
      from public.friends f
      join public.profiles p on p.id = case when f.from_id = auth.uid() then f.to_id else f.from_id end
      where auth.uid() in (f.from_id, f.to_id) and not p.banned
    ) x order by x.state, x.online desc, x.name, x.id;
end $$;
revoke all on function public.my_friends() from public, anon, authenticated;
grant execute on function public.my_friends() to authenticated;

drop function if exists public.friend_profile(uuid);
create or replace function public.friend_profile(p_friend uuid)
returns table (uid uuid, name text, code text, title text, frame text, avatar text, photo text, upload text, online boolean, since timestamptz, kinds int, cards int, show_cards text[], show_weapons text[])
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); s timestamptz;
begin
  if u is null then raise exception 'login'; end if;
  select f.created_at into s from public.friends f
    where f.accepted and ((f.from_id = u and f.to_id = p_friend) or (f.from_id = p_friend and f.to_id = u));
  if not found then raise exception 'friend'; end if;
  return query select p.id, p.name, p.friend_code, p.title, p.frame, p.avatar, p.photo, p.upload,
      coalesce(p.last_seen > now() - interval '3 minutes', false), s,
      (select count(*)::int from public.inventory v where v.user_id = p.id and v.qty > 0),
      (select coalesce(sum(v.qty), 0)::int from public.inventory v where v.user_id = p.id),
      -- nur, was noch im Besitz ist
      array(select x from unnest(p.show_cards) with ordinality t(x, i) where exists (select 1 from public.inventory v where v.user_id = p.id and v.card_id = x and v.qty > 0) order by i),
      array(select x from unnest(p.show_weapons) with ordinality t(x, i) where exists (select 1 from public.weapon_inv v where v.user_id = p.id and v.weapon_id = x and v.qty > 0) order by i)
    from public.profiles p where p.id = p_friend and not p.banned;
end $$;
revoke all on function public.friend_profile(uuid) from public, anon, authenticated;
grant execute on function public.friend_profile(uuid) to authenticated;
