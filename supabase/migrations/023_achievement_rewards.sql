-- Betly: Erfolge mit verschiedenen Belohnungen, teureres Herstellen (v3.22.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Belohnung: reward_kind (shards, credits, tokens, energy) mit Menge reward; dazu optional eine versteckte Karte (card_id), die erst beim Abholen gezeigt wird.
-- Sperrreihenfolge in claim_achievement: achievement_claims, dann Geldbörse bzw. dust, dann Inventar.

alter table public.ledger drop constraint if exists ledger_reason_check;
alter table public.ledger add constraint ledger_reason_check
  check (reason in ('start', 'import', 'bonus', 'stake', 'payout', 'lotto', 'pack', 'market', 'shop', 'case', 'reward'));

alter table public.achievements add column if not exists reward_kind text not null default 'shards';
alter table public.achievements drop constraint if exists achievements_reward_kind_check;
alter table public.achievements add constraint achievements_reward_kind_check check (reward_kind in ('shards', 'credits', 'tokens', 'energy'));
alter table public.achievements add column if not exists card_id text references public.cards;
-- die versteckte Karte ist nicht öffentlich lesbar
revoke select on public.achievements from anon, authenticated;
grant select (id, game, kind, board, goal, tier, reward, reward_kind, name_de, name_en, sort) on public.achievements to anon, authenticated;

-- ================= Verteilung =================
update public.achievements set reward_kind = 'shards';
update public.achievements set reward_kind = 'credits', reward = 5000 where kind = 'rounds' and tier = 2;
update public.achievements set reward_kind = 'credits', reward = 25000 where kind = 'rounds' and tier = 3;
update public.achievements set reward_kind = 'energy', reward = 1 where kind = 'streak' and tier = 2;
update public.achievements set reward_kind = 'tokens', reward = 1 where kind = 'wins' and tier = 1;
update public.achievements set reward_kind = 'credits', reward = 10000 where kind = 'wins' and tier = 2;
update public.achievements set reward_kind = 'credits', reward = 20000 where kind = 'score' and tier = 3;

-- ================= Funktionen =================
drop function if exists public.my_achievements();
create function public.my_achievements()
returns table (id text, game text, kind text, board text, tier smallint, goal int, progress int, done boolean, claimed boolean, reward int, name_de text, name_en text,
  reward_kind text, hidden_card boolean, card_id text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  return query
    select a.id, a.game, a.kind, a.board, a.tier, a.goal, p.n, public.ach_done(a, p.n), c.id is not null, a.reward, a.name_de, a.name_en,
      a.reward_kind, a.card_id is not null, case when c.id is not null then a.card_id end
    from public.achievements a cross join lateral (select public.ach_progress(u, a) as n) p
      left join public.achievement_claims c on c.user_id = u and c.id = a.id
    order by a.game, a.sort, a.id;
end $$;
revoke all on function public.my_achievements() from public, anon, authenticated;
grant execute on function public.my_achievements() to authenticated;

-- Abholen. Fehler: login, id, notyet, claimed, full (Energie bzw. Tauschmarken schon auf 3).
create or replace function public.claim_achievement(p_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); a public.achievements; d public.dust; bal numeric; add numeric; sh int;
begin
  if u is null then raise exception 'login'; end if;
  select * into a from public.achievements x where x.id = p_id;
  if not found then raise exception 'id'; end if;
  if not public.ach_done(a, public.ach_progress(u, a)) then raise exception 'notyet'; end if;
  insert into public.achievement_claims (user_id, id) values (u, a.id) on conflict do nothing;
  if not found then raise exception 'claimed'; end if;
  if a.reward_kind = 'credits' then
    select w.balance into bal from public.wallets w where w.user_id = u for update;
    if not found then raise exception 'login'; end if;
    add := least(a.reward, 100000000 - bal);
    update public.wallets set balance = balance + add where user_id = u returning balance into bal;
    if add > 0 then insert into public.ledger (user_id, delta, reason) values (u, add, 'reward'); end if;
  elsif a.reward_kind in ('energy', 'tokens') then
    d := public.card_refill(u);
    if (case when a.reward_kind = 'energy' then d.energy else d.tokens end) + a.reward > 3 then raise exception 'full'; end if;
    update public.dust set energy = energy + (case when a.reward_kind = 'energy' then a.reward else 0 end),
      tokens = tokens + (case when a.reward_kind = 'tokens' then a.reward else 0 end) where user_id = u returning * into d;
  else
    insert into public.dust (user_id, amount) values (u, a.reward)
      on conflict (user_id) do update set amount = public.dust.amount + a.reward returning amount into sh;
  end if;
  if a.card_id is not null then
    insert into public.inventory (user_id, card_id, qty) values (u, a.card_id, 1)
      on conflict (user_id, card_id) do update set qty = public.inventory.qty + 1;
  end if;
  return jsonb_build_object('id', a.id, 'kind', a.reward_kind, 'reward', a.reward, 'card', a.card_id,
    'shards', (select x.amount from public.dust x where x.user_id = u), 'balance', (select w.balance from public.wallets w where w.user_id = u),
    'energy', (select x.energy from public.dust x where x.user_id = u), 'tokens', (select x.tokens from public.dust x where x.user_id = u));
end $$;
revoke all on function public.claim_achievement(text) from public, anon, authenticated;
grant execute on function public.claim_achievement(text) to authenticated;

-- ================= Herstellen: Zwanzigfaches vom Zerlege-Wert (vorher achtfach) =================
create or replace function public.craft(p_card text) returns int
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); r smallint; cost int; d public.dust;
begin
  if u is null then raise exception 'login'; end if;
  select c.rarity into r from public.cards c where c.id = p_card;
  if not found then raise exception 'card'; end if;
  cost := public.card_value(r) * 20;
  insert into public.dust (user_id) values (u) on conflict do nothing;
  select * into d from public.dust x where x.user_id = u for update;
  if d.amount < cost then raise exception 'dust'; end if;
  update public.dust set amount = amount - cost where user_id = u returning * into d;
  insert into public.inventory (user_id, card_id, qty) values (u, p_card, 1)
    on conflict (user_id, card_id) do update set qty = public.inventory.qty + 1;
  return d.amount;
end $$;
revoke all on function public.craft(text) from public, anon, authenticated;
grant execute on function public.craft(text) to authenticated;
