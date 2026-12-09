-- Betly 041 (v3.39.0): Freundes-Duell mit höchstens 1 000 Credits Einsatz statt 100 000. Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Bestehende Duelle mit höherem Einsatz laufen weiter (Bedingung gilt nur für neue Zeilen: not valid).

alter table public.friend_duels drop constraint if exists friend_duels_stake_check;
alter table public.friend_duels drop constraint if exists friend_duels_stake_max;
alter table public.friend_duels add constraint friend_duels_stake_max check (stake between 0 and 1000) not valid;

-- Einladen. Fehler: login, self, friend, stake, account, deck, funds, limit
create or replace function public.fd_invite(p_to uuid, p_slot int, p_stake int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); bal numeric; cs text[]; d public.friend_duels;
begin
  if u is null then raise exception 'login'; end if;
  if p_to = u then raise exception 'self'; end if;
  if not exists (select 1 from public.friends f where f.accepted and ((f.from_id = u and f.to_id = p_to) or (f.from_id = p_to and f.to_id = u))) then raise exception 'friend'; end if;
  if p_stake is null or p_stake not between 0 and 1000 then raise exception 'stake'; end if;
  -- Geld zwischen Konten nur unter den Regeln des Tauschs (Kontoalter, kein Gast), sonst wäre es ein Überweisungsweg für Zweitkonten
  if p_stake > 0 and not (public.trade_ok(u) and public.trade_ok(p_to)) then raise exception 'account'; end if;
  cs := public.fd_deck(u, p_slot);
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if not found or bal < p_stake then raise exception 'funds'; end if;
  if (select count(*) from public.friend_duels x where (x.a = u or x.b = u) and x.status in ('invited', 'open')) >= 10 then raise exception 'limit'; end if;
  perform public.fd_money(u, -p_stake);
  insert into public.friend_duels (a, b, stake, a_deck, a_hand) values (u, p_to, p_stake, cs, cs) returning * into d;
  return public.fd_view(u, d);
end $$;
revoke all on function public.fd_invite(uuid, int, int) from public, anon, authenticated;
grant execute on function public.fd_invite(uuid, int, int) to authenticated;

