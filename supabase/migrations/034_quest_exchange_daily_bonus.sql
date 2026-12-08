-- Betly 034 (v3.34.0): (1) Tagesaufgaben: ist der Energie-/Marken-Speicher voll, wird die Belohnung zu 2 500 Credits (wie bei Erfolgen),
-- (2) Tagesspiele (ein Arcade-, ein Classic-Spiel) geben 8 % auf den Reingewinn des Tages, zusammen höchstens 2 500 Credits pro Tag.
-- Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.

create or replace function public.claim_quest(p_quest text) returns table (energy int, tokens int, dust int, pity int, next_refill timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); today date := public.card_day(); o int; d public.dust; bal numeric; add numeric; cr numeric;
begin
  if u is null then raise exception 'login'; end if;
  d := public.card_refill(u);
  select f.ord into o from public.quests_for(today) f where f.quest = p_quest;
  if not found then raise exception 'quest'; end if;
  if exists (select 1 from public.quest_claims c where c.user_id = u and c.day = today and c.quest = p_quest) then raise exception 'claimed'; end if;
  if public.quest_progress(u, today, p_quest) < public.quest_goal(p_quest) then raise exception 'progress'; end if;
  insert into public.quest_claims (user_id, day, quest) values (u, today, p_quest);
  cr := public.quest_credits(p_quest);
  if (case when o = 3 then d.tokens else d.energy end) >= 3 then cr := cr + 2500;
  elsif o = 3 then update public.dust set tokens = tokens + 1 where user_id = u;
  else update public.dust set energy = energy + 1 where user_id = u; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if found then
    add := greatest(0, least(cr, 100000000 - bal));
    update public.wallets set balance = balance + add where user_id = u;
    if add > 0 then insert into public.ledger (user_id, delta, reason) values (u, add, 'reward'); end if;
  end if;
  return query select * from public.my_supplies();
end $$;
revoke all on function public.claim_quest(text) from public, anon, authenticated;
grant execute on function public.claim_quest(text) to authenticated;

-- Dieselbe Wahl wie rng()/dailyGame()/dailyClassic() in src/lib/daily.ts (erste Zahl von mulberry32), Tag nach Zürcher Zeit.
create or replace function public.daily_pick(seed bigint, n int) returns int
language plpgsql immutable security definer set search_path = '' as $$
declare m constant bigint := 4294967296; a bigint; t bigint;
begin
  a := (seed + 1831565813) % m;
  t := mod((a # (a >> 15))::numeric * (a | 1), m)::bigint;
  t := t # ((t + mod((t # (t >> 7))::numeric * (t | 61), m)::bigint) % m);
  return floor((t # (t >> 14))::numeric * n / m)::int;
end $$;
revoke all on function public.daily_pick(bigint, int) from public, anon, authenticated;

create or replace function public.daily_games(d int) returns text[]
language sql immutable security definer set search_path = '' as $$
  select array[
    (array['rocket', 'cases', 'mines', 'minesweeper', 'dice', 'hop', 'plinko', 'wheel', 'hilo', 'tower', 'coinflip', 'scratch', 'snake', 'crossy', 'balloon', 'keno', 'cups'])[1 + public.daily_pick(d * 7 + 3, 17)],
    (array['roulette', 'blackjack', 'slots', 'holdem', 'baccarat', 'threecard', 'jass', 'derby', 'durak'])[1 + public.daily_pick(d * 13 + 5, 9)]]
$$;
revoke all on function public.daily_games(int) from public, anon, authenticated;

-- Auszahlung wie in 007, dazu der Tagesspiel-Bonus. Er rechnet auf dem Reingewinn des Tages in diesem Spiel (nie auf Rückgaben),
-- zahlt nur den Zuwachs und ist gedeckelt, darum lässt er sich nicht durch Hin- und Herspielen vervielfachen.
drop function if exists public.pay(text, numeric);
create function public.pay(p_game text, p_amt numeric) returns table (paid numeric, balance numeric, bonus numeric)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); g public.games; bal numeric; amt numeric; r public.rounds; cap numeric; net numeric;
  today text := public.day_key(); extra numeric := 0; day_net numeric; got numeric; got_game numeric;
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
  if amt > 0 and p_game = any (public.daily_games(replace(today, '-', '')::int)) then
    -- Reingewinn von heute. Läuft eine Runde über Mitternacht, zählen ihre früheren Einsätze mit (sonst wäre die blosse Rückgabe
    -- Gewinn); frühere Gewinne zählen nicht noch einmal.
    with t as (
      select l.ref, l.delta, public.day_key(l.created_at) = today as now_day from public.ledger l
      where l.user_id = u and l.game = p_game and l.reason in ('stake', 'payout') and l.created_at > now() - interval '30 days'
    )
    select coalesce(sum(t.delta) filter (where t.now_day), 0)
         + least(0, coalesce(sum(t.delta) filter (where not t.now_day and t.ref in (select x.ref from t x where x.now_day)), 0))
      into day_net from t;
    select coalesce(sum(l.delta), 0), coalesce(sum(l.delta) filter (where l.game = p_game), 0) into got, got_game
      from public.ledger l where l.user_id = u and l.reason = 'reward' and l.game is not null
        and l.created_at > now() - interval '30 hours' and public.day_key(l.created_at) = today;
    extra := greatest(0, least(floor(day_net * 0.08) - got_game, 2500 - got, 100000000 - bal));
    if extra > 0 then
      update public.wallets set balance = wallets.balance + extra where user_id = u returning wallets.balance into bal;
      insert into public.ledger (user_id, delta, reason, game, ref) values (u, extra, 'reward', p_game, r.id);
    end if;
  end if;
  paid := amt; balance := bal; bonus := extra;
  return next;
end $$;
revoke all on function public.pay(text, numeric) from public, anon, authenticated;
grant execute on function public.pay(text, numeric) to authenticated;
