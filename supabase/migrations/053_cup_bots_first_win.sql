-- Betly 053: stärkere Turnier-Bots und Bonus für den ersten Turniersieg. Im SQL Editor einfügen und «Run» drücken (nach 052). Mehrfach ausführen schadet nicht.
-- Bots: Budget 12/14/16/18… statt 10/12/14…, je Kostenklasse gute statt zufällige Karten (Werte-Summe plus Tages-Würfel 0-59), skill 44-98, edge 3/6/6/11/11/12/12.
-- Simuliert (96 Tage): vorher gewann ein Spieler mit 20 Packs das Turnier an 93-100 % der Tage, jetzt an 12-30 %, mit 50 Packs an 18-36 %.
-- Bonus: einmal pro Konto 10 000 Credits, ein Sammler-Pack und der Nametag title-cup-champion (Tagesturnier oder Spieler-Turnier, 054).

insert into public.shop_items (id, kind, price, sort, active, unlock_only) values ('title-cup-champion', 'title', 1, 141, false, true)
on conflict (id) do update set kind = excluded.kind, sort = excluded.sort, active = false, unlock_only = true;

create table if not exists public.duel_cup_first (
  user_id uuid primary key references auth.users on delete cascade, at timestamptz not null default now(),
  cup_day date, pcup uuid, cards text[]
);
alter table public.duel_cup_first enable row level security;
revoke all on public.duel_cup_first from anon, authenticated;

