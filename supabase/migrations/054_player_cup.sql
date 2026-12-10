-- Betly 054: Spieler-Turnier mit 8 Plätzen. Im SQL Editor einfügen und «Run» drücken (nach 053). Mehrfach ausführen schadet nicht.
-- Startgeld 2 000. Beginn mit 8 Spielern sofort, sonst 24 h nach der ersten Anmeldung mit mindestens 2 Spielern; Bots (cup_bot, 053) füllen auf.
-- Spieler gegen Spieler: Freundes-Duell (friend_duels) ohne Einsatz mit 24 h Bedenkzeit pro Partie und Seite. Spieler gegen Bot: duels (kind = 'cup', cup_day null, pcup gesetzt), 24 h ab Rundenbeginn.
-- Topf = alle Startgelder, verteilt nur unter Spielern nach Gewicht (Sieger 6, Finalist 3, Halbfinal-Aus 1); erreicht kein Spieler das Halbfinale, gibt es das Startgeld zurück.
-- Der Preis wird gutgeschrieben, wenn der Spieler ihn abholt (pc_collect): so sperrt jede Buchung nur die eigene Geldbörse.
-- Sperrreihenfolge: Geldbörse, Duell-Zeile (duels / friend_duels), Anmelde-Sperre (advisory), Turnier-Zeile (pcups). pc_tick wartet nie auf Duell-Zeilen (skip locked).

-- ================= Tabellen =================
create table if not exists public.pcups (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'gather' check (status in ('gather', 'playing', 'done')),
  first_at timestamptz not null default now(), day date, round smallint not null default 1 check (round between 1 and 3),
  round_at timestamptz, pot int not null default 0, done_at timestamptz
);
create unique index if not exists pcups_one_gather on public.pcups (status) where status = 'gather';
create table if not exists public.pcup_seats (
  id bigint generated always as identity primary key, cup uuid not null references public.pcups on delete cascade,
  user_id uuid references auth.users on delete set null, level smallint, bot jsonb, deck text[] not null, seat smallint,
  out_round smallint, champion boolean not null default false, prize int not null default 0, paid boolean not null default false,
  joined_at timestamptz not null default now(), unique (cup, user_id)
);
create index if not exists pcup_seats_user on public.pcup_seats (user_id);
create table if not exists public.pcup_matches (
  cup uuid not null references public.pcups on delete cascade, round smallint not null, idx smallint not null,
  seat_a smallint not null, seat_b smallint not null, winner smallint, duel uuid, primary key (cup, round, idx)
);
alter table public.pcups enable row level security;
alter table public.pcup_seats enable row level security;
alter table public.pcup_matches enable row level security;
revoke all on public.pcups, public.pcup_seats, public.pcup_matches from anon, authenticated;

alter table public.duels add column if not exists pcup uuid;
alter table public.friend_duels add column if not exists pcup uuid;
alter table public.friend_duels add column if not exists a_used interval not null default '0';
alter table public.friend_duels add column if not exists b_used interval not null default '0';
create index if not exists friend_duels_pcup on public.friend_duels (pcup) where pcup is not null and status = 'open';

-- ================= Turnier-Baum =================
-- Ist A am Zug?
create or replace function public.fd_mover_a(d public.friend_duels) returns boolean
language sql immutable security definer set search_path = '' as $$ select (d.round % 2 = 1) = (d.atk_card is null) $$;
revoke all on function public.fd_mover_a(public.friend_duels) from public, anon, authenticated;

