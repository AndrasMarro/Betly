-- Betly: Spezial-Erfolge, freischaltbare Nametags (Titel), Profilbilder in Handel/Rangliste, Tausch-Verlauf (v3.30.0).
-- Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.

-- ================= 1. Profile & Handel: Avatare und Tausch-Verlauf =================
create index if not exists ledger_user_game_reason on public.ledger (user_id, game, reason, id);

drop function if exists public.my_profile();
create function public.my_profile() returns table (avatar text, upload text, title text, frame text, show_cards text[], show_weapons text[], invisible boolean)
language sql stable security definer set search_path = '' as $$
  select p.avatar, p.upload, p.title, p.frame, p.show_cards, p.show_weapons, p.invisible from public.profiles p where p.id = auth.uid()
$$;
revoke all on function public.my_profile() from public, anon, authenticated;
grant execute on function public.my_profile() to authenticated;

drop function if exists public.top_scores(text, text, int, text);
create function public.top_scores(p_board text, p_period text, p_limit int default 10, p_scope text default 'all')
returns table (rank int, uid uuid, name text, guest boolean, title text, frame text, avatar text, photo text, upload text, score int, me boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_scope not in ('all', 'friends') then raise exception 'scope'; end if;
  return query
    select x.rank, x.user_id, x.name, x.guest, x.title, x.frame, x.avatar, x.photo, x.upload, x.score, coalesce(x.user_id = auth.uid(), false) from (
      select s.user_id, p.name, p.guest, p.title, p.frame, p.avatar,
        case when auth.uid() is not null and (s.user_id = auth.uid() or exists (
          select 1 from public.friends f where f.accepted and ((f.from_id = auth.uid() and f.to_id = s.user_id) or (f.to_id = auth.uid() and f.from_id = s.user_id))))
          then p.photo end as photo,
        case when auth.uid() is not null and (s.user_id = auth.uid() or exists (
          select 1 from public.friends f where f.accepted and ((f.from_id = auth.uid() and f.to_id = s.user_id) or (f.to_id = auth.uid() and f.from_id = s.user_id))))
          then p.upload end as upload,
        s.score,
        (rank() over (order by case when b.sort = 'desc' then -s.score::bigint else s.score::bigint end, s.achieved_at))::int as rank
      from public.best_scores s
      join public.boards b on b.id = s.board
      join public.profiles p on p.id = s.user_id
      where s.board = p_board and s.period = p_period and not p.banned
        and (p_scope = 'all' or (auth.uid() is not null and (s.user_id = auth.uid() or exists (
          select 1 from public.friends f where f.accepted
            and ((f.from_id = auth.uid() and f.to_id = s.user_id) or (f.to_id = auth.uid() and f.from_id = s.user_id))))))
    ) x where x.rank <= least(greatest(p_limit, 1), 100) order by x.rank, x.name, x.user_id;
end $$;
revoke all on function public.top_scores(text, text, int, text) from public, anon, authenticated;
grant execute on function public.top_scores(text, text, int, text) to anon, authenticated;

-- Ablehnen/Zurückziehen setzt done_at, damit alte erledigte Trades automatisch verschwinden
create or replace function public.decline_trade(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); t public.trades;
begin
  if u is null then raise exception 'login'; end if;
  select * into t from public.trades x where x.id = p_id for update;
  if not found or t.to_user <> u then raise exception 'trade'; end if;
  if t.status <> 'open' then raise exception 'state'; end if;
  perform public.trade_release(t);
  update public.trades set status = 'declined', done_at = now() where id = t.id;
end $$;
revoke all on function public.decline_trade(uuid) from public, anon, authenticated;
grant execute on function public.decline_trade(uuid) to authenticated;

create or replace function public.cancel_trade(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); t public.trades;
begin
  if u is null then raise exception 'login'; end if;
  select * into t from public.trades x where x.id = p_id for update;
  if not found or t.from_user <> u then raise exception 'trade'; end if;
  if t.status <> 'open' then raise exception 'state'; end if;
  perform public.trade_release(t);
  update public.trades set status = 'cancelled', done_at = now() where id = t.id;
end $$;
revoke all on function public.cancel_trade(uuid) from public, anon, authenticated;
grant execute on function public.cancel_trade(uuid) to authenticated;

drop function if exists public.my_trades();
create function public.my_trades()
returns table (id uuid, dir text, other uuid, other_name text, other_code text, other_title text, other_frame text, other_avatar text, other_photo text, other_upload text,
  give jsonb, take jsonb, status text, created_at timestamptz, expires_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  return query
    select t.id, case when t.from_user = u then 'out' else 'in' end, p.id, p.name, p.friend_code,
      p.title, p.frame, p.avatar,
      case when exists (select 1 from public.friends f where f.accepted and ((f.from_id = u and f.to_id = p.id) or (f.from_id = p.id and f.to_id = u))) then p.photo end,
      case when exists (select 1 from public.friends f where f.accepted and ((f.from_id = u and f.to_id = p.id) or (f.from_id = p.id and f.to_id = u))) then p.upload end,
      t.give, t.take,
      case when t.status = 'open' and t.expires_at <= now() then 'expired' else t.status end, t.created_at, t.expires_at
    from public.trades t
    join public.profiles p on p.id = case when t.from_user = u then t.to_user else t.from_user end
    where u in (t.from_user, t.to_user)
      and (
        (t.status = 'open' and t.expires_at > now() - interval '3 days')
        or (t.status = 'done' and t.created_at > now() - interval '14 days')
        or (t.status in ('declined', 'cancelled', 'expired') and coalesce(t.done_at, t.expires_at, t.created_at) > now() - interval '3 days')
      )
    order by t.created_at desc, t.id;
end $$;
revoke all on function public.my_trades() from public, anon, authenticated;
grant execute on function public.my_trades() to authenticated;

-- ================= 2. Freischaltbare Nametags (nicht käuflich) =================
alter table public.shop_items add column if not exists unlock_only boolean not null default false;

insert into public.shop_items (id, kind, price, sort, active, unlock_only) values
  ('title-eagle-eye', 'title', 1, 100, false, true),
  ('title-master-sketcher', 'title', 1, 101, false, true),
  ('title-bullseye', 'title', 1, 102, false, true),
  ('title-card-counter', 'title', 1, 103, false, true),
  ('title-21-ace', 'title', 1, 104, false, true),
  ('title-reel-king', 'title', 1, 105, false, true),
  ('title-unbeatable', 'title', 1, 106, false, true),
  ('title-poker-shark', 'title', 1, 107, false, true),
  ('title-punto-banco', 'title', 1, 108, false, true),
  ('title-straight-flush', 'title', 1, 109, false, true),
  ('title-table-lord', 'title', 1, 110, false, true),
  ('title-match-maker', 'title', 1, 111, false, true),
  ('title-long-shot', 'title', 1, 112, false, true),
  ('title-never-fool', 'title', 1, 113, false, true),
  ('title-lotto-king', 'title', 1, 114, false, true),
  ('title-orbit', 'title', 1, 115, false, true),
  ('title-prototype', 'title', 1, 116, false, true),
  ('title-mine-master', 'title', 1, 117, false, true),
  ('title-dice-miracle', 'title', 1, 118, false, true),
  ('title-frog-king', 'title', 1, 119, false, true),
  ('title-edge-hit', 'title', 1, 120, false, true),
  ('title-plinko-legend', 'title', 1, 121, false, true),
  ('title-top-slice', 'title', 1, 122, false, true),
  ('title-clairvoyant', 'title', 1, 123, false, true),
  ('title-number-whisperer', 'title', 1, 124, false, true),
  ('title-tower-top', 'title', 1, 125, false, true),
  ('title-coin-prophet', 'title', 1, 126, false, true),
  ('title-last-breath', 'title', 1, 127, false, true),
  ('title-golden-ticket', 'title', 1, 128, false, true),
  ('title-crown-chicken', 'title', 1, 129, false, true),
  ('title-serpent', 'title', 1, 130, false, true),
  ('title-sweeper', 'title', 1, 131, false, true),
  ('title-bomb-squad', 'title', 1, 132, false, true),
  ('title-2048', 'title', 1, 133, false, true),
  ('title-wordsmith', 'title', 1, 134, false, true),
  ('title-oracle', 'title', 1, 135, false, true),
  ('title-eidetic', 'title', 1, 136, false, true),
  ('title-fleet-admiral', 'title', 1, 137, false, true),
  ('title-lexicon', 'title', 1, 138, false, true),
  ('title-tank-ace', 'title', 1, 139, false, true),
  ('title-architect', 'title', 1, 140, false, true)
on conflict (id) do update set kind = excluded.kind, sort = excluded.sort, active = false, unlock_only = true;

-- Kauf auf aktive, nicht-unlock_only Artikel beschränken
create or replace function public.buy_item(p_item text, p_req uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); it public.shop_items; bal numeric; prev text;
begin
  if u is null then raise exception 'login'; end if;
  if coalesce((select p.guest from public.profiles p where p.id = u), true) then raise exception 'guest'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if not found then raise exception 'login'; end if;
  if p_req is not null then
    select o.item_id into prev from public.owned_items o where o.request_id = p_req and o.user_id = u;
    if found then return jsonb_build_object('item', prev, 'balance', bal); end if;
  end if;
  select * into it from public.shop_items s where s.id = p_item and s.active and not s.unlock_only;
  if not found then raise exception 'item'; end if;
  if exists (select 1 from public.owned_items o where o.user_id = u and o.item_id = it.id) then raise exception 'owned'; end if;
  if bal < it.price then raise exception 'funds'; end if;
  update public.wallets set balance = wallets.balance - it.price where user_id = u returning wallets.balance into bal;
  insert into public.owned_items (user_id, item_id, request_id) values (u, it.id, p_req);
  insert into public.ledger (user_id, delta, reason) values (u, -it.price, 'shop');
  return jsonb_build_object('item', it.id, 'balance', bal);
end $$;
revoke all on function public.buy_item(text, uuid) from public, anon, authenticated;
grant execute on function public.buy_item(text, uuid) to authenticated;

-- ================= 3. Spezial-Erfolge, Spiel-Feats & Titel-Belohnungen =================
alter table public.achievements drop constraint if exists achievements_kind_check;
alter table public.achievements add constraint achievements_kind_check
  check (kind in ('rounds', 'streak', 'wins', 'score', 'multi', 'highwin', 'highstake', 'feat'));
alter table public.achievements add column if not exists title_id text references public.shop_items;

revoke select on public.achievements from anon, authenticated;
grant select (id, game, kind, board, goal, tier, reward, reward_kind, extra_kind, extra, title_id, name_de, name_en, sort) on public.achievements to anon, authenticated;

create table if not exists public.achievement_feats (
  user_id uuid not null references auth.users on delete cascade,
  id text not null references public.achievements on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.achievement_feats enable row level security;
revoke all on public.achievement_feats from anon, authenticated;

-- Feat melden (nur für Erfolge der Art 'feat'). Idempotent.
create or replace function public.record_feat(p_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  if not exists (select 1 from public.achievements a where a.id = p_id and a.kind = 'feat') then raise exception 'id'; end if;
  insert into public.achievement_feats (user_id, id) values (u, p_id) on conflict do nothing;
  return found;
end $$;
revoke all on function public.record_feat(text) from public, anon, authenticated;
-- Kein grant an authenticated: Feats dürfen nicht vom Client kommen (sonst holt sich jeder Belohnungen ab). Siehe 030.

-- Titel an bestehende Spezial-Erfolge hängen
update public.achievements a set title_id = m.title from (values
  ('cups-streak-6', 'title-eagle-eye'),
  ('doodle-streak-6', 'title-master-sketcher'),
  ('roulette-multi-36', 'title-bullseye'),
  ('blackjack-wins-150', 'title-card-counter'),
  ('slots-multi-50', 'title-reel-king'),
  ('holdem-streak-6', 'title-unbeatable'),
  ('baccarat-multi-12', 'title-punto-banco'),
  ('threecard-multi-41', 'title-straight-flush'),
  ('jass-streak-6', 'title-table-lord'),
  ('derby-multi-50', 'title-long-shot'),
  ('durak-streak-6', 'title-never-fool'),
  ('lotto-multi-80', 'title-lotto-king'),
  ('rocket-multi-100', 'title-orbit'),
  ('cases-multi-90', 'title-prototype'),
  ('mines-multi-200', 'title-mine-master'),
  ('dice-multi-300', 'title-dice-miracle'),
  ('hop-multi-200', 'title-frog-king'),
  ('plinko-multi-40', 'title-edge-hit'),
  ('wheel-multi-29', 'title-top-slice'),
  ('hilo-multi-100', 'title-clairvoyant'),
  ('keno-multi-80', 'title-number-whisperer'),
  ('tower-multi-200', 'title-tower-top'),
  ('coinflip-multi-100', 'title-coin-prophet'),
  ('balloon-multi-80', 'title-last-breath'),
  ('scratch-multi-100', 'title-golden-ticket'),
  ('crossy-score-3', 'title-crown-chicken'),
  ('snake-score-3', 'title-serpent'),
  ('ms-medium-score-3', 'title-sweeper'),
  ('g2048-score-3', 'title-2048'),
  ('words-daily-score-3', 'title-wordsmith'),
  ('memory-16-normal-score-3', 'title-eidetic'),
  ('ships-streak-6', 'title-fleet-admiral'),
  ('slf-streak-6', 'title-lexicon'),
  ('tanks-campaign-score-3', 'title-tank-ace'),
  ('tetris-score-3', 'title-architect')
) m (id, title) where a.id = m.id;

-- Neue Spezial-Erfolge pro Spiel (multi, highwin, highstake, score auf weiteren Brettern, feat)
insert into public.achievements (id, game, kind, board, goal, tier, reward, reward_kind, extra, extra_kind, title_id, name_de, name_en, sort)
select t.id, t.game, t.kind, t.board, t.goal, t.tier, t.reward, t.rk, t.extra, t.ek, t.title_id, t.de, t.en, t.sort
from (values
  -- Roulette
  ('roulette-multi-9', 'roulette', 'multi', null, 9, 2, 3000, 'credits', 0, null, null, 'Eckentreffer', 'Corner Hit', 18),
  ('roulette-multi-18', 'roulette', 'multi', null, 18, 2, 6000, 'credits', 1, 'energy', null, 'Split-Treffer', 'Split Hit', 19),
  ('roulette-feat-zero', 'roulette', 'feat', null, 1, 2, 150, 'shards', 1, 'tokens', null, 'Grüne Null', 'Green Zero', 21),
  -- Blackjack
  ('blackjack-feat-natural', 'blackjack', 'feat', null, 1, 2, 100, 'shards', 1, 'energy', null, 'Natürlicher Blackjack', 'Natural 21', 18),
  ('blackjack-feat-double', 'blackjack', 'feat', null, 1, 2, 120, 'shards', 1, 'tokens', null, 'Doppelt oder nichts', 'Double Down Win', 19),
  ('blackjack-feat-charlie', 'blackjack', 'feat', null, 1, 3, 5000, 'credits', 1, 'energy', 'title-21-ace', 'Fünf-Karten-21', 'Five-Card 21', 21),
  -- Slots
  ('slots-multi-15', 'slots', 'multi', null, 15, 2, 3000, 'credits', 0, null, null, 'Dreier-Treffer', 'Triple Line', 18),
  ('slots-multi-200', 'slots', 'multi', null, 200, 3, 25000, 'credits', 1, 'energy', null, 'Jackpot-Maschine', 'Jackpot Machine', 21),
  -- Hold'em
  ('holdem-highstake-1000', 'holdem', 'highstake', null, 1000, 2, 4000, 'credits', 1, 'tokens', null, 'Mutiger Einsatz', 'High Stakes', 18),
  ('holdem-feat-monster', 'holdem', 'feat', null, 1, 3, 10000, 'credits', 1, 'energy', 'title-poker-shark', 'Monsterblatt', 'Monster Hand', 21),
  -- Baccarat
  ('baccarat-multi-9', 'baccarat', 'multi', null, 9, 2, 150, 'shards', 1, 'energy', null, 'Unentschieden-Treffer', 'Tie Call', 18),
  -- Three Card Poker
  ('threecard-multi-7', 'threecard', 'multi', null, 7, 2, 150, 'shards', 1, 'tokens', null, 'Drilling', 'Three of a Kind', 18),
  -- Jass
  ('jass-feat-stoeck', 'jass', 'feat', null, 1, 2, 120, 'shards', 0, null, null, 'Stöck', 'Royal Marriage', 18),
  ('jass-feat-match', 'jass', 'feat', null, 1, 3, 8000, 'credits', 1, 'tokens', 'title-match-maker', 'Durchmarsch', 'Clean Sweep', 21),
  -- Derby
  ('derby-multi-10', 'derby', 'multi', null, 10, 2, 4000, 'credits', 0, null, null, 'Quotenjäger', 'Odds Hunter', 18),
  ('derby-highwin-10000', 'derby', 'highwin', null, 10000, 3, 150, 'shards', 1, 'energy', null, 'Turf-Auszahlung', 'Turf Payout', 21),
  -- Durak
  ('durak-feat-clean', 'durak', 'feat', null, 1, 2, 150, 'shards', 1, 'tokens', null, 'Ohne Aufnehmen', 'Clean Defense', 18),
  ('durak-feat-dump', 'durak', 'feat', null, 1, 3, 5000, 'credits', 0, null, null, 'Kartenlawine', 'Card Avalanche', 21),
  -- Lotto
  ('lotto-multi-30', 'lotto', 'multi', null, 30, 2, 150, 'shards', 1, 'energy', null, 'Dreier mit Zusatzzahl', 'Three Plus Bonus', 18),
  -- Rocket
  ('rocket-multi-10', 'rocket', 'multi', null, 10, 2, 3000, 'credits', 0, null, null, 'Schallmauer', 'Sound Barrier', 18),
  ('rocket-multi-50', 'rocket', 'multi', null, 50, 3, 8000, 'credits', 1, 'energy', null, 'Stratosphäre', 'Stratosphere', 19),
  -- Cases
  ('cases-multi-10', 'cases', 'multi', null, 10, 2, 3000, 'credits', 0, null, null, 'Roter Fund', 'Covert Drop', 18),
  ('cases-multi-45', 'cases', 'multi', null, 45, 3, 10000, 'credits', 1, 'energy', null, 'Goldener Schnitt', 'Gold Pull', 19),
  -- Mines
  ('mines-multi-15', 'mines', 'multi', null, 15, 2, 3000, 'credits', 0, null, null, 'Minenfeld-Läufer', 'Field Runner', 18),
  ('mines-multi-50', 'mines', 'multi', null, 50, 3, 8000, 'credits', 1, 'energy', null, 'Nerven aus Stahl', 'Nerves of Steel', 19),
  -- Dice
  ('dice-multi-20', 'dice', 'multi', null, 20, 2, 3000, 'credits', 0, null, null, 'Präzisionswurf', 'Precision Roll', 18),
  ('dice-multi-100', 'dice', 'multi', null, 100, 3, 8000, 'credits', 1, 'tokens', null, 'Schmaler Grat', 'Razor Edge', 19),
  -- Hop
  ('hop-multi-15', 'hop', 'multi', null, 15, 2, 3000, 'credits', 0, null, null, 'Gegenverkehr', 'Oncoming Traffic', 18),
  -- Plinko
  ('plinko-multi-130', 'plinko', 'multi', null, 130, 3, 10000, 'credits', 1, 'energy', null, 'Aussenbahn', 'Outer Rim', 21),
  ('plinko-multi-1000', 'plinko', 'multi', null, 1000, 3, 25000, 'credits', 1, 'tokens', 'title-plinko-legend', 'Ecke des Bretts', 'Corner Pocket', 22),
  -- Wheel
  ('wheel-multi-10', 'wheel', 'multi', null, 10, 2, 3000, 'credits', 0, null, null, 'Goldenes Segment', 'Golden Slice', 18),
  -- Hi-Lo
  ('hilo-multi-15', 'hilo', 'multi', null, 15, 2, 3000, 'credits', 0, null, null, 'Kartenleser', 'Card Reader', 18),
  -- Keno
  ('keno-multi-15', 'keno', 'multi', null, 15, 2, 3000, 'credits', 0, null, null, 'Treffer-Serie', 'Number Cluster', 18),
  ('keno-multi-320', 'keno', 'multi', null, 320, 3, 20000, 'credits', 1, 'tokens', null, 'Volles Raster', 'Full Grid', 21),
  -- Tower
  ('tower-multi-15', 'tower', 'multi', null, 15, 2, 3000, 'credits', 0, null, null, 'Halbzeit', 'Halfway Up', 18),
  -- Coinflip
  ('coinflip-multi-15', 'coinflip', 'multi', null, 15, 2, 3000, 'credits', 0, null, null, 'Vierer-Serie', 'Four Calls', 18),
  -- Balloon
  ('balloon-multi-10', 'balloon', 'multi', null, 10, 2, 3000, 'credits', 0, null, null, 'Prall gefüllt', 'Stretched Thin', 18),
  -- Scratch
  ('scratch-multi-20', 'scratch', 'multi', null, 20, 2, 3000, 'credits', 0, null, null, 'Silberlos', 'Silver Ticket', 18),
  -- Cups
  ('cups-multi-4', 'cups', 'multi', null, 4, 2, 3000, 'credits', 1, 'energy', null, 'Fünf Becher', 'Five Cups', 18),
  -- Crossy
  ('crossy-feat-highway', 'crossy', 'feat', null, 1, 2, 120, 'shards', 0, null, null, 'Stossverkehr', 'Rush Hour', 29),
  ('crossy-score-4', 'crossy', 'score', 'crossy', 200, 3, 15000, 'credits', 1, 'tokens', null, 'Unaufhaltbar', 'Road Legend', 33),
  -- Snake
  ('snake-daily-score-1', 'snake', 'score', 'snake-daily', 150, 2, 120, 'shards', 1, 'energy', null, 'Tages-Schlange', 'Daily Serpent', 30),
  ('snake-daily-score-2', 'snake', 'score', 'snake-daily', 450, 3, 8000, 'credits', 1, 'tokens', null, 'Tages-Viper', 'Daily Viper', 31),
  -- Minesweeper
  ('ms-easy-score-1', 'minesweeper', 'score', 'ms-easy', 30, 1, 80, 'shards', 0, null, null, 'Blitzräumer', 'Quick Sweep', 28),
  ('ms-hard-score-1', 'minesweeper', 'score', 'ms-hard', 240, 3, 10000, 'credits', 1, 'energy', 'title-bomb-squad', 'Grossfeld-Profi', 'Hard Sweep', 36),
  -- 2048
  ('g2048-feat-1024', 'g2048', 'feat', null, 1, 2, 120, 'shards', 0, null, null, 'Tausender-Kachel', '1024 Tile', 28),
  ('g2048-feat-2048', 'g2048', 'feat', null, 1, 3, 5000, 'credits', 1, 'energy', null, 'Die 2048', 'The 2048 Tile', 29),
  -- Words
  ('words-daily-score-4', 'words', 'score', 'words-daily', 2, 3, 10000, 'credits', 1, 'energy', null, 'Gedankenleser', 'Mind Reader', 42),
  ('words-daily-score-5', 'words', 'score', 'words-daily', 1, 3, 25000, 'credits', 1, 'tokens', 'title-oracle', 'Scharfschütze', 'First Guess', 43),
  ('words-feat-octo', 'words', 'feat', null, 1, 3, 150, 'shards', 1, 'energy', null, 'Achtfach-Hirn', 'Octo-Word', 44),
  -- Memory
  ('memory-24-normal-score-1', 'memory', 'score', 'memory-24-normal', 26, 2, 150, 'shards', 1, 'tokens', null, 'Grosses Gedächtnis', '24-Card Master', 39),
  ('memory-36-normal-score-1', 'memory', 'score', 'memory-36-normal', 44, 3, 10000, 'credits', 1, 'energy', null, 'Meistergedächtnis', '36-Card Legend', 40),
  -- Ships
  ('ships-feat-flawless', 'ships', 'feat', null, 1, 3, 5000, 'credits', 1, 'tokens', null, 'Unversenkt', 'Unsinkable', 21),
  -- Stadt-Land-Fluss
  ('slf-feat-perfect', 'slf', 'feat', null, 1, 2, 150, 'shards', 1, 'energy', null, 'Schnellschreiber', 'Speed Writer', 21),
  -- Kritzelpost
  ('doodle-feat-artist', 'doodle', 'feat', null, 1, 2, 150, 'shards', 1, 'energy', null, 'Kunstwerk', 'Quick Brush', 21),
  -- Tanks
  ('tanks-feat-boss', 'tanks', 'feat', null, 1, 2, 150, 'shards', 1, 'energy', null, 'Boss-Jäger', 'Boss Hunter', 48),
  ('tanks-feat-kills', 'tanks', 'feat', null, 1, 3, 5000, 'credits', 1, 'tokens', null, 'Schrottsammler', 'Tank Buster', 49),
  -- Tetris
  ('tetris-feat-quad', 'tetris', 'feat', null, 1, 2, 120, 'shards', 0, null, null, 'Vierer-Reihe', 'Quad Clear', 28),
  ('tetris-feat-versus', 'tetris', 'feat', null, 1, 2, 150, 'shards', 1, 'tokens', null, 'Duell-Stapler', 'Versus Stacker', 29)
) t (id, game, kind, board, goal, tier, reward, rk, extra, ek, title_id, de, en, sort)
where exists (select 1 from public.games g where g.id = t.game)
on conflict (id) do update set game = excluded.game, kind = excluded.kind, board = excluded.board, goal = excluded.goal, tier = excluded.tier,
  reward = excluded.reward, reward_kind = excluded.reward_kind, extra = excluded.extra, extra_kind = excluded.extra_kind,
  title_id = excluded.title_id, name_de = excluded.name_de, name_en = excluded.name_en, sort = excluded.sort;

-- Bestehende Ansprüche nachträglich mit neuem Titel versorgen
insert into public.owned_items (user_id, item_id)
select c.user_id, a.title_id
from public.achievement_claims c
join public.achievements a on a.id = c.id
where a.title_id is not null
on conflict do nothing;

-- ================= 4. Fortschritt, Übersicht & Abholen =================
create or replace function public.ach_progress(u uuid, a public.achievements) returns int
language plpgsql stable security definer set search_path = '' as $$
declare n int; f numeric := case when a.game = 'durak' then 1.01 else 1.5 end;
begin
  if a.kind = 'rounds' then
    select count(*) into n from public.ledger l where l.user_id = u and l.game = a.game and l.reason = 'stake';
  elsif a.kind = 'feat' then
    select case when exists (select 1 from public.achievement_feats af where af.user_id = u and af.id = a.id) then 1 else 0 end into n;
  elsif a.kind in ('streak', 'wins', 'multi', 'highwin', 'highstake') then
    with r as (
      select x.g, sum(case when x.reason = 'payout' then x.delta else 0 end) p, sum(case when x.reason = 'stake' then -x.delta else 0 end) s
      from (select l.reason, l.delta, sum((l.reason = 'stake')::int) over (order by l.id) g
            from public.ledger l where l.user_id = u and l.game = a.game and l.reason in ('stake', 'payout')) x
      where x.g > 0 group by x.g
    ), w as (select r.g, r.p, r.s, r.p >= f * r.s as won from r)
    select case when a.kind = 'wins' then (select count(*) from w where w.won)
      when a.kind = 'multi' then (select coalesce(max(floor(w.p / nullif(w.s, 0))), 0) from w)
      when a.kind = 'highwin' then (select coalesce(max(floor(w.p)), 0) from w)
      when a.kind = 'highstake' then (select coalesce(max(floor(w.s)) filter (where w.won), 0) from w)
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
  reward_kind text, hidden_card boolean, card_id text, extra_kind text, extra int, title_id text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  return query
    select a.id, a.game, a.kind, a.board, a.tier, a.goal, p.n, public.ach_done(a, p.n), c.id is not null, a.reward, a.name_de, a.name_en,
      a.reward_kind, a.card_id is not null, case when c.id is not null then a.card_id end, a.extra_kind, a.extra, a.title_id
    from public.achievements a cross join lateral (select public.ach_progress(u, a) as n) p
      left join public.achievement_claims c on c.user_id = u and c.id = a.id
    order by a.game, a.sort, a.id;
end $$;
revoke all on function public.my_achievements() from public, anon, authenticated;
grant execute on function public.my_achievements() to authenticated;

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
  if a.title_id is not null then
    insert into public.owned_items (user_id, item_id) values (u, a.title_id) on conflict do nothing;
  end if;
  return jsonb_build_object('id', a.id, 'kind', a.reward_kind, 'reward', a.reward, 'extra_kind', a.extra_kind, 'extra', a.extra,
    'card', a.card_id, 'title', a.title_id,
    'shards', (select x.amount from public.dust x where x.user_id = u), 'balance', (select w.balance from public.wallets w where w.user_id = u),
    'energy', (select x.energy from public.dust x where x.user_id = u), 'tokens', (select x.tokens from public.dust x where x.user_id = u));
end $$;
revoke all on function public.claim_achievement(text) from public, anon, authenticated;
grant execute on function public.claim_achievement(text) to authenticated;
