-- Betly 043 (v3.41.0): Energie bis 4 (Marken bleiben bei 3), Angebot Nr. 5 kostet 4 Energie (Gold plus eine zweite gute Karte),
-- und das Zusatz-Angebot (n = 6) ist der letzte Wonder Pick eines Freundes, sonst eines anderen Spielers (letzte 24 h), sonst zufällig.
-- Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.

-- ================= Energie bis 4 =================
alter table public.dust drop constraint if exists dust_supplies_check;
alter table public.dust add constraint dust_supplies_check check (energy between 0 and 4 and tokens between 0 and 3);

create or replace function public.card_refill(u uuid) returns public.dust
language plpgsql security definer set search_path = '' as $$
declare d public.dust; today date := public.card_day(); n int;
begin
  insert into public.dust (user_id) values (u) on conflict do nothing;
  select * into d from public.dust x where x.user_id = u for update;
  if d.refill_day is null or d.refill_day < today then
    -- ponytail: erster Aufruf startet mit den Startwerten (1), ohne Auffüllen
    n := case when d.refill_day is null then 0 else today - d.refill_day end;
    update public.dust set energy = least(4, d.energy + n), tokens = least(3, d.tokens + n), refill_day = today
      where user_id = u returning * into d;
  end if;
  return d;
end $$;
revoke all on function public.card_refill(uuid) from public, anon, authenticated;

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
      give := least(n, greatest(0, 4 - en)); en := en + give; over_cr := over_cr + (n - give) * c_energy;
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

-- Tagesaufgabe: Energie voll heisst jetzt 4 (energy - 1 >= 3), Marken weiter 3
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
  if (case when o = 3 then d.tokens else d.energy - 1 end) >= 3 then cr := cr + 2500;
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

-- ================= Kosten: Holo 1, Full-Art 2, Gold 3, Gold mit einer zweiten guten Karte 4 =================
create or replace function public.lucky_cost(cs text[]) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(1, least(3, coalesce(max(c.rarity), 0) - 1))
    + case when max(c.rarity) = 4 and count(*) filter (where c.rarity >= 2) >= 2 then 1 else 0 end
  from public.cards c, unnest(cs) x(id) where c.id = x.id
$$;
revoke all on function public.lucky_cost(text[]) from public, anon, authenticated;

-- Angebot n: wie 015; Nr. 5 ist das Spitzen-Angebot mit einer Gold-Karte und einer zweiten guten Karte (kostet 4)
create or replace function public.lucky_make(u uuid, p_day date, p_n int) returns void
language plpgsql security definer set search_path = '' as $$
declare g int := 1 + (case when public.card_rnd() < 0.4 then 1 else 0 end); cs text[] := '{}'; i int; gold text;
begin
  if p_n = 5 then
    g := 2;
    select c.id into gold from public.cards c where c.series = 1 and c.rarity = 4
      order by c.id offset floor(public.card_rnd() * (select count(*) from public.cards z where z.series = 1 and z.rarity = 4))::int limit 1;
  end if;
  for i in 1 .. 5 loop cs := cs || (case when i = 5 and gold is not null then gold else public.wonder_card(i > 5 - g) end); end loop;
  insert into public.lucky_picks (user_id, cards, day, n) values (u, cs, p_day, p_n) on conflict (user_id, day, n) do nothing;
end $$;
revoke all on function public.lucky_make(uuid, date, int) from public, anon, authenticated;

-- ================= Zusatz-Angebot aus einem fremden Wonder Pick =================
alter table public.lucky_picks add column if not exists src_kind text check (src_kind in ('friend', 'player'));

drop function if exists public.my_lucky();
create function public.my_lucky() returns table (id uuid, n smallint, cards text[], picked text, slot int, picked_at timestamptz, day date, src_name text, src_kind text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); d public.dust; today date := public.card_day(); i int; o record; k text;
begin
  if u is null then raise exception 'login'; end if;
  d := public.card_refill(u);
  for i in 1 .. 5 loop perform public.lucky_make(u, today, i); end loop;
  if not exists (select 1 from public.lucky_picks x where x.user_id = u and x.day = today and x.n = 6) then
    k := 'friend';
    select l.id, l.user_id, l.cards into o from public.lucky_picks l
      where l.user_id <> u and l.picked is not null and l.picked_at > now() - interval '24 hours'
        and exists (select 1 from public.friends f where f.accepted and ((f.from_id = u and f.to_id = l.user_id) or (f.from_id = l.user_id and f.to_id = u)))
      order by l.picked_at desc limit 1;
    if not found then
      k := 'player';
      select r.id, r.user_id, r.cards into o from (
        select l.id, l.user_id, l.cards from public.lucky_picks l
          join public.profiles p on p.id = l.user_id and not p.banned
          where l.user_id <> u and l.picked is not null and l.picked_at > now() - interval '24 hours'
          order by l.picked_at desc limit 50) r
        order by random() limit 1;
    end if;
    if found then
      insert into public.lucky_picks (user_id, cards, day, n, src, src_open, src_kind)
        values (u, o.cards, today, 6, o.user_id, o.id, k) on conflict (user_id, day, n) do nothing;
    else
      perform public.lucky_make(u, today, 6);
    end if;
  end if;
  return query select x.id, x.n, x.cards, x.picked, (x.res ->> 'slot')::int, x.picked_at, x.day, p.name, x.src_kind
    from public.lucky_picks x left join public.profiles p on p.id = x.src where x.user_id = u and x.day = today order by x.n;
end $$;
revoke all on function public.my_lucky() from public, anon, authenticated;
grant execute on function public.my_lucky() to authenticated;
