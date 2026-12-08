-- Betly 035 (v3.35.0): Tagesbonus auf alle Tagesspiele (Arcade, Classic, Slot des Tages, Wortjagd, Snake, Tageslotto).
-- Der feste Deckel von 2 500 fällt weg. Der Satz ist 8 % bis 50 000 Guthaben und sinkt darüber anteilig (100 000 → 4 %).
-- Gerechnet wird mit dem grösseren von Guthaben und Reingewinn, darum bleiben es höchstens 4 000 pro Spiel und Tag.
-- Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.

create or replace function public.daily_games(d int) returns text[]
language sql immutable security definer set search_path = '' as $$
  select array[
    (array['rocket', 'cases', 'mines', 'minesweeper', 'dice', 'hop', 'plinko', 'wheel', 'hilo', 'tower', 'coinflip', 'scratch', 'snake', 'crossy', 'balloon', 'keno', 'cups'])[1 + public.daily_pick(d * 7 + 3, 17)],
    (array['roulette', 'blackjack', 'slots', 'holdem', 'baccarat', 'threecard', 'jass', 'derby', 'durak'])[1 + public.daily_pick(d * 13 + 5, 9)],
    'words', 'snake', 'lotto']
$$;
revoke all on function public.daily_games(int) from public, anon, authenticated;

-- Wie dailySlot() in src/lib/daily.ts. Alle Automaten laufen als 'slots', darum meldet der Client den Automaten mit.
create or replace function public.daily_slot(d int) returns text
language sql immutable security definer set search_path = '' as $$
  select (array['classic', 'gems', 'cosmic', 'clover', 'cards', 'crossy', 'snake', 'arm-field', 'arm-arsenal', 'arm-proto'])[1 + public.daily_pick(d * 17 + 11, 10)]
$$;
revoke all on function public.daily_slot(int) from public, anon, authenticated;

create or replace function public.daily_bonus(net numeric, bal numeric) returns numeric
language sql immutable security definer set search_path = '' as $$
  select greatest(0, floor(net * 0.08 * least(1, 50000 / greatest(bal, net, 1))))
$$;
revoke all on function public.daily_bonus(numeric, numeric) from public, anon, authenticated;

drop function if exists public.pay(text, numeric);
drop function if exists public.pay(text, numeric, text);
create function public.pay(p_game text, p_amt numeric, p_machine text default null) returns table (paid numeric, balance numeric, bonus numeric)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); g public.games; bal numeric; amt numeric; r public.rounds; cap numeric; net numeric;
  today text := public.day_key(); d int; extra numeric := 0; day_net numeric; got_game numeric;
