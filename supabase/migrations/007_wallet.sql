-- Betly: Server-Guthaben (v3.0.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Das Guthaben liegt in public.wallets, jede Änderung steht im ledger. Schreiben nur über die Funktionen unten.

-- ================= Spiele =================
-- kind: casino (Gewinnfenster pro Stunde 10 Mio.) oder skill (6 000). max_mult: höchster Auszahlungsfaktor auf den Einsatz der Runde,
-- free_max: Gratis-Auszahlung ohne Einsatz (Skill-Spiele zahlen auch nach Gratisrunden). timeout: so lange Ruhe schliesst die Runde.
create table if not exists public.games (
  id text primary key,
  kind text not null check (kind in ('casino', 'skill')),
  max_mult numeric not null check (max_mult > 0),
  free_max numeric not null default 0 check (free_max >= 0),
  timeout interval not null default interval '30 minutes'
);
alter table public.games enable row level security;
revoke all on public.games from anon, authenticated;

insert into public.games (id, kind, max_mult, free_max, timeout) values
  ('roulette', 'casino', 36, 0, '30 minutes'), ('blackjack', 'casino', 2.5, 0, '30 minutes'),
  ('baccarat', 'casino', 12, 0, '30 minutes'), ('threecard', 'casino', 41, 0, '30 minutes'),
  ('slots', 'casino', 1000, 0, '30 minutes'), ('derby', 'casino', 1000, 0, '30 minutes'),
  ('lotto', 'casino', 468150, 0, '60 minutes'), ('rocket', 'casino', 10000, 0, '30 minutes'),
  ('coinflip', 'casino', 10000, 0, '30 minutes'), ('hilo', 'casino', 10000, 0, '30 minutes'),
  ('mines', 'casino', 10000, 0, '30 minutes'), ('hop', 'casino', 10000, 0, '30 minutes'),
  ('tower', 'casino', 10000, 0, '30 minutes'), ('plinko', 'casino', 2635, 0, '30 minutes'),
  ('dice', 'casino', 970, 0, '30 minutes'), ('wheel', 'casino', 29.1, 0, '30 minutes'),
  ('keno', 'casino', 226448, 0, '30 minutes'), ('scratch', 'casino', 500, 0, '30 minutes'),
  ('cases', 'casino', 90, 0, '30 minutes'), ('cups', 'casino', 4.85, 0, '30 minutes'),
  ('balloon', 'casino', 673, 0, '30 minutes'),
  ('holdem', 'skill', 60, 6000, '720 minutes'), ('jass', 'skill', 1.9, 6000, '90 minutes'),
  ('durak', 'skill', 1.94, 6000, '60 minutes'), ('crossy', 'skill', 60, 6000, '60 minutes'),
  ('snake', 'skill', 2, 6000, '60 minutes'), ('minesweeper', 'skill', 50, 6000, '90 minutes'),
  ('words', 'skill', 2.47, 6000, '60 minutes'), ('g2048', 'skill', 1.5, 6000, '120 minutes'),
  ('memory', 'skill', 6, 6000, '60 minutes'), ('ships', 'skill', 4, 6000, '60 minutes'),
  ('slf', 'skill', 10, 6000, '60 minutes'), ('doodle', 'skill', 10, 6000, '90 minutes'),
  ('tanks', 'skill', 19.9, 6000, '120 minutes'), ('tetris', 'skill', 1, 6000, '60 minutes')
on conflict (id) do update set kind = excluded.kind, max_mult = excluded.max_mult, free_max = excluded.free_max, timeout = excluded.timeout;

-- ================= Tabellen =================
create table if not exists public.wallets (
  user_id uuid primary key references auth.users on delete cascade,
  balance numeric(14, 2) not null default 10000 check (balance between 0 and 100000000),
  last_bonus timestamptz,
  imported boolean not null default false
);
alter table public.wallets enable row level security;
revoke all on public.wallets from anon, authenticated;

create table if not exists public.ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  delta numeric(14, 2) not null,
  reason text not null check (reason in ('start', 'import', 'bonus', 'stake', 'payout', 'lotto')),
  game text,
  ref uuid,
  created_at timestamptz not null default now()
);
create index if not exists ledger_user_time on public.ledger (user_id, created_at);
alter table public.ledger enable row level security;
revoke all on public.ledger from anon, authenticated;

