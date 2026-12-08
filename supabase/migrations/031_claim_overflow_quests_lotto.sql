-- Betly 031: (1) Erfolge abholen klappt auch bei vollem Energie-/Tauschmarken-Speicher: der Überschuss gibt Credits,
-- (2) Tagesaufgaben geben zusätzlich Credits, (3) höhere Gewinne im Tageslotto.
-- Im Supabase-Dashboard unter «SQL Editor» einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Sperrreihenfolge wie bisher: achievement_claims bzw. quest_claims, dann dust (card_refill), dann wallets.

-- ================= 1. Erfolg abholen: Überschuss wird zu Credits =================
-- Umrechnung pro überschüssiger Einheit: 2 500 Credits (= Preis eines Basis-Packs, Energie und Marken haben sonst keinen Preis).
create or replace function public.claim_achievement(p_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c_energy constant int := 2500; c_token constant int := 2500;
  u uuid := auth.uid(); a public.achievements; d public.dust; bal numeric; add numeric;
  k text; n int; i int; give int; cr numeric := 0; over_cr numeric := 0; en int; tk int;
begin
  if u is null then raise exception 'login'; end if;
  select * into a from public.achievements x where x.id = p_id;
  if not found then raise exception 'id'; end if;
  if not public.ach_done(a, public.ach_progress(u, a)) then raise exception 'notyet'; end if;
  insert into public.achievement_claims (user_id, id) values (u, a.id) on conflict do nothing;
  if not found then raise exception 'claimed'; end if;
  d := public.card_refill(u);
  en := d.energy; tk := d.tokens;
  for i in 1..2 loop
    k := case when i = 1 then a.reward_kind else a.extra_kind end;
    n := case when i = 1 then a.reward else a.extra end;
    continue when k is null or n <= 0;
    if k = 'credits' then
      cr := cr + n;
    elsif k = 'energy' then
      give := least(n, greatest(0, 3 - en)); en := en + give; over_cr := over_cr + (n - give) * c_energy;
    elsif k = 'tokens' then
      give := least(n, greatest(0, 3 - tk)); tk := tk + give; over_cr := over_cr + (n - give) * c_token;
    else
      insert into public.dust (user_id, amount) values (u, n) on conflict (user_id) do update set amount = public.dust.amount + n;
    end if;
  end loop;
  update public.dust set energy = en, tokens = tk where user_id = u;
  if cr + over_cr > 0 then
    select w.balance into bal from public.wallets w where w.user_id = u for update;
    if not found then raise exception 'login'; end if;
    add := greatest(0, least(cr + over_cr, 100000000 - bal));
    update public.wallets set balance = balance + add where user_id = u;
    if add > 0 then insert into public.ledger (user_id, delta, reason) values (u, add, 'reward'); end if;
  end if;
  if a.card_id is not null then
    insert into public.inventory (user_id, card_id, qty) values (u, a.card_id, 1)
      on conflict (user_id, card_id) do update set qty = public.inventory.qty + 1;
  end if;
  if a.title_id is not null then
    insert into public.owned_items (user_id, item_id) values (u, a.title_id) on conflict do nothing;
  end if;
  return jsonb_build_object('id', a.id, 'kind', a.reward_kind, 'reward', a.reward, 'extra_kind', a.extra_kind, 'extra', a.extra,
    'card', a.card_id, 'title', a.title_id, 'overflow_credits', over_cr,
    'shards', (select x.amount from public.dust x where x.user_id = u), 'balance', (select w.balance from public.wallets w where w.user_id = u),
    'energy', (select x.energy from public.dust x where x.user_id = u), 'tokens', (select x.tokens from public.dust x where x.user_id = u));
end $$;
revoke all on function public.claim_achievement(text) from public, anon, authenticated;
grant execute on function public.claim_achievement(text) to authenticated;

-- ================= 2. Tagesaufgaben: Credits zusätzlich zu Energie/Marke =================
create or replace function public.quest_credits(q text) returns int
language sql immutable security definer set search_path = '' as $$
  select case q when 'pack' then 1000 when 'games3' then 1000 when 'stake5k' then 1500 when 'win2k' then 2000
    when 'bonus3' then 500 when 'run' then 1500 when 'pick' then 500 else 0 end
$$;
revoke all on function public.quest_credits(text) from public, anon, authenticated;

-- neue Spalte credits, darum Rückgabetyp neu
drop function if exists public.my_quests();
create or replace function public.my_quests() returns table (quest text, goal int, progress int, reward text, claimed boolean, credits int)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); today date := public.card_day();
begin
  if u is null then raise exception 'login'; end if;
  return query select f.quest, public.quest_goal(f.quest), public.quest_progress(u, today, f.quest),
      case when f.ord = 3 then 'token' else 'energy' end,
      exists (select 1 from public.quest_claims c where c.user_id = u and c.day = today and c.quest = f.quest),
      public.quest_credits(f.quest)
    from public.quests_for(today) f order by f.ord;
end $$;
revoke all on function public.my_quests() from public, anon, authenticated;
grant execute on function public.my_quests() to authenticated;

create or replace function public.claim_quest(p_quest text) returns table (energy int, tokens int, dust int, pity int, next_refill timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); today date := public.card_day(); o int; d public.dust; bal numeric; add numeric;
begin
  if u is null then raise exception 'login'; end if;
  d := public.card_refill(u);
  select f.ord into o from public.quests_for(today) f where f.quest = p_quest;
  if not found then raise exception 'quest'; end if;
  if exists (select 1 from public.quest_claims c where c.user_id = u and c.day = today and c.quest = p_quest) then raise exception 'claimed'; end if;
  if public.quest_progress(u, today, p_quest) < public.quest_goal(p_quest) then raise exception 'progress'; end if;
  insert into public.quest_claims (user_id, day, quest) values (u, today, p_quest);
  if o = 3 then update public.dust set tokens = least(3, tokens + 1) where user_id = u;
  else update public.dust set energy = least(3, energy + 1) where user_id = u; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if found then
    add := greatest(0, least(public.quest_credits(p_quest), 100000000 - bal));
    update public.wallets set balance = balance + add where user_id = u;
    if add > 0 then insert into public.ledger (user_id, delta, reason) values (u, add, 'reward'); end if;
  end if;
  return query select * from public.my_supplies();
end $$;
revoke all on function public.claim_quest(text) from public, anon, authenticated;
grant execute on function public.claim_quest(text) to authenticated;

-- ================= 3. Tageslotto: höhere Gewinne =================
-- Rang (Treffer, Glückszahl) -> Preis: 6★ 1 000 000 | 6 100 000 | 5★ 50 000 | 5 25 000 | 4★ 10 000 | 4 5 000 | 3★ 2 500 | 3 1 500 | 2★ 1 000
-- Gleiche Werte wie DAILY_PRIZE in src/games/lotto.ts.
create or replace function public.claim_daily_lotto(p_day date) returns numeric
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); w public.wallets; t public.lotto_tickets; d public.lotto_draws; hits int; star boolean; prize numeric;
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
    update public.wallets set balance = balance + prize where user_id = u;
    insert into public.ledger (user_id, delta, reason, game) values (u, prize, 'lotto', 'lotto');
  end if;
  return prize;
end $$;
revoke all on function public.claim_daily_lotto(date) from public, anon, authenticated;
grant execute on function public.claim_daily_lotto(date) to authenticated;
