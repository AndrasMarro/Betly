-- 048: Ein laufendes Bot-Duell verlassen (Aufgabe). Fehler: login, duel
-- Kampagne: verloren, Deck ruht 15 Minuten, keine Belohnung. Turnier: ausgeschieden, Preis der erreichten Runde (cup_finish, 046).
create or replace function public.duel_leave() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); d public.duels; bal numeric;
begin
  if u is null then raise exception 'login'; end if;
  -- Sperren wie in duel_play: zuerst die Geldbörse, dann das Duell
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  select * into d from public.duels x where x.user_id = u for update;
  if not found or d.status <> 'open' then raise exception 'duel'; end if;
  update public.duels set status = 'lost' where user_id = u;
  if d.kind = 'cup' then
    perform public.cup_finish(u, d.cup_day, false);
  elsif d.slot > 0 then
    update public.duel_decks set rest_until = now() + interval '15 minutes' where user_id = u and slot = d.slot;
  end if;
  return public.duel_state();
end $$;
revoke all on function public.duel_leave() from public, anon, authenticated;
grant execute on function public.duel_leave() to authenticated;