create table if not exists public.rounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  game text not null references public.games,
  staked numeric(14, 2) not null default 0,
  paid numeric(14, 2) not null default 0,
  status text not null default 'open' check (status in ('open', 'closed')),
  opened_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create unique index if not exists rounds_one_open on public.rounds (user_id, game) where status = 'open';
alter table public.rounds enable row level security;
revoke all on public.rounds from anon, authenticated;

create table if not exists public.lotto_claims (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  prize numeric(14, 2) not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.lotto_claims enable row level security;
revoke all on public.lotto_claims from anon, authenticated;

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid not null,
  ledger_sum numeric(16, 2) not null,
  balance numeric(14, 2) not null
);
alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;

-- ================= Startguthaben =================
create or replace function public.make_wallet() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.wallets (user_id) values (new.id) on conflict do nothing;
  if found then insert into public.ledger (user_id, delta, reason) values (new.id, 10000, 'start'); end if;
  return new;
end $$;
revoke all on function public.make_wallet() from public, anon, authenticated;
drop trigger if exists make_wallet on auth.users;
create trigger make_wallet after insert on auth.users for each row execute function public.make_wallet();

-- Nachtrag für bestehende Benutzer
with n as (insert into public.wallets (user_id) select id from auth.users on conflict do nothing returning user_id)
insert into public.ledger (user_id, delta, reason) select user_id, 10000, 'start' from n;

-- ================= Funktionen =================
create or replace function public.my_wallet() returns table (balance numeric, last_bonus timestamptz, imported boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if auth.uid() is null then raise exception 'login'; end if;
  return query select w.balance, w.last_bonus, w.imported from public.wallets w where w.user_id = auth.uid();
end $$;
revoke all on function public.my_wallet() from public, anon, authenticated;
grant execute on function public.my_wallet() to authenticated;

-- Einsatz buchen. Fehler: login, game, amount, funds, rate
create or replace function public.bet(p_game text, p_amt numeric) returns numeric
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); g public.games; bal numeric; amt numeric; r public.rounds;
begin
  if u is null then raise exception 'login'; end if;
  select * into g from public.games where id = p_game;
  if not found then raise exception 'game'; end if;
  if p_amt is null then raise exception 'amount'; end if;
  amt := round(p_amt, 2);
  if amt < 1 then raise exception 'amount'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if not found then raise exception 'login'; end if;
  if amt > bal then raise exception 'funds'; end if;
  if (select count(*) from public.ledger l where l.user_id = u and l.reason = 'stake' and l.created_at > now() - interval '1 minute') >= 120 then
    raise exception 'rate';
  end if;
  select * into r from public.rounds x where x.user_id = u and x.game = p_game and x.status = 'open' for update;
  if found and r.last_at < now() - g.timeout then
    update public.rounds set status = 'closed' where id = r.id;
    r := null;
  end if;
  if r.id is null then
    insert into public.rounds (user_id, game) values (u, p_game) returning * into r;
  end if;
  update public.rounds set staked = staked + amt, last_at = now() where id = r.id;
  update public.wallets set balance = balance - amt where user_id = u returning balance into bal;
  insert into public.ledger (user_id, delta, reason, game, ref) values (u, -amt, 'stake', p_game, r.id);
  return bal;
end $$;
revoke all on function public.bet(text, numeric) from public, anon, authenticated;
grant execute on function public.bet(text, numeric) to authenticated;

-- Auszahlung buchen, auf Stundenfenster und Kontomaximum geklemmt. Fehler: login, game, amount, round, payout
create or replace function public.pay(p_game text, p_amt numeric) returns table (paid numeric, balance numeric)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); g public.games; bal numeric; amt numeric; r public.rounds; cap numeric; net numeric;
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
  paid := amt; balance := bal;
  return next;
end $$;
revoke all on function public.pay(text, numeric) from public, anon, authenticated;
grant execute on function public.pay(text, numeric) to authenticated;

