-- Betly: Erfolge für Mehrspieler-Partien (v3.19.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Jass, Durak und Minesweeper-Duelle buchen den Einsatz beim Start und zahlen dem Sieger am Ende aus: Siege lassen sich aus dem ledger ablesen.
-- Neu: Art 'wins' (Anzahl gewonnener Partien). Durak: wer nicht der Durak ist, bekommt bei 3-4 Spielern weniger als das 1,5-fache, dort zählt jede Auszahlung über dem Einsatz.

alter table public.achievements drop constraint if exists achievements_kind_check;
alter table public.achievements add constraint achievements_kind_check check (kind in ('rounds', 'streak', 'wins', 'score'));

create or replace function public.ach_progress(u uuid, a public.achievements) returns int
language plpgsql stable security definer set search_path = '' as $$
declare n int; f numeric := case when a.game = 'durak' then 1.01 else 1.5 end;
begin
  if a.kind = 'rounds' then
    select count(*) into n from public.ledger l where l.user_id = u and l.game = a.game and l.reason = 'stake';
  elsif a.kind in ('streak', 'wins') then
    with w as (
      select x.g, sum(case when x.reason = 'payout' then x.delta else 0 end) >= f * sum(case when x.reason = 'stake' then -x.delta else 0 end) as won
      from (select l.reason, l.delta, sum((l.reason = 'stake')::int) over (order by l.id) g
            from public.ledger l where l.user_id = u and l.game = a.game and l.reason in ('stake', 'payout')) x
      where x.g > 0 group by x.g
    )
    select case when a.kind = 'wins' then (select count(*) from w where w.won)
      else (select coalesce(max(c), 0) from (select count(*) c from (select w.won, w.g - row_number() over (partition by w.won order by w.g) grp from w) r where r.won group by r.grp) s) end
    into n;
  else
    select coalesce(bs.score, 0) into n from public.best_scores bs where bs.board = a.board and bs.period = 'all' and bs.user_id = u;
    n := coalesce(n, 0);
  end if;
  return n;
end $$;
revoke all on function public.ach_progress(uuid, public.achievements) from public, anon, authenticated;

-- Siege in Folge und Siege gesamt
insert into public.achievements (id, game, kind, goal, tier, reward, name_de, name_en, sort)
select g.id || '-' || t.kind || '-' || t.goal, g.id, t.kind, t.goal, t.tier, t.reward, t.de, t.en, t.sort
from public.games g, (values
  ('streak', 2, 1, 30, 'Glückssträhne', 'Lucky Streak', 11), ('streak', 3, 2, 80, 'Siegesserie', 'Hot Streak', 12),
  ('wins', 5, 1, 20, 'Siegertyp', 'Winner', 15), ('wins', 25, 2, 60, 'Champion', 'Champion', 16)
) t (kind, goal, tier, reward, de, en, sort)
where g.id in ('jass', 'durak')
on conflict (id) do update set game = excluded.game, kind = excluded.kind, goal = excluded.goal, tier = excluded.tier,
  reward = excluded.reward, name_de = excluded.name_de, name_en = excluded.name_en, sort = excluded.sort;

insert into public.achievements (id, game, kind, goal, tier, reward, name_de, name_en, sort)
select 'minesweeper-wins-' || t.goal, 'minesweeper', 'wins', t.goal, t.tier, t.reward, t.de, t.en, t.sort
from (values (3, 1, 20, 'Siegertyp', 'Winner', 15), (10, 2, 60, 'Champion', 'Champion', 16)) t (goal, tier, reward, de, en, sort)
where exists (select 1 from public.games g where g.id = 'minesweeper')
on conflict (id) do update set game = excluded.game, kind = excluded.kind, goal = excluded.goal, tier = excluded.tier,
  reward = excluded.reward, name_de = excluded.name_de, name_en = excluded.name_en, sort = excluded.sort;
