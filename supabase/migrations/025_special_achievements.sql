-- Betly: Spezial-Erfolge statt 1000 Runden, zweite Belohnung, Dubletten ohne Gold (v3.24.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Neue Art 'multi': beste Runde als Vielfaches des Einsatzes (Auszahlung ÷ Einsatz, abgerundet).
-- Runden-Stufe 3 sinkt von 1000 auf 250. Die exklusiven Karten hängen jetzt an den Spezial-Erfolgen (Stufe 3, Art multi bzw. streak).

alter table public.achievements drop constraint if exists achievements_kind_check;
alter table public.achievements add constraint achievements_kind_check check (kind in ('rounds', 'streak', 'wins', 'score', 'multi'));
alter table public.achievements add column if not exists extra_kind text;
alter table public.achievements drop constraint if exists achievements_extra_kind_check;
alter table public.achievements add constraint achievements_extra_kind_check check (extra_kind is null or extra_kind in ('shards', 'credits', 'tokens', 'energy'));
alter table public.achievements add column if not exists extra int not null default 0;
revoke select on public.achievements from anon, authenticated;
grant select (id, game, kind, board, goal, tier, reward, reward_kind, extra_kind, extra, name_de, name_en, sort) on public.achievements to anon, authenticated;

-- ================= Runden: 250 statt 1000 =================
update public.achievements set goal = 250 where kind = 'rounds' and tier = 3;
update public.achievements set card_id = null where card_id like 'ach-%';

-- ================= Spezial-Erfolge (Stufe 3) =================
-- kind multi: goal = Vielfaches; streak: Siege in Folge; wins: Siege gesamt (Blackjack, da Verdoppeln eine Serie bricht).
insert into public.achievements (id, game, kind, goal, tier, reward, reward_kind, extra, extra_kind, card_id, name_de, name_en, sort)
select t.game || '-' || t.kind || '-' || t.goal, t.game, t.kind, t.goal, 3, 15000, 'credits', t.extra, t.ek, t.card::text, t.de, t.en, 20
from (values
  ('roulette', 'multi', 36, 1, 'energy', 'ach-roulette', 'Volltreffer', 'Bullseye'),
  ('slots', 'multi', 50, 1, 'energy', 'ach-slots', 'Walzenkönig', 'Reel King'),
  ('rocket', 'multi', 100, 1, 'tokens', 'ach-rocket', 'Ins All', 'Into Orbit'),
  ('mines', 'multi', 200, 1, 'tokens', 'ach-mines', 'Minenmeister', 'Mine Master'),
  ('plinko', 'multi', 40, 1, 'energy', 'ach-plinko', 'Randtreffer', 'Edge Hit'),
  ('derby', 'multi', 50, 1, 'tokens', 'ach-derby', 'Aussenseiter', 'Long Shot'),
  ('blackjack', 'wins', 150, 1, 'energy', 'ach-blackjack', 'Kartenzähler', 'Card Counter'),
  ('holdem', 'streak', 6, 1, 'tokens', 'ach-holdem', 'Unschlagbar', 'Unbeatable'),
  ('jass', 'streak', 6, 1, 'tokens', 'ach-jass', 'Tischherr', 'Table Lord'),
  ('durak', 'streak', 6, 1, 'tokens', 'ach-durak', 'Nie der Narr', 'Never the Fool'),
  ('baccarat', 'multi', 12, 1, 'energy', null, 'Paarlauf', 'Pair Up'),
  ('coinflip', 'multi', 100, 1, 'tokens', null, 'Siebenmal richtig', 'Seven Calls'),
  ('cups', 'streak', 6, 1, 'energy', null, 'Adlerauge', 'Eagle Eye'),
  ('dice', 'multi', 300, 1, 'tokens', null, 'Würfelwunder', 'Dice Miracle'),
  ('hilo', 'multi', 100, 1, 'energy', null, 'Hellseher', 'Clairvoyant'),
  ('hop', 'multi', 200, 1, 'tokens', null, 'Froschkönig', 'Frog King'),
  ('keno', 'multi', 80, 1, 'energy', null, 'Zahlenglück', 'Number Luck'),
  ('scratch', 'multi', 100, 1, 'tokens', null, 'Goldlos', 'Golden Ticket'),
  ('threecard', 'multi', 41, 1, 'energy', null, 'Strassenflush', 'Straight Flush'),
  ('tower', 'multi', 200, 1, 'tokens', null, 'Turmspitze', 'Tower Top'),
  ('wheel', 'multi', 29, 1, 'energy', null, 'Ganz oben', 'Top Slice'),
  ('cases', 'multi', 90, 1, 'tokens', null, 'Prototyp-Fund', 'Prototype Find'),
  ('balloon', 'multi', 80, 1, 'energy', null, 'Letzter Atemzug', 'Last Breath')
) t (game, kind, goal, extra, ek, card, de, en)
where exists (select 1 from public.games g where g.id = t.game)
on conflict (id) do update set kind = excluded.kind, goal = excluded.goal, tier = excluded.tier, reward = excluded.reward, reward_kind = excluded.reward_kind,
  extra = excluded.extra, extra_kind = excluded.extra_kind, card_id = excluded.card_id, name_de = excluded.name_de, name_en = excluded.name_en, sort = excluded.sort;

-- Panzer: die Karte liegt auf dem Kampagnen-Meisterziel; schwere Meisterziele geben zusätzlich Energie
update public.achievements set card_id = 'ach-tanks' where id = 'tanks-campaign-score-3';
update public.achievements set extra = 1, extra_kind = 'energy' where kind = 'score' and tier = 3;
update public.achievements set extra = 1, extra_kind = 'tokens' where kind = 'wins' and tier = 2;

-- ================= Fortschritt =================
create or replace function public.ach_progress(u uuid, a public.achievements) returns int
language plpgsql stable security definer set search_path = '' as $$
declare n int; f numeric := case when a.game = 'durak' then 1.01 else 1.5 end;
begin
  if a.kind = 'rounds' then
    select count(*) into n from public.ledger l where l.user_id = u and l.game = a.game and l.reason = 'stake';
  elsif a.kind in ('streak', 'wins', 'multi') then
    -- Runden: jede Einsatzbuchung beginnt eine neue Runde, Auszahlungen gehören zur letzten Runde davor
    with r as (
      select x.g, sum(case when x.reason = 'payout' then x.delta else 0 end) p, sum(case when x.reason = 'stake' then -x.delta else 0 end) s
      from (select l.reason, l.delta, sum((l.reason = 'stake')::int) over (order by l.id) g
            from public.ledger l where l.user_id = u and l.game = a.game and l.reason in ('stake', 'payout')) x
      where x.g > 0 group by x.g
    ), w as (select r.g, r.p, r.s, r.p >= f * r.s as won from r)
    select case when a.kind = 'wins' then (select count(*) from w where w.won)
      when a.kind = 'multi' then (select coalesce(max(floor(w.p / nullif(w.s, 0))), 0) from w)
      else (select coalesce(max(c), 0) from (select count(*) c from (select w.won, w.g - row_number() over (partition by w.won order by w.g) grp from w) q where q.won group by q.grp) z) end
    into n;
  else
    select coalesce(bs.score, 0) into n from public.best_scores bs where bs.board = a.board and bs.period = 'all' and bs.user_id = u;
  end if;
  return coalesce(n, 0);
end $$;
revoke all on function public.ach_progress(uuid, public.achievements) from public, anon, authenticated;

drop function if exists public.my_achievements();
create function public.my_achievements()
returns table (id text, game text, kind text, board text, tier smallint, goal int, progress int, done boolean, claimed boolean, reward int, name_de text, name_en text,
  reward_kind text, hidden_card boolean, card_id text, extra_kind text, extra int)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  return query
    select a.id, a.game, a.kind, a.board, a.tier, a.goal, p.n, public.ach_done(a, p.n), c.id is not null, a.reward, a.name_de, a.name_en,
      a.reward_kind, a.card_id is not null, case when c.id is not null then a.card_id end, a.extra_kind, a.extra
    from public.achievements a cross join lateral (select public.ach_progress(u, a) as n) p
      left join public.achievement_claims c on c.user_id = u and c.id = a.id
    order by a.game, a.sort, a.id;
end $$;
revoke all on function public.my_achievements() from public, anon, authenticated;
grant execute on function public.my_achievements() to authenticated;

-- ================= Abholen: Haupt- und Zusatzbelohnung =================
-- Fehler: login, id, notyet, claimed, full (Energie bzw. Tauschmarken würden über 3 steigen; dann wird nichts gebucht).
create or replace function public.claim_achievement(p_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); a public.achievements; d public.dust; bal numeric; add numeric; k text; n int; i int;
begin
  if u is null then raise exception 'login'; end if;
  select * into a from public.achievements x where x.id = p_id;
  if not found then raise exception 'id'; end if;
  if not public.ach_done(a, public.ach_progress(u, a)) then raise exception 'notyet'; end if;
  insert into public.achievement_claims (user_id, id) values (u, a.id) on conflict do nothing;
  if not found then raise exception 'claimed'; end if;
  -- Energie und Marken zuerst prüfen (beide Belohnungen zusammen), damit nie nur die Hälfte gebucht wird
  d := public.card_refill(u);
  if d.energy + (case when a.reward_kind = 'energy' then a.reward else 0 end) + (case when a.extra_kind = 'energy' then a.extra else 0 end) > 3
    or d.tokens + (case when a.reward_kind = 'tokens' then a.reward else 0 end) + (case when a.extra_kind = 'tokens' then a.extra else 0 end) > 3 then
    raise exception 'full';
  end if;
  for i in 1..2 loop
    k := case when i = 1 then a.reward_kind else a.extra_kind end;
    n := case when i = 1 then a.reward else a.extra end;
    continue when k is null or n <= 0;
    if k = 'credits' then
      select w.balance into bal from public.wallets w where w.user_id = u for update;
      if not found then raise exception 'login'; end if;
      add := greatest(0, least(n, 100000000 - bal));
      update public.wallets set balance = balance + add where user_id = u;
      if add > 0 then insert into public.ledger (user_id, delta, reason) values (u, add, 'reward'); end if;
    elsif k = 'energy' then
      update public.dust set energy = energy + n where user_id = u;
    elsif k = 'tokens' then
      update public.dust set tokens = tokens + n where user_id = u;
    else
      insert into public.dust (user_id, amount) values (u, n) on conflict (user_id) do update set amount = public.dust.amount + n;
    end if;
  end loop;
  if a.card_id is not null then
    insert into public.inventory (user_id, card_id, qty) values (u, a.card_id, 1)
      on conflict (user_id, card_id) do update set qty = public.inventory.qty + 1;
  end if;
  return jsonb_build_object('id', a.id, 'kind', a.reward_kind, 'reward', a.reward, 'extra_kind', a.extra_kind, 'extra', a.extra, 'card', a.card_id,
    'shards', (select x.amount from public.dust x where x.user_id = u), 'balance', (select w.balance from public.wallets w where w.user_id = u),
    'energy', (select x.energy from public.dust x where x.user_id = u), 'tokens', (select x.tokens from public.dust x where x.user_id = u));
end $$;
revoke all on function public.claim_achievement(text) from public, anon, authenticated;
grant execute on function public.claim_achievement(text) to authenticated;

-- ================= Dubletten zerlegen: Gold/Secret und Exklusive nur auf ausdrücklichen Wunsch =================
drop function if exists public.disenchant_dupes(int);
create or replace function public.disenchant_dupes(p_keep int, p_rare boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); inv record; n int; add int := 0; total int;
begin
  if u is null then raise exception 'login'; end if;
  if p_keep is null or p_keep not in (1, 2) then raise exception 'keep'; end if;
  insert into public.dust (user_id) values (u) on conflict do nothing;
  perform 1 from public.dust x where x.user_id = u for update;
  for inv in select v.card_id, v.qty, v.locked, c.rarity from public.inventory v join public.cards c on c.id = v.card_id
             where v.user_id = u and (coalesce(p_rare, false) or (c.rarity < 4 and c.series = 1)) order by v.card_id for update of v loop
    n := greatest(0, inv.qty - inv.locked - p_keep);
    if n > 0 then
      update public.inventory set qty = qty - n where user_id = u and card_id = inv.card_id;
      add := add + n * public.card_value(inv.rarity);
    end if;
  end loop;
  update public.dust set amount = amount + add where user_id = u returning amount into total;
  return total;
end $$;
revoke all on function public.disenchant_dupes(int, boolean) from public, anon, authenticated;
grant execute on function public.disenchant_dupes(int, boolean) to authenticated;
