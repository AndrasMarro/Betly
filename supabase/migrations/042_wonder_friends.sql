-- Betly 042 (v3.40.0): Wonder Pick mit 5 Angeboten am Tag statt 4, dazu ein Freundes-Angebot. Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Freundes-Angebot (n = 6): die 5 Karten des letzten Packs, das ein Freund in den letzten 24 Stunden geöffnet hat. Höchstens eins pro Tag;
-- es entsteht beim ersten Abruf, sobald ein Freund ein Pack geöffnet hat. Kosten und Griff wie bei den eigenen Angeboten (022).

alter table public.lucky_picks add column if not exists src uuid references auth.users on delete set null;
alter table public.lucky_picks add column if not exists src_open uuid;

drop function if exists public.my_lucky();
create function public.my_lucky() returns table (id uuid, n smallint, cards text[], picked text, slot int, picked_at timestamptz, day date, src_name text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := auth.uid(); d public.dust; today date := public.card_day(); i int; o record;
begin
  if u is null then raise exception 'login'; end if;
  d := public.card_refill(u);
  for i in 1 .. 5 loop perform public.lucky_make(u, today, i); end loop;
  if not exists (select 1 from public.lucky_picks x where x.user_id = u and x.day = today and x.n = 6) then
    select p.id, p.user_id, p.cards -> 'cards' as cs into o from public.pack_opens p
      where p.user_id <> u and p.created_at > now() - interval '24 hours' and jsonb_array_length(p.cards -> 'cards') = 5
        and exists (select 1 from public.friends f where f.accepted and ((f.from_id = u and f.to_id = p.user_id) or (f.from_id = p.user_id and f.to_id = u)))
      order by p.created_at desc limit 1;
    if found then
      insert into public.lucky_picks (user_id, cards, day, n, src, src_open)
        values (u, array(select jsonb_array_elements_text(o.cs)), today, 6, o.user_id, o.id) on conflict (user_id, day, n) do nothing;
    end if;
  end if;
  return query select x.id, x.n, x.cards, x.picked, (x.res ->> 'slot')::int, x.picked_at, x.day, p.name
    from public.lucky_picks x left join public.profiles p on p.id = x.src where x.user_id = u and x.day = today order by x.n;
end $$;
revoke all on function public.my_lucky() from public, anon, authenticated;
grant execute on function public.my_lucky() to authenticated;
