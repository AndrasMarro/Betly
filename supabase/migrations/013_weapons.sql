-- Betly: Waffenkammer (v3.9.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Sammel-Kisten: zahlen keine Credits aus, die Waffe landet in der Sammlung. Gewürfelt wird nur hier im Server (card_rnd aus 009).
-- Splitter wie bei den Karten (dust, card_value). Sperrreihenfolge: Geldbörse, dust, weapon_pity, weapon_inv.
-- rarity: 0 gewöhnlich, 1 ungewöhnlich, 2 selten, 3 episch, 4 legendär. Gäste dürfen wie bei Packs.

alter table public.ledger drop constraint if exists ledger_reason_check;
alter table public.ledger add constraint ledger_reason_check
  check (reason in ('start', 'import', 'bonus', 'stake', 'payout', 'lotto', 'pack', 'market', 'shop', 'case'));

-- ================= Tabellen =================
create table if not exists public.weapons (
  id text primary key,
  "set" text not null check ("set" in ('field', 'arsenal', 'prototype')),
  rarity smallint not null check (rarity between 0 and 4),
  sort smallint not null
);
alter table public.weapons enable row level security;
revoke all on public.weapons from anon, authenticated;
grant select on public.weapons to anon, authenticated;
drop policy if exists weapons_read on public.weapons;
create policy weapons_read on public.weapons for select to anon, authenticated using (true);

-- gleich wie CLASSIC_CASES in src/games/arcade.ts (Stufe = Index der Tier-Liste)
insert into public.weapons (id, "set", rarity, sort) values
  ('steel-basic', 'field', 0, 1), ('veteran', 'field', 0, 2), ('midnight-op', 'field', 0, 3),
  ('shadow-spray', 'field', 0, 4), ('old-west', 'field', 1, 5), ('tide-breaker', 'field', 1, 6),
  ('desert-whisper', 'field', 1, 7), ('jungle-edge', 'field', 2, 8), ('longshot', 'field', 2, 9),
  ('blood-moon', 'field', 3, 10), ('tiger-claw', 'field', 3, 11), ('silver-wing', 'field', 4, 12),
  ('field-kit', 'arsenal', 0, 13), ('sand-dune', 'arsenal', 0, 14), ('night-ops', 'arsenal', 0, 15),
  ('iron-rust', 'arsenal', 0, 16), ('blackout', 'arsenal', 1, 17), ('old-mint', 'arsenal', 1, 18),
  ('gentleman', 'arsenal', 1, 19), ('brass-echo', 'arsenal', 2, 20), ('deep-tide', 'arsenal', 2, 21),
  ('jade-fang', 'arsenal', 3, 22), ('crimson-web', 'arsenal', 3, 23), ('golden-edge', 'arsenal', 4, 24),
  ('rust-tech', 'prototype', 0, 25), ('dune-scavenger', 'prototype', 0, 26), ('glitch-trigger', 'prototype', 0, 27),
  ('neo-vanguard', 'prototype', 0, 28), ('acid-bite', 'prototype', 1, 29), ('night-phantom', 'prototype', 1, 30),
  ('amber-volt', 'prototype', 1, 31), ('cyber-sting', 'prototype', 2, 32), ('overdrive', 'prototype', 2, 33),
  ('solar-flare', 'prototype', 3, 34), ('void-pulse', 'prototype', 3, 35), ('quantum-edge', 'prototype', 4, 36)
on conflict (id) do nothing;

-- odds: {"<Stufe>": Anteil}, Summe 1; anpassbar per Update (do nothing: Anpassungen bleiben)
create table if not exists public.weapon_cases (
  id text primary key,
  price int not null check (price > 0),
  odds jsonb not null
);
-- dust_mult: Zerlege-/Herstellwert = Kartenwert der Stufe × Faktor, damit jede Kiste gleich viele Splitter pro Credit bringt wie die Packs
alter table public.weapon_cases add column if not exists dust_mult numeric not null default 1;
alter table public.weapon_cases enable row level security;
revoke all on public.weapon_cases from anon, authenticated;
grant select on public.weapon_cases to anon, authenticated;
drop policy if exists weapon_cases_read on public.weapon_cases;
create policy weapon_cases_read on public.weapon_cases for select to anon, authenticated using (true);
insert into public.weapon_cases (id, price, odds, dust_mult) values
  ('field', 800, '{"0":0.60,"1":0.27,"2":0.09,"3":0.03,"4":0.01}', 1),
  ('arsenal', 2000, '{"0":0.60,"1":0.27,"2":0.09,"3":0.03,"4":0.01}', 2.5),
  ('prototype', 5000, '{"0":0.60,"1":0.27,"2":0.09,"3":0.03,"4":0.01}', 6.25)
on conflict (id) do nothing;

create table if not exists public.weapon_inv (
  user_id uuid not null references auth.users on delete cascade,
  weapon_id text not null references public.weapons,
  qty integer not null check (qty >= 0),
  primary key (user_id, weapon_id)
);
alter table public.weapon_inv enable row level security;
revoke all on public.weapon_inv from anon, authenticated;
grant select on public.weapon_inv to authenticated;
drop policy if exists weapon_inv_own on public.weapon_inv;
create policy weapon_inv_own on public.weapon_inv for select to authenticated using (user_id = auth.uid());

-- is_new und balance: damit eine Wiederholung dasselbe Ergebnis zurückgibt
create table if not exists public.weapon_opens (
  id bigserial primary key,
  user_id uuid not null references auth.users on delete cascade,
  case_id text not null references public.weapon_cases,
  weapon_id text not null references public.weapons,
  request_id uuid unique,
  is_new boolean not null default false,
  balance numeric,
  created_at timestamptz not null default now()
);
create index if not exists weapon_opens_user_time on public.weapon_opens (user_id, created_at);
alter table public.weapon_opens enable row level security;
revoke all on public.weapon_opens from anon, authenticated;
grant select (id, user_id, case_id, weapon_id, created_at) on public.weapon_opens to authenticated;
drop policy if exists weapon_opens_own on public.weapon_opens;
create policy weapon_opens_own on public.weapon_opens for select to authenticated using (user_id = auth.uid());

-- Mitleid: Kisten derselben Art seit der letzten Stufe >= 3; intern
create table if not exists public.weapon_pity (
  user_id uuid not null references auth.users on delete cascade,
  case_id text not null references public.weapon_cases,
  n int not null default 0 check (n >= 0),
  primary key (user_id, case_id)
);
alter table public.weapon_pity enable row level security;
revoke all on public.weapon_pity from anon, authenticated;

-- ================= Funktionen =================
-- Splitterwert einer Waffe (intern): field 5/20/80/400/2000, arsenal ×2,5, prototype ×6,25
create or replace function public.weapon_value(p_weapon text) returns int
language sql stable security definer set search_path = '' as $$
  select floor(public.card_value(w.rarity) * c.dust_mult)::int
  from public.weapons w join public.weapon_cases c on c.id = w."set" where w.id = p_weapon
$$;
revoke all on function public.weapon_value(text) from public, anon, authenticated;

-- Kiste öffnen. Fehler: login, case, funds. Gleiche p_req nochmal: dasselbe Ergebnis, nichts gebucht.
create or replace function public.open_case(p_case text, p_req uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid(); cs public.weapon_cases; bal numeric; py public.weapon_pity; pr public.weapon_opens;
  x float8; acc float8 := 0; t int; k record; pick text; isnew boolean; np int;
begin
  if u is null then raise exception 'login'; end if;
  select * into cs from public.weapon_cases c where c.id = p_case;
  if not found then raise exception 'case'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if not found then raise exception 'login'; end if;
  if p_req is not null then
    select * into pr from public.weapon_opens o where o.request_id = p_req and o.user_id = u;
    if found then
      return jsonb_build_object('weapon', pr.weapon_id, 'rarity', (select w.rarity from public.weapons w where w.id = pr.weapon_id),
        'new', pr.is_new, 'balance', pr.balance);
    end if;
  end if;
  if bal < cs.price then raise exception 'funds'; end if;
  if (select count(*) from public.weapon_opens o where o.user_id = u and o.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'rate';
  end if;
  insert into public.weapon_pity (user_id, case_id) values (u, cs.id) on conflict do nothing;
  select * into py from public.weapon_pity y where y.user_id = u and y.case_id = cs.id for update;
  x := public.card_rnd();
  for k in select e.key, e.value::float8 as share from jsonb_each_text(cs.odds) e order by e.key loop
    acc := acc + k.share; t := k.key::int;
    exit when x < acc;
  end loop;
  if py.n >= 30 and t < 3 then t := case when public.card_rnd() < 0.75 then 3 else 4 end; end if;
  select w.id into pick from public.weapons w where w."set" = cs.id and w.rarity = t
    order by w.sort offset floor(public.card_rnd() * (select count(*) from public.weapons z where z."set" = cs.id and z.rarity = t))::int limit 1;
  np := case when t >= 3 then 0 else py.n + 1 end;
  update public.weapon_pity set n = np where user_id = u and case_id = cs.id;
  select not exists (select 1 from public.weapon_inv v where v.user_id = u and v.weapon_id = pick and v.qty > 0) into isnew;
  insert into public.weapon_inv (user_id, weapon_id, qty) values (u, pick, 1)
    on conflict (user_id, weapon_id) do update set qty = public.weapon_inv.qty + 1;
  update public.wallets set balance = wallets.balance - cs.price where user_id = u returning wallets.balance into bal;
  insert into public.weapon_opens (user_id, case_id, weapon_id, request_id, is_new, balance) values (u, cs.id, pick, p_req, isnew, bal);
  insert into public.ledger (user_id, delta, reason) values (u, -cs.price, 'case');
  return jsonb_build_object('weapon', pick, 'rarity', t, 'new', isnew, 'balance', bal);
end $$;
revoke all on function public.open_case(text, uuid) from public, anon, authenticated;
grant execute on function public.open_case(text, uuid) to authenticated;

create or replace function public.my_weapons() returns table (weapon_id text, qty int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return query select v.weapon_id, v.qty from public.weapon_inv v where v.user_id = auth.uid() and v.qty > 0 order by v.weapon_id;
end $$;
revoke all on function public.my_weapons() from public, anon, authenticated;
grant execute on function public.my_weapons() to authenticated;

-- Zerlegen, mindestens 1 Exemplar bleibt. Fehler: login, weapon, qty
create or replace function public.weapon_disenchant(p_weapon text, p_n int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); r smallint; inv public.weapon_inv; total int;
begin
  if u is null then raise exception 'login'; end if;
  select w.rarity into r from public.weapons w where w.id = p_weapon;
  if not found then raise exception 'weapon'; end if;
  if p_n is null or p_n < 1 then raise exception 'qty'; end if;
  insert into public.dust (user_id) values (u) on conflict do nothing;
  perform 1 from public.dust x where x.user_id = u for update;
  select * into inv from public.weapon_inv v where v.user_id = u and v.weapon_id = p_weapon for update;
  if not found or inv.qty - p_n < 1 then raise exception 'qty'; end if;
  update public.weapon_inv set qty = qty - p_n where user_id = u and weapon_id = p_weapon;
  update public.dust set amount = amount + p_n * public.weapon_value(p_weapon) where user_id = u returning amount into total;
  return jsonb_build_object('dust', total, 'qty', inv.qty - p_n);
end $$;
revoke all on function public.weapon_disenchant(text, int) from public, anon, authenticated;
grant execute on function public.weapon_disenchant(text, int) to authenticated;

-- Alle Dubletten zerlegen (je 1 bleibt). Fehler: login
create or replace function public.weapon_disenchant_dupes() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); inv record; add int := 0; total int;
begin
  if u is null then raise exception 'login'; end if;
  insert into public.dust (user_id) values (u) on conflict do nothing;
  perform 1 from public.dust x where x.user_id = u for update;
  for inv in select v.weapon_id, v.qty, w.rarity from public.weapon_inv v join public.weapons w on w.id = v.weapon_id
             where v.user_id = u and v.qty > 1 order by v.weapon_id for update of v loop
    update public.weapon_inv set qty = 1 where user_id = u and weapon_id = inv.weapon_id;
    add := add + (inv.qty - 1) * public.weapon_value(inv.weapon_id);
  end loop;
  update public.dust set amount = amount + add where user_id = u returning amount into total;
  return jsonb_build_object('dust', total, 'gained', add);
end $$;
revoke all on function public.weapon_disenchant_dupes() from public, anon, authenticated;
grant execute on function public.weapon_disenchant_dupes() to authenticated;

-- Herstellen (Achtfaches vom Zerlege-Wert). Fehler: login, weapon, dust
create or replace function public.weapon_craft(p_weapon text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); r smallint; cost int; d public.dust; q int;
begin
  if u is null then raise exception 'login'; end if;
  select w.rarity into r from public.weapons w where w.id = p_weapon;
  if not found then raise exception 'weapon'; end if;
  cost := public.weapon_value(p_weapon) * 8;
  insert into public.dust (user_id) values (u) on conflict do nothing;
  select * into d from public.dust x where x.user_id = u for update;
  if d.amount < cost then raise exception 'dust'; end if;
  update public.dust set amount = amount - cost where user_id = u returning * into d;
  insert into public.weapon_inv (user_id, weapon_id, qty) values (u, p_weapon, 1)
    on conflict (user_id, weapon_id) do update set qty = public.weapon_inv.qty + 1 returning qty into q;
  return jsonb_build_object('dust', d.amount, 'qty', q);
end $$;
revoke all on function public.weapon_craft(text) from public, anon, authenticated;
grant execute on function public.weapon_craft(text) to authenticated;