-- Runden anlegen, solange alle Partien der laufenden Runde entschieden sind; nach dem Final abrechnen. Der Aufrufer hält die Sperre auf der Turnier-Zeile.
-- Bot gegen Bot entscheidet cup_sim sofort; ein gelöschtes Konto verliert sofort.
create or replace function public.pc_advance(p_cup uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.pcups; r int; i int; sa int; sb int; a public.pcup_seats; b public.pcup_seats; w int; did uuid; total int;
begin
  select * into c from public.pcups x where x.id = p_cup;
  if c.status <> 'playing' then return; end if;
  loop
    if exists (select 1 from public.pcup_matches m where m.cup = p_cup and m.round = c.round and m.winner is null) then return; end if;
    r := case when exists (select 1 from public.pcup_matches m where m.cup = p_cup) then c.round + 1 else 1 end;
    if r > 3 then
      update public.pcup_seats set champion = true where cup = p_cup and seat = (select m.winner from public.pcup_matches m where m.cup = p_cup and m.round = 3);
      select coalesce(sum(case when s.champion then 6 when s.out_round = 3 then 3 when s.out_round = 2 then 1 else 0 end), 0) into total
        from public.pcup_seats s where s.cup = p_cup and s.user_id is not null;
      update public.pcup_seats s set prize = case when total = 0 then 2000
          else floor(c.pot::numeric * case when s.champion then 6 when s.out_round = 3 then 3 when s.out_round = 2 then 1 else 0 end / total)::int end
        where s.cup = p_cup and s.user_id is not null;
      update public.pcup_seats set paid = true where cup = p_cup and prize = 0;
      update public.pcups set status = 'done', done_at = now() where id = p_cup;
      return;
    end if;
    update public.pcups set round = r, round_at = now() where id = p_cup; c.round := r;
    for i in 0 .. (8 >> r) - 1 loop
      if r = 1 then sa := 2 * i; sb := 2 * i + 1;
      else
        select m.winner into sa from public.pcup_matches m where m.cup = p_cup and m.round = r - 1 and m.idx = 2 * i;
        select m.winner into sb from public.pcup_matches m where m.cup = p_cup and m.round = r - 1 and m.idx = 2 * i + 1;
      end if;
      select * into a from public.pcup_seats s where s.cup = p_cup and s.seat = sa;
      select * into b from public.pcup_seats s where s.cup = p_cup and s.seat = sb;
      w := null; did := null;
      if a.level is not null and b.level is not null then
        w := case when public.cup_sim(c.day, r, a.level, b.level) = a.level then sa else sb end;
      elsif a.level is null and a.user_id is null then w := sb;
      elsif b.level is null and b.user_id is null then w := sa;
      elsif a.level is null and b.level is null then
        insert into public.friend_duels (a, b, stake, a_deck, a_hand, b_deck, b_hand, status, pcup)
          values (a.user_id, b.user_id, 0, a.deck, a.deck, b.deck, b.deck, 'open', p_cup) returning id into did;
      end if;
      insert into public.pcup_matches (cup, round, idx, seat_a, seat_b, winner, duel) values (p_cup, r, i, sa, sb, w, did);
      if w is not null then update public.pcup_seats set out_round = r where cup = p_cup and seat = case when w = sa then sb else sa end; end if;
    end loop;
  end loop;
end $$;
revoke all on function public.pc_advance(uuid) from public, anon, authenticated;

-- Eine Partie entscheiden (genau einmal). p_side: gewinnt Platz a?
create or replace function public.pc_decide(p_cup uuid, p_round int, p_idx int, p_a boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.pcup_matches;
begin
  perform 1 from public.pcups c where c.id = p_cup for update;
  update public.pcup_matches x set winner = case when p_a then x.seat_a else x.seat_b end
    where x.cup = p_cup and x.round = p_round and x.idx = p_idx and x.winner is null returning * into m;
  if not found then return; end if;
  update public.pcup_seats set out_round = p_round where cup = p_cup and seat = case when p_a then m.seat_b else m.seat_a end;
  perform public.pc_advance(p_cup);
end $$;
revoke all on function public.pc_decide(uuid, int, int, boolean) from public, anon, authenticated;

-- Turnier beginnen: Spieler auf die Plätze losen (möglichst getrennt), Bots auffüllen. Der Aufrufer hält die Sperre auf der Turnier-Zeile.
create or replace function public.pc_start(p_cup uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n int; d date := public.card_day();
begin
  delete from public.pcup_seats s where s.cup = p_cup and s.user_id is null; -- gelöschte Konten
  update public.pcup_seats s set seat = (array[0, 4, 2, 6, 1, 5, 3, 7])[x.rn]
    from (select y.id, row_number() over (order by public.card_rnd()) rn from public.pcup_seats y where y.cup = p_cup) x where s.id = x.id;
  select count(*) into n from public.pcup_seats s where s.cup = p_cup;
  insert into public.pcup_seats (cup, level, bot, deck, seat, paid)
    select p_cup, l.lv, public.cup_bot(d, l.lv), array(select jsonb_array_elements_text(public.cup_bot(d, l.lv) -> 'deck')), f.seat, true
    from (select g.seat, row_number() over (order by g.seat) rn from generate_series(0, 7) g(seat)
        where not exists (select 1 from public.pcup_seats s where s.cup = p_cup and s.seat = g.seat)) f
    join (select g.lv, row_number() over (order by public.card_rnd()) rn from generate_series(1, 7) g(lv)) l on l.rn = f.rn;
  update public.pcups set status = 'playing', day = d, pot = n * 2000 where id = p_cup;
  perform public.pc_advance(p_cup);
end $$;
revoke all on function public.pc_start(uuid) from public, anon, authenticated;

-- ================= Anbindung an die Duelle =================
-- Bedenkzeit: wer gezogen hat, dem wird die Zeit seit dem letzten Zug angerechnet.
create or replace function public.pc_fd_clock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.fd_mover_a(old) then new.a_used := old.a_used + (new.moved_at - old.moved_at);
  else new.b_used := old.b_used + (new.moved_at - old.moved_at); end if;
  return new;
end $$;
revoke all on function public.pc_fd_clock() from public, anon, authenticated;
drop trigger if exists pc_fd_clock on public.friend_duels;
create trigger pc_fd_clock before update on public.friend_duels for each row
  when (old.pcup is not null and old.status = 'open' and new.moved_at is distinct from old.moved_at) execute function public.pc_fd_clock();

-- Partie zu Ende: im Turnier weiter. Unentschieden: günstigeres Deck, sonst das Los (aus der Duell-Id).
create or replace function public.pc_fd_done() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.pcup_matches; ca int; cb int; won_a boolean;
begin
  select * into m from public.pcup_matches x where x.cup = new.pcup and x.duel = new.id;
  if not found then return null; end if;
  if new.status = 'draw' then
    ca := public.duel_deck_cost(new.a_deck); cb := public.duel_deck_cost(new.b_deck);
    won_a := case when ca <> cb then ca < cb else ascii(md5(new.id::text)) % 2 = 0 end;
  else won_a := new.status = 'a'; end if;
  perform public.pc_decide(new.pcup, m.round, m.idx, won_a);
  return null;
end $$;
revoke all on function public.pc_fd_done() from public, anon, authenticated;
drop trigger if exists pc_fd_done on public.friend_duels;
create trigger pc_fd_done after update on public.friend_duels for each row
  when (new.pcup is not null and old.status = 'open' and new.status in ('a', 'b', 'draw')) execute function public.pc_fd_done();

-- wie 045, neu cup und clock (Restzeit in Sekunden)
create or replace function public.fd_view(u uuid, d public.friend_duels) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'stake', d.stake, 'status', case when d.status in ('a', 'b') then case when (d.status = 'a') = (u = d.a) then 'won' else 'lost' end else d.status end,
    'invited_by_me', u = d.a, 'opp', jsonb_build_object('id', p.id, 'name', p.name),
    'deck', case when u = d.a then d.a_deck else d.b_deck end, 'hand', case when u = d.a then d.a_hand else d.b_hand end,
    'round', d.round, 'attack', case when (d.round % 2 = 1) = (u = d.a) then 'me' else 'opp' end,
    'turn', case when d.status = 'invited' then case when u = d.b then 'me' else 'opp' end
      when d.status <> 'open' then null
      when ((d.round % 2 = 1) = (u = d.a)) = (d.atk_card is null) then 'me' else 'opp' end,
    'value', d.atk_value, 'played', case when (d.round % 2 = 1) = (u = d.a) then d.atk_card end,
    'double', coalesce(d.atk_double, false),
    'can_double', d.status = 'open' and d.atk_card is null and d.round in (4, 5) and (d.round % 2 = 1) = (u = d.a) and case when u = d.a then d.a_double else d.b_double end,
    'score', case when u = d.a then jsonb_build_array(d.a_score, d.b_score) else jsonb_build_array(d.b_score, d.a_score) end,
    'margin', case when u = d.a then jsonb_build_array(d.a_margin, d.b_margin) else jsonb_build_array(d.b_margin, d.a_margin) end,
    'last', case when d.last is null then null
      when u = d.a then d.last || jsonb_build_object('double', coalesce((d.last ->> 'double')::boolean, false))
      else jsonb_build_object('mine', d.last -> 'theirs', 'theirs', d.last -> 'mine', 'value', d.last -> 'value', 'a', d.last -> 'b', 'b', d.last -> 'a',
        'double', coalesce((d.last ->> 'double')::boolean, false),
        'won', case d.last ->> 'won' when 'me' then 'opp' when 'opp' then 'me' end) end,
    'cup', d.pcup, 'clock', case when d.pcup is not null and d.status = 'open' then (
      select case when u = d.a then jsonb_build_array(x.ra, x.rb) else jsonb_build_array(x.rb, x.ra) end from (select
        greatest(0, 86400 - extract(epoch from d.a_used + case when public.fd_mover_a(d) then now() - d.moved_at else interval '0' end))::int ra,
        greatest(0, 86400 - extract(epoch from d.b_used + case when public.fd_mover_a(d) then interval '0' else now() - d.moved_at end))::int rb) x) end,
    'created_at', d.created_at, 'moved_at', d.moved_at)
  from public.profiles p where p.id = case when u = d.a then d.b else d.a end
$$;
revoke all on function public.fd_view(uuid, public.friend_duels) from public, anon, authenticated;

-- Partie gegen einen Bot zu Ende (aus duel_play / duel_leave): ohne cup_day ist es ein Spieler-Turnier. Sonst wie 053.
create or replace function public.cup_finish(u uuid, p_day date, p_won boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.duel_cups; pz int; d public.duels; m record;
begin
  if p_day is null then
    select * into d from public.duels x where x.user_id = u;
    select x.round, x.idx, s.seat = x.seat_a as me_a into m from public.pcup_matches x join public.pcup_seats s on s.cup = x.cup and s.user_id = u and s.seat in (x.seat_a, x.seat_b)
      where x.cup = d.pcup and x.round = d.cup_round;
    if found then perform public.pc_decide(d.pcup, m.round, m.idx, m.me_a = p_won); end if;
    return;
  end if;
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

-- Fällige Turniere beginnen und abgelaufene Partien entscheiden (pg_cron und bei jedem pc_state).
create or replace function public.pc_tick() returns void
language plpgsql security definer set search_path = '' as $$
declare x record; st text;
begin
  for x in select c.id from public.pcups c where c.status = 'gather' and c.first_at <= now() - interval '24 hours'
      and (select count(*) from public.pcup_seats s where s.cup = c.id and s.user_id is not null) >= 2 for update skip locked loop
    perform public.pc_start(x.id);
  end loop;
  -- Bedenkzeit aufgebraucht: wer am Zug ist, verliert
  for x in select d.id, public.fd_mover_a(d) as ma from public.friend_duels d where d.pcup is not null and d.status = 'open'
      and case when public.fd_mover_a(d) then d.a_used else d.b_used end + (now() - d.moved_at) > interval '24 hours' for update skip locked loop
    update public.friend_duels set status = case when x.ma then 'b' else 'a' end, moved_at = now() where id = x.id and status = 'open';
  end loop;
  -- Bot-Partie nicht in 24 h gespielt: der Bot kommt weiter; gelöschtes Konto: der andere kommt weiter
  for x in select m.cup, m.round, m.idx, case when a.level is null then a.user_id else b.user_id end as uid,
        a.level is null and a.user_id is null as gone_a, b.level is null and b.user_id is null as gone_b, a.level is not null as bot_a
      from public.pcup_matches m join public.pcups c on c.id = m.cup and c.status = 'playing' and c.round = m.round
      join public.pcup_seats a on a.cup = m.cup and a.seat = m.seat_a join public.pcup_seats b on b.cup = m.cup and b.seat = m.seat_b
      where m.winner is null and ((m.duel is null and c.round_at <= now() - interval '24 hours') or (a.level is null and a.user_id is null) or (b.level is null and b.user_id is null)) loop
    if x.gone_a or x.gone_b then perform public.pc_decide(x.cup, x.round, x.idx, x.gone_b); continue; end if;
    select d.status into st from public.duels d where d.user_id = x.uid and d.kind = 'cup' and d.cup_day is null and d.pcup = x.cup and d.cup_round = x.round and d.status = 'open';
    if found then
      perform 1 from public.duels d where d.user_id = x.uid and d.status = 'open' for update skip locked;
      continue when not found; -- wird gerade gespielt
      update public.duels set status = 'lost' where user_id = x.uid;
    end if;
    perform public.pc_decide(x.cup, x.round, x.idx, x.bot_a);
  end loop;
end $$;
revoke all on function public.pc_tick() from public, anon, authenticated;

-- ================= Für die Seite =================
create or replace function public.pc_view(u uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.pcups; me public.pcup_seats; m public.pcup_matches; o public.pcup_seats; fd public.friend_duels; mine jsonb; mt jsonb; g public.pcups;
begin
  select s.* into me from public.pcup_seats s join public.pcups x on x.id = s.cup where s.user_id = u order by s.id desc limit 1;
  if found then
    select * into c from public.pcups x where x.id = me.cup;
    if c.status = 'playing' and me.out_round is null then
      select * into m from public.pcup_matches x where x.cup = c.id and x.round = c.round and me.seat in (x.seat_a, x.seat_b);
      if found and m.winner is null then
        select * into o from public.pcup_seats s where s.cup = c.id and s.seat = case when me.seat = m.seat_a then m.seat_b else m.seat_a end;
        if m.duel is not null then select * into fd from public.friend_duels x where x.id = m.duel; end if;
        mt := jsonb_build_object('round', c.round, 'kind', case when m.duel is null then 'bot' else 'player' end, 'duel', m.duel,
          'opp', coalesce(o.bot ->> 'name', (select p.name from public.profiles p where p.id = o.user_id), '?'),
          'deadline', case when m.duel is null then c.round_at + interval '24 hours' end,
          'turn', case when fd.id is null then null when public.fd_mover_a(fd) = (fd.a = u) then 'me' else 'opp' end);
      end if;
    end if;
    mine := jsonb_build_object('id', c.id, 'status', c.status, 'n', (select count(*) from public.pcup_seats s where s.cup = c.id and s.level is null),
      'pot', case when c.status = 'gather' then 2000 * (select count(*) from public.pcup_seats s where s.cup = c.id) else c.pot end,
      'starts_at', c.first_at + interval '24 hours', 'round', c.round,
      'seats', case when c.status = 'gather' then '[]'::jsonb else (select jsonb_agg(jsonb_build_object('name', coalesce(s.bot ->> 'name', p.name, '?'),
          'me', coalesce(s.user_id = u, false), 'bot', s.level is not null, 'cost', public.duel_deck_cost(s.deck)) order by s.seat)
        from public.pcup_seats s left join public.profiles p on p.id = s.user_id where s.cup = c.id) end,
      'results', coalesce((select jsonb_agg(z.w order by z.round) from (select x.round, jsonb_agg(x.winner order by x.idx) w from public.pcup_matches x where x.cup = c.id group by x.round) z), '[]'),
      'out', me.out_round, 'champion', me.champion, 'match', mt, 'prize', me.prize, 'paid', me.paid,
      'first_win', public.cup_first_view(u, null, c.id));
  end if;
  select * into g from public.pcups x where x.status = 'gather';
  return jsonb_build_object('fee', 2000, 'wait_hours', 24, 'clock_hours', 24, 'weights', jsonb_build_object('win', 6, 'final', 3, 'semi', 1),
    'lobby', jsonb_build_object('n', (select count(*) from public.pcup_seats s where s.cup = g.id),
      'names', coalesce((select jsonb_agg(p.name order by s.id) from public.pcup_seats s join public.profiles p on p.id = s.user_id where s.cup = g.id), '[]'),
      'starts_at', g.first_at + interval '24 hours'),
    'mine', mine);
end $$;
revoke all on function public.pc_view(uuid) from public, anon, authenticated;

create or replace function public.pc_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login'; end if;
  perform public.pc_tick();
  return public.pc_view(auth.uid());
end $$;
revoke all on function public.pc_state() from public, anon, authenticated;
grant execute on function public.pc_state() to authenticated;

-- Anmelden. Fehler: login, account, done, prize, deck, slot, budget, funds
create or replace function public.pc_join(p_slot int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); bal numeric; cs text[]; c public.pcups; n int;
begin
  if u is null then raise exception 'login'; end if;
  if not public.trade_ok(u) then raise exception 'account'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update; -- serialisiert auch doppelte Anmeldungen
  if exists (select 1 from public.pcup_seats s join public.pcups x on x.id = s.cup where s.user_id = u and x.status <> 'done') then raise exception 'done'; end if;
  if exists (select 1 from public.pcup_seats s where s.user_id = u and not s.paid) then raise exception 'prize'; end if;
  cs := public.fd_deck(u, p_slot);
  if bal is null or bal < 2000 then raise exception 'funds'; end if;
  perform pg_advisory_xact_lock(hashtext('betly-pcup-join'));
  select * into c from public.pcups x where x.status = 'gather' for update;
  if not found then insert into public.pcups default values returning * into c; end if;
  perform public.fd_money(u, -2000);
  insert into public.pcup_seats (cup, user_id, deck) values (c.id, u, cs);
  select count(*) into n from public.pcup_seats s where s.cup = c.id;
  if n >= 8 or (n >= 2 and c.first_at <= now() - interval '24 hours') then perform public.pc_start(c.id); end if;
  return public.pc_view(u);
end $$;
revoke all on function public.pc_join(int) from public, anon, authenticated;
grant execute on function public.pc_join(int) to authenticated;

-- Vor dem Start zurücktreten, Startgeld zurück. Fehler: login, done
create or replace function public.pc_leave() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); cid uuid;
begin
  if u is null then raise exception 'login'; end if;
  perform 1 from public.wallets w where w.user_id = u for update;
  select x.id into cid from public.pcups x where x.status = 'gather' for update;
  if not found then raise exception 'done'; end if;
  delete from public.pcup_seats s where s.cup = cid and s.user_id = u;
  if not found then raise exception 'done'; end if;
  perform public.fd_money(u, 2000);
  if not exists (select 1 from public.pcup_seats s where s.cup = cid) then delete from public.pcups where id = cid; end if;
  return public.pc_view(u);
end $$;
revoke all on function public.pc_leave() from public, anon, authenticated;
grant execute on function public.pc_leave() to authenticated;

-- Die Partie gegen einen Bot beginnen oder fortsetzen. Fehler: login, duel, done
create or replace function public.pc_next() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); c public.pcups; me public.pcup_seats; m public.pcup_matches; o public.pcup_seats; d public.duels;
begin
  if u is null then raise exception 'login'; end if;
  perform 1 from public.wallets w where w.user_id = u for update;
  select * into d from public.duels x where x.user_id = u for update;
  if found and d.status = 'open' then
    if d.kind = 'cup' and d.cup_day is null then return public.duel_state(); end if;
    raise exception 'duel';
  end if;
  select s.* into me from public.pcup_seats s join public.pcups x on x.id = s.cup and x.status = 'playing' where s.user_id = u and s.out_round is null;
  if not found then raise exception 'done'; end if;
  select * into c from public.pcups x where x.id = me.cup;
  select * into m from public.pcup_matches x where x.cup = c.id and x.round = c.round and me.seat in (x.seat_a, x.seat_b) and x.winner is null and x.duel is null;
  if not found then raise exception 'done'; end if;
  select * into o from public.pcup_seats s where s.cup = c.id and s.seat = case when me.seat = m.seat_a then m.seat_b else m.seat_a end;
  if o.level is null then raise exception 'done'; end if;
  insert into public.duels (user_id, stage, loan, deck, hand, bot_deck, bot_hand, kind, slot, field, bot_skill, bot_edge, opp_name, cup_day, cup_round, pcup)
    values (u, null, false, me.deck, me.deck, o.deck, o.deck, 'cup', 0, null, (o.bot ->> 'skill')::int, (o.bot ->> 'edge')::int, o.bot ->> 'name', null, c.round, c.id)
    on conflict (user_id) do update set stage = null, loan = false, deck = excluded.deck, hand = excluded.hand,
      bot_deck = excluded.bot_deck, bot_hand = excluded.bot_hand, kind = 'cup', slot = 0, field = null,
      bot_skill = excluded.bot_skill, bot_edge = excluded.bot_edge, opp_name = excluded.opp_name, cup_day = null, cup_round = excluded.cup_round, pcup = excluded.pcup,
      round = 1, mine = 0, theirs = 0, boost = true, double_me = true, double_bot = true, bot_double = false, margin_me = 0, margin_bot = 0,
      bot_card = null, bot_value = null, status = 'open', last = null, reward = null;
  return public.duel_state();
end $$;
revoke all on function public.pc_next() from public, anon, authenticated;
grant execute on function public.pc_next() to authenticated;

-- Preis oder Rückzahlung abholen, beim ersten Turniersieg mit Bonus (053). Fehler: login, done
create or replace function public.pc_collect() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); s public.pcup_seats;
begin
  if u is null then raise exception 'login'; end if;
  perform 1 from public.wallets w where w.user_id = u for update;
  update public.pcup_seats x set paid = true from public.pcups c
    where c.id = x.cup and c.status = 'done' and x.user_id = u and not x.paid returning x.* into s;
  if not found then raise exception 'done'; end if;
  perform public.fd_money(u, s.prize);
  if s.champion then perform public.cup_first_win(u, null, s.cup); end if;
  return public.pc_view(u);
end $$;
revoke all on function public.pc_collect() from public, anon, authenticated;
grant execute on function public.pc_collect() to authenticated;

do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('betly-player-cups', '*/10 * * * *', 'select public.pc_tick()');
exception when others then
  raise notice 'pg_cron nicht verfügbar, pc_tick läuft bei jedem pc_state mit: %', sqlerrm;
end $$;
