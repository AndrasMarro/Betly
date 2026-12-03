-- Betly: Erfolge (v3.18.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Fortschritt wird nur aus Serverdaten berechnet (ledger, best_scores), Belohnung in Splittern (public.dust) und nur einmal pro Erfolg.
-- Sperrreihenfolge in claim_achievement: achievement_claims (Primärschlüssel), dann dust.

create table if not exists public.achievements (
  id text primary key,
  game text not null,
  kind text check (kind in ('rounds', 'streak', 'score')),
  board text,
  goal int not null,
  tier smallint not null check (tier between 1 and 3),
  reward int not null,
  name_de text not null,
  name_en text not null,
  sort int
);
alter table public.achievements enable row level security;
drop policy if exists "read achievements" on public.achievements;
create policy "read achievements" on public.achievements for select to anon, authenticated using (true);
revoke all on public.achievements from anon, authenticated;
grant select on public.achievements to anon, authenticated;

create table if not exists public.achievement_claims (
  user_id uuid not null references auth.users on delete cascade,
  id text not null references public.achievements,
  claimed_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.achievement_claims enable row level security;
revoke all on public.achievement_claims from anon, authenticated;

create index if not exists ledger_user_game on public.ledger (user_id, game, id);

-- ================= Daten =================
-- Runden: jedes Spiel mit Einsatz (Lotto bucht keine Einsätze)
insert into public.achievements (id, game, kind, goal, tier, reward, name_de, name_en, sort)
select g.id || '-rounds-' || t.tier, g.id, 'rounds', t.goal, t.tier, t.reward, t.de, t.en, t.tier
from public.games g, (values (1, 10, 15, 'Stammgast', 'Regular'), (2, 100, 50, 'Dauergast', 'Fixture'), (3, 1000, 120, 'Urgestein', 'Old Hand')) t (tier, goal, reward, de, en)
where g.id <> 'lotto'
on conflict (id) do update set game = excluded.game, kind = excluded.kind, board = excluded.board, goal = excluded.goal, tier = excluded.tier,
  reward = excluded.reward, name_de = excluded.name_de, name_en = excluded.name_en, sort = excluded.sort;

delete from public.achievements a where a.id like 'blackjack-streak-%' and not exists (select 1 from public.achievement_claims c where c.id = a.id);
-- Serien: Spiele mit Einsatz pro Hand oder Runde. Ohne Blackjack: Verdoppeln/Teilen bucht einen zweiten Einsatz und würde die Serie brechen.
insert into public.achievements (id, game, kind, goal, tier, reward, name_de, name_en, sort)
select g.id || '-streak-' || t.goal, g.id, 'streak', t.goal, t.tier, t.reward, t.de, t.en, 10 + t.tier
from public.games g, (values (1, 3, 30, 'Glückssträhne', 'Lucky Streak'), (2, 5, 80, 'Siegesserie', 'Hot Streak')) t (tier, goal, reward, de, en)
where g.id in ('roulette', 'baccarat', 'threecard', 'slots', 'holdem', 'coinflip', 'hilo', 'dice', 'plinko', 'wheel', 'keno',
  'mines', 'tower', 'cups', 'scratch', 'balloon', 'rocket', 'hop', 'derby')
on conflict (id) do update set game = excluded.game, kind = excluded.kind, board = excluded.board, goal = excluded.goal, tier = excluded.tier,
  reward = excluded.reward, name_de = excluded.name_de, name_en = excluded.name_en, sort = excluded.sort;

-- Bretter: desc = Wert mindestens goal, asc (Zeit, Züge, Versuche) = Wert höchstens goal
insert into public.achievements (id, game, kind, board, goal, tier, reward, name_de, name_en, sort)
select s.board || '-score-' || s.tier, s.game, 'score', s.board, s.goal, s.tier, (array[80, 200, 500])[s.tier],
  (array['Aufsteiger', 'Könner', 'Meister'])[s.tier], (array['Climber', 'Ace', 'Master'])[s.tier], 20 + n.board_no * 3 + s.tier
from (values
  ('tetris', 'tetris', 1, 2000), ('tetris', 'tetris', 2, 10000), ('tetris', 'tetris', 3, 40000),
  ('g2048', 'g2048', 1, 3000), ('g2048', 'g2048', 2, 10000), ('g2048', 'g2048', 3, 30000),
  ('snake', 'snake', 1, 100), ('snake', 'snake', 2, 300), ('snake', 'snake', 3, 700),
  ('crossy', 'crossy', 1, 20), ('crossy', 'crossy', 2, 50), ('crossy', 'crossy', 3, 125),
  ('ms-medium', 'minesweeper', 1, 240), ('ms-medium', 'minesweeper', 2, 150), ('ms-medium', 'minesweeper', 3, 90),
  ('memory-16-normal', 'memory', 1, 30), ('memory-16-normal', 'memory', 2, 20), ('memory-16-normal', 'memory', 3, 14),
  ('words-daily', 'words', 1, 5), ('words-daily', 'words', 2, 4), ('words-daily', 'words', 3, 3),
  ('tanks-campaign', 'tanks', 1, 5), ('tanks-campaign', 'tanks', 2, 15), ('tanks-campaign', 'tanks', 3, 30),
  ('tanks-rush', 'tanks', 1, 5), ('tanks-rush', 'tanks', 2, 12), ('tanks-rush', 'tanks', 3, 25)
) s (board, game, tier, goal)
join (values ('tetris', 0), ('g2048', 1), ('snake', 2), ('crossy', 3), ('ms-medium', 4), ('memory-16-normal', 5), ('words-daily', 6), ('tanks-campaign', 7), ('tanks-rush', 8)) n (board, board_no) on n.board = s.board
on conflict (id) do update set game = excluded.game, kind = excluded.kind, board = excluded.board, goal = excluded.goal, tier = excluded.tier,
  reward = excluded.reward, name_de = excluded.name_de, name_en = excluded.name_en, sort = excluded.sort;

-- ================= Funktionen =================
-- Fortschritt eines Erfolgs (intern, aus Serverdaten). Score: bester verifizierter Wert, 0 = noch keiner.
create or replace function public.ach_progress(u uuid, a public.achievements) returns int
language plpgsql stable security definer set search_path = '' as $$
declare n int;
begin
  if a.kind = 'rounds' then
    select count(*) into n from public.ledger l where l.user_id = u and l.game = a.game and l.reason = 'stake';
  elsif a.kind = 'streak' then
    select coalesce(max(c), 0) into n from (
      select count(*) c from (
        select w.g, w.won, w.g - row_number() over (partition by w.won order by w.g) as grp from (
          select x.g, sum(case when x.reason = 'payout' then x.delta else 0 end) >= 1.5 * sum(case when x.reason = 'stake' then -x.delta else 0 end) as won
          from (select l.reason, l.delta, sum((l.reason = 'stake')::int) over (order by l.id) g
                from public.ledger l where l.user_id = u and l.game = a.game and l.reason in ('stake', 'payout')) x
          where x.g > 0 group by x.g
        ) w
      ) r where r.won group by r.grp
    ) s;
  else
    select coalesce(bs.score, 0) into n from public.best_scores bs where bs.board = a.board and bs.period = 'all' and bs.user_id = u;
    n := coalesce(n, 0);
  end if;
  return n;
end $$;
revoke all on function public.ach_progress(uuid, public.achievements) from public, anon, authenticated;

create or replace function public.ach_done(a public.achievements, p int) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when a.kind <> 'score' then p >= a.goal
    when (select b.sort from public.boards b where b.id = a.board) = 'asc' then p > 0 and p <= a.goal
    else p >= a.goal end
$$;
revoke all on function public.ach_done(public.achievements, int) from public, anon, authenticated;

create or replace function public.my_achievements()
returns table (id text, game text, kind text, board text, tier smallint, goal int, progress int, done boolean, claimed boolean, reward int, name_de text, name_en text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'login'; end if;
  return query
    select a.id, a.game, a.kind, a.board, a.tier, a.goal, p.n, public.ach_done(a, p.n),
      exists (select 1 from public.achievement_claims c where c.user_id = u and c.id = a.id), a.reward, a.name_de, a.name_en
    from public.achievements a cross join lateral (select public.ach_progress(u, a) as n) p
    order by a.game, a.sort, a.id;
end $$;
revoke all on function public.my_achievements() from public, anon, authenticated;
grant execute on function public.my_achievements() to authenticated;

-- Abholen. Fehler: login, id, notyet, claimed. Der Primärschlüssel lässt nur einen von zwei gleichzeitigen Aufrufen durch.
create or replace function public.claim_achievement(p_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); a public.achievements; sh int;
begin
  if u is null then raise exception 'login'; end if;
  select * into a from public.achievements x where x.id = p_id;
  if not found then raise exception 'id'; end if;
  if not public.ach_done(a, public.ach_progress(u, a)) then raise exception 'notyet'; end if;
  insert into public.achievement_claims (user_id, id) values (u, a.id) on conflict do nothing;
  if not found then raise exception 'claimed'; end if;
  insert into public.dust (user_id, amount) values (u, a.reward)
    on conflict (user_id) do update set amount = public.dust.amount + a.reward returning amount into sh;
  return jsonb_build_object('id', a.id, 'reward', a.reward, 'shards', sh);
end $$;
revoke all on function public.claim_achievement(text) from public, anon, authenticated;
grant execute on function public.claim_achievement(text) to authenticated;
