-- Betly 037 (v3.36.0): Tagesbonus in drei festen Stufen statt gleitend: unter 50 000 Guthaben 8 %, unter 250 000 5 %, darüber 3 %.
-- Gezählt werden höchstens 100 000 Reingewinn pro Spiel und Tag, damit ein Riesengewinn den Bonus nicht sprengt.
-- Gleiche Stufen wie dailyPct() in src/lib/daily.ts. Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.

create or replace function public.daily_bonus(net numeric, bal numeric) returns numeric
language sql immutable security definer set search_path = '' as $$
  select greatest(0, floor(least(net, 100000) * case when greatest(bal, net) < 50000 then 0.08 when greatest(bal, net) < 250000 then 0.05 else 0.03 end))
$$;
revoke all on function public.daily_bonus(numeric, numeric) from public, anon, authenticated;