begin
  if u is null then raise exception 'login'; end if;
  select * into g from public.games where id = p_game;
  if not found then raise exception 'game'; end if;
  if p_amt is null or p_amt < 0 then raise exception 'amount'; end if;
  amt := round(p_amt, 2);
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if not found then raise exception 'login'; end if;
  select * into r from public.rounds x where x.user_id = u and x.game = p_game and x.status = 'open' for update;
  if found and r.last_at < now() - g.timeout then
    update public.rounds set status = 'closed' where id = r.id;
    r := null;
  end if;
  if r.id is null then
    if g.free_max <= 0 then raise exception 'round'; end if;
    insert into public.rounds (user_id, game) values (u, p_game) returning * into r;
  end if;
  if r.paid + amt > r.staked * g.max_mult + g.free_max then raise exception 'payout'; end if;
  cap := case g.kind when 'casino' then 10000000 else 6000 end;
  select coalesce(sum(l.delta), 0) into net from public.ledger l
    where l.user_id = u and l.reason in ('stake', 'payout') and l.created_at > now() - interval '60 minutes'
      and l.game in (select k.id from public.games k where k.kind = g.kind);
  amt := round(least(amt, greatest(0, cap - net), 100000000 - bal), 2);
  update public.rounds set paid = rounds.paid + amt, last_at = now() where id = r.id;
  update public.wallets set balance = wallets.balance + amt where user_id = u returning wallets.balance into bal;
  if amt > 0 then insert into public.ledger (user_id, delta, reason, game, ref) values (u, amt, 'payout', p_game, r.id); end if;
  d := replace(today, '-', '')::int;
  if amt > 0 and (p_game = any (public.daily_games(d)) or (p_game = 'slots' and p_machine = public.daily_slot(d))) then
    -- Reingewinn von heute. Läuft eine Runde über Mitternacht, zählen ihre früheren Einsätze mit (sonst wäre die blosse Rückgabe
    -- Gewinn); frühere Gewinne zählen nicht noch einmal.
    with t as (
      select l.ref, l.delta, public.day_key(l.created_at) = today as now_day from public.ledger l
      where l.user_id = u and l.game = p_game and l.reason in ('stake', 'payout') and l.created_at > now() - interval '30 days'
    )
    select coalesce(sum(t.delta) filter (where t.now_day), 0)
         + least(0, coalesce(sum(t.delta) filter (where not t.now_day and t.ref in (select x.ref from t x where x.now_day)), 0))
      into day_net from t;
    select coalesce(sum(l.delta), 0) into got_game from public.ledger l
      where l.user_id = u and l.reason = 'reward' and l.game = p_game
        and l.created_at > now() - interval '30 hours' and public.day_key(l.created_at) = today;
    extra := greatest(0, least(public.daily_bonus(day_net, bal) - got_game, 100000000 - bal));
    if extra > 0 then
      update public.wallets set balance = wallets.balance + extra where user_id = u returning wallets.balance into bal;
      insert into public.ledger (user_id, delta, reason, game, ref) values (u, extra, 'reward', p_game, r.id);
    end if;
  end if;
  paid := amt; balance := bal; bonus := extra;
  return next;
end $$;
revoke all on function public.pay(text, numeric, text) from public, anon, authenticated;
grant execute on function public.pay(text, numeric, text) to authenticated;

-- Tageslotto wie in 031, der Gewinn bekommt denselben Bonus. Zurück kommt, was gutgeschrieben wurde (Preis plus Bonus).
create or replace function public.claim_daily_lotto(p_day date) returns numeric
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); w public.wallets; t public.lotto_tickets; d public.lotto_draws; hits int; star boolean; prize numeric; extra numeric := 0;
begin
  if u is null then raise exception 'login'; end if;
  select * into w from public.wallets x where x.user_id = u for update;
  if not found then raise exception 'login'; end if;
  if exists (select 1 from public.lotto_claims c where c.user_id = u and c.day = p_day) then return 0; end if;
  select * into t from public.lotto_tickets x where x.user_id = u and x.day = p_day order by x.created_at, x.id limit 1;
  if not found then raise exception 'ticket'; end if;
  select * into d from public.lotto_draws x where x.day = p_day;
  if not found then raise exception 'draw'; end if;
  hits := (select count(*) from unnest(t.nums) n where n = any (d.nums));
  star := t.lucky = d.lucky;
  prize := case
    when hits = 6 and star then 1000000 when hits = 6 then 100000
    when hits = 5 and star then 50000 when hits = 5 then 25000
    when hits = 4 and star then 10000 when hits = 4 then 5000
    when hits = 3 and star then 2500 when hits = 3 then 1500
    when hits = 2 and star then 1000 else 0 end;
  prize := least(prize, 100000000 - w.balance);
  insert into public.lotto_claims (user_id, day, prize) values (u, p_day, prize);
  if prize > 0 then
    if 'lotto' = any (public.daily_games(replace(public.day_key(), '-', '')::int)) then
      extra := least(public.daily_bonus(prize, w.balance + prize), 100000000 - w.balance - prize);
    end if;
    update public.wallets set balance = balance + prize + extra where user_id = u;
    insert into public.ledger (user_id, delta, reason, game) values (u, prize, 'lotto', 'lotto');
    if extra > 0 then insert into public.ledger (user_id, delta, reason, game) values (u, extra, 'reward', 'lotto'); end if;
  end if;
  return prize + extra;
end $$;
revoke all on function public.claim_daily_lotto(date) from public, anon, authenticated;
grant execute on function public.claim_daily_lotto(date) to authenticated;