-- Bot auf Platz p_seat (1-7) an diesem Tag.
create or replace function public.cup_bot(p_day date, p_seat int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare names text[] := array['Rosi Zahnrad', 'Käthi Kupfer', 'Beppo Würfel', 'Frida Funke', 'Hugo Hebel', 'Nelly Nuss', 'Otto Orbit',
    'Lilo Lampe', 'Max Murmel', 'Trudi Tinte', 'Ede Eisen', 'Pia Pixel', 'Kurt Kessel', 'Zora Zinn'];
  nm text; room int := least(18, 10 + 2 * p_seat); cap int := least(18, 10 + 2 * p_seat); need int := 6; deck text[] := '{}'; t int; pick text; pc int;
begin
  if p_seat is null or p_seat not between 1 and 7 then raise exception 'seat'; end if;
  select n into nm from unnest(names) n order by md5(p_day::text || n), n offset p_seat - 1 limit 1;
  -- je Karte die Kosten anpeilen, die das Budget gleichmässig ausschöpfen (room / need); unter diesen Karten die stärkste nach Werten plus Tages-Würfel
  while need > 0 loop
    t := greatest(1, least(5, round(room::numeric / need)::int));
    select c.id, public.duel_cost(c.id) into pick, pc from public.cards c
      where c.series = 1 and not (c.id = any (deck)) and public.duel_cost(c.id) + (need - 1) <= room
      order by abs(public.duel_cost(c.id) - t),
        c.power + c.s1 + c.s2 + ('x' || substr(md5(p_day::text || ':' || p_seat || ':' || c.id), 1, 6))::bit(24)::int % 60 desc, c.id limit 1;
    exit when pick is null;
    deck := deck || pick; room := room - pc; need := need - 1;
  end loop;
  return jsonb_build_object('name', nm, 'deck', to_jsonb(deck), 'skill', 35 + 9 * p_seat, 'edge', (array[3, 6, 6, 11, 11, 12, 12])[p_seat], 'cost', cap - room);
end $$;
revoke all on function public.cup_bot(date, int) from public, anon, authenticated;

-- Bonus für den ersten Turniersieg (genau einmal pro Konto). Der Aufrufer hält die Sperre auf der Geldbörse.
create or replace function public.cup_first_win(u uuid, p_day date, p_pcup uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.duel_cup_first (user_id, cup_day, pcup) values (u, p_day, p_pcup) on conflict do nothing;
  if not found then return; end if;
  perform public.fd_money(u, 10000);
  insert into public.owned_items (user_id, item_id) values (u, 'title-cup-champion') on conflict do nothing;
  update public.duel_cup_first set cards = public.duel_gift_pack(u, 'sammler') where user_id = u;
end $$;
revoke all on function public.cup_first_win(uuid, date, uuid) from public, anon, authenticated;

create or replace function public.cup_first_view(u uuid, p_day date, p_pcup uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('credits', 10000, 'pack', 'sammler', 'cards', to_jsonb(f.cards), 'title', 'title-cup-champion')
  from public.duel_cup_first f where f.user_id = u and (f.cup_day = p_day or f.pcup = p_pcup)
$$;
revoke all on function public.cup_first_view(uuid, date, uuid) from public, anon, authenticated;

-- wie 046, neu first und entry.first_win
create or replace function public.cup_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); today date := public.card_day(); c public.duel_cups; pw int; cmp int; q int[]; s0 int; s1 int; f int;
  res jsonb := '[]'; br jsonb := '[]'; i int; bot jsonb; head jsonb;
begin
  if u is null then raise exception 'login'; end if;
  head := jsonb_build_object('day', today, 'fee', 1000, 'prizes', jsonb_build_object('win', 5000, 'final', 2000, 'semi', 1000),
    'first', jsonb_build_object('credits', 10000, 'pack', 'sammler', 'title', 'title-cup-champion',
      'got', exists (select 1 from public.duel_cup_first x where x.user_id = u)));
  select * into c from public.duel_cups x where x.user_id = u and x.day = today;
  if not found then return head || jsonb_build_object('entry', null); end if;
  -- pw = vom Spieler gewonnene Runden, cmp = abgeschlossene Runden (nach dem Ausscheiden steht das ganze Bracket)
  pw := case when c.status = 'won' then 3 else c.round - 1 end;
  cmp := case when c.status = 'playing' then c.round - 1 else 3 end;
  q := array[case when pw >= 1 then 0 else 1 end, public.cup_sim(today, 1, 2, 3), public.cup_sim(today, 1, 4, 5), public.cup_sim(today, 1, 6, 7)];
  s0 := case when pw >= 2 then 0 when pw = 1 then q[2] else public.cup_sim(today, 2, q[1], q[2]) end;
  s1 := public.cup_sim(today, 2, q[3], q[4]);
  f := case when pw >= 3 then 0 when pw = 2 then s1 else public.cup_sim(today, 3, s0, s1) end;
  if cmp >= 1 then res := res || jsonb_build_array(jsonb_build_array(q[1], q[2], q[3], q[4])); end if;
  if cmp >= 2 then res := res || jsonb_build_array(jsonb_build_array(s0, s1)); end if;
  if cmp >= 3 then res := res || jsonb_build_array(jsonb_build_array(f)); end if;
  for i in 0 .. 7 loop
    if i = 0 then
      br := br || jsonb_build_array(jsonb_build_object('name', (select p.name from public.profiles p where p.id = u), 'me', true, 'cost', public.duel_deck_cost(c.deck)));
    else
      bot := public.cup_bot(today, i);
      br := br || jsonb_build_array(jsonb_build_object('name', bot -> 'name', 'me', false, 'cost', (bot ->> 'cost')::int));
    end if;
  end loop;
  return head || jsonb_build_object('entry', jsonb_build_object('slot', c.slot, 'round', c.round, 'status', c.status, 'prize', c.prize, 'bracket', br, 'results', res,
    'first_win', public.cup_first_view(u, today, null)));
end $$;
revoke all on function public.cup_state() from public, anon, authenticated;
grant execute on function public.cup_state() to authenticated;

-- wie 046, neu der Bonus für den ersten Sieg
create or replace function public.cup_finish(u uuid, p_day date, p_won boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.duel_cups; pz int;
begin
  select * into c from public.duel_cups x where x.user_id = u and x.day = p_day for update;
  if not found or c.status <> 'playing' then return; end if;
  if p_won and c.round < 3 then
    update public.duel_cups set round = round + 1 where user_id = u and day = p_day;
    return;
  end if;
  pz := case when p_won then 5000 when c.round = 3 then 2000 when c.round = 2 then 1000 else 0 end;
  update public.duel_cups set status = case when p_won then 'won' else 'out' end, prize = pz where user_id = u and day = p_day;
  perform public.fd_money(u, pz);
  if p_won then perform public.cup_first_win(u, p_day, null); end if;
  if c.slot > 0 then update public.duel_decks set rest_until = now() + interval '15 minutes' where user_id = u and slot = c.slot; end if;
end $$;
revoke all on function public.cup_finish(uuid, date, boolean) from public, anon, authenticated;