-- 1 000 alle 15 Minuten, Server-Uhr. Fehler: login, early
create or replace function public.claim_bonus() returns table (balance numeric, last_bonus timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); w public.wallets; add numeric;
begin
  if u is null then raise exception 'login'; end if;
  select * into w from public.wallets x where x.user_id = u for update;
  if not found then raise exception 'login'; end if;
  if w.last_bonus is not null and w.last_bonus > now() - interval '15 minutes' then raise exception 'early'; end if;
  add := least(1000, 100000000 - w.balance);
  update public.wallets set balance = wallets.balance + add, last_bonus = now() where user_id = u returning wallets.balance, wallets.last_bonus into balance, last_bonus;
  if add > 0 then insert into public.ledger (user_id, delta, reason) values (u, add, 'bonus'); end if;
  return next;
end $$;
revoke all on function public.claim_bonus() from public, anon, authenticated;
grant execute on function public.claim_bonus() to authenticated;

-- Einmalig das alte lokale Guthaben übernehmen (0 bis 1 Mio.). Danach und nach dem ersten Spiel: nur noch das aktuelle Guthaben.
create or replace function public.import_wallet(p_local numeric) returns numeric
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); w public.wallets; v numeric; s text;
begin
  if u is null then raise exception 'login'; end if;
  select * into w from public.wallets x where x.user_id = u for update;
  if not found then raise exception 'login'; end if;
  if w.imported then return w.balance; end if;
  if exists (select 1 from public.ledger l where l.user_id = u and l.reason in ('stake', 'payout')) then
    update public.wallets set imported = true where user_id = u;
    return w.balance;
  end if;
  select data into s from public.saves where user_id = u and key = 'betly:wallet';
  begin v := (s::jsonb->>'balance')::numeric; exception when others then v := null; end;
  v := least(1000000, greatest(0, round(coalesce(v, p_local, w.balance), 2)));
  update public.wallets set balance = v, imported = true where user_id = u;
  if v <> w.balance then insert into public.ledger (user_id, delta, reason) values (u, v - w.balance, 'import'); end if;
  return v;
end $$;
revoke all on function public.import_wallet(numeric) from public, anon, authenticated;
grant execute on function public.import_wallet(numeric) to authenticated;

-- Preis des Tageslottos, einmal pro Tag. Wie DAILY_PRIZE/lottoRank in src/games/lotto.ts (Rang nach Treffern und Glückszahl).
-- Fehler: login, ticket, draw. Zweiter Aufruf: 0.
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
    when hits = 5 and star then 20000 when hits = 5 then 5000
    when hits = 4 and star then 1000 when hits = 4 then 250
    when hits = 3 and star then 100 when hits = 3 then 40
    when hits = 2 and star then 15 else 0 end;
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

-- Aufräumen und Prüfen (nur pg_cron / service_role)
create or replace function public.expire_rounds() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.rounds r set status = 'closed' from public.games g
    where g.id = r.game and r.status = 'open' and r.last_at < now() - g.timeout;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.expire_rounds() from public, anon, authenticated;

create or replace function public.audit_ledger() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.audit_log (user_id, ledger_sum, balance)
    select w.user_id, coalesce(s.total, 0), w.balance from public.wallets w
    left join (select l.user_id, sum(l.delta) total from public.ledger l group by l.user_id) s on s.user_id = w.user_id
    where coalesce(s.total, 0) <> w.balance;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.audit_ledger() from public, anon, authenticated;

-- Das Guthaben liegt nicht mehr in saves: Schreiben von betly:wallet wird ignoriert.
create or replace function public.saves_check() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.key = 'betly:wallet' then return null; end if;
  new.updated_at := now();
  return new;
end $$;

-- Ruhende Runden alle 10 Minuten schliessen, Ledger nachts prüfen. Ohne pg_cron (z. B. lokal) nur ein Hinweis.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('betly-expire-rounds', '*/10 * * * *', 'select public.expire_rounds()');
  perform cron.schedule('betly-audit-ledger', '41 3 * * *', 'select public.audit_ledger()');
exception when others then
  raise notice 'pg_cron nicht verfügbar, expire_rounds und audit_ledger von Hand oder anders planen: %', sqlerrm;
end $$;
