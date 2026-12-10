-- Betly 049: Tagesaufgaben geben nur noch Credits (500 bis 2 500). Wer alle 3 des Tages abgeholt hat, holt einmal pro Tag
-- den Bonus: 1 Energie und 1 Tauschmarke (voll = 2 500 Credits pro überzähligem Teil). Der Bonus steht als quest = 'bonus' in quest_claims.
-- Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Sperrreihenfolge: dust (card_refill), quest_claims, wallets.

create or replace function public.quest_credits(q text) returns int
language sql immutable security definer set search_path = '' as $$
  select case q when 'pack' then 1000 when 'games3' then 1000 when 'stake5k' then 1500 when 'win2k' then 2500
    when 'bonus3' then 500 when 'run' then 2500 when 'pick' then 500 else 0 end
$$;
revoke all on function public.quest_credits(text) from public, anon, authenticated;

-- Aufgabe: nur Credits, keine Energie und keine Marke mehr
create or replace function public.claim_quest(p_quest text) returns table (energy int, tokens int, dust int, pity int, next_refill timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); today date := public.card_day(); bal numeric; add numeric; cr numeric;
begin
  if u is null then raise exception 'login'; end if;
  perform public.card_refill(u);
  if not exists (select 1 from public.quests_for(today) f where f.quest = p_quest) then raise exception 'quest'; end if;
  if exists (select 1 from public.quest_claims c where c.user_id = u and c.day = today and c.quest = p_quest) then raise exception 'claimed'; end if;
  if public.quest_progress(u, today, p_quest) < public.quest_goal(p_quest) then raise exception 'progress'; end if;
  insert into public.quest_claims (user_id, day, quest) values (u, today, p_quest);
  cr := public.quest_credits(p_quest);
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

-- Bonus-Status: ready = alle 3 abgeholt, claimed = Bonus abgeholt
create or replace function public.my_quest_bonus() returns table (ready boolean, claimed boolean)
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); today date := public.card_day();
begin
  if u is null then raise exception 'login'; end if;
  return query select
    (select count(*) from public.quest_claims c join public.quests_for(today) f on f.quest = c.quest where c.user_id = u and c.day = today) >= 3,
    exists (select 1 from public.quest_claims c where c.user_id = u and c.day = today and c.quest = 'bonus');
end $$;
revoke all on function public.my_quest_bonus() from public, anon, authenticated;
grant execute on function public.my_quest_bonus() to authenticated;

create or replace function public.claim_quest_bonus() returns table (energy int, tokens int, dust int, pity int, next_refill timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); today date := public.card_day(); d public.dust; bal numeric; add numeric; cr numeric := 0; en int; tk int;
begin
  if u is null then raise exception 'login'; end if;
  d := public.card_refill(u); -- sperrt dust und serialisiert gleichzeitige Aufrufe
  if exists (select 1 from public.quest_claims c where c.user_id = u and c.day = today and c.quest = 'bonus') then raise exception 'claimed'; end if;
  if (select count(*) from public.quest_claims c join public.quests_for(today) f on f.quest = c.quest where c.user_id = u and c.day = today) < 3 then raise exception 'notyet'; end if;
  insert into public.quest_claims (user_id, day, quest) values (u, today, 'bonus');
  en := d.energy; tk := d.tokens;
  if en >= 4 then cr := cr + 2500; else en := en + 1; end if;
  if tk >= 3 then cr := cr + 2500; else tk := tk + 1; end if;
  update public.dust set energy = en, tokens = tk where user_id = u;
  if cr > 0 then
    select w.balance into bal from public.wallets w where w.user_id = u for update;
    if found then
      add := greatest(0, least(cr, 100000000 - bal));
      update public.wallets set balance = balance + add where user_id = u;
      if add > 0 then insert into public.ledger (user_id, delta, reason) values (u, add, 'reward'); end if;
    end if;
  end if;
  return query select * from public.my_supplies();
end $$;
revoke all on function public.claim_quest_bonus() from public, anon, authenticated;
grant execute on function public.claim_quest_bonus() to authenticated;
