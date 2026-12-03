-- Betly: Wonder Pick kostet je nach bester Karte im Angebot (v3.20.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Kosten: Holo oder schlechter 1 Energie, Full-Art 2, Gold 3. Sonst wie 015.

create or replace function public.lucky_cost(cs text[]) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(1, least(3, coalesce(max(c.rarity), 0) - 1)) from public.cards c where c.id = any(cs)
$$;
revoke all on function public.lucky_cost(text[]) from public, anon, authenticated;

-- Griff. Fehler: login, energy, offer.
create or replace function public.lucky_pick(p_id uuid, p_req uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); d public.dust; l public.lucky_picks; prev jsonb; s int; pick text; isnew boolean; out jsonb; k int;
begin
  if u is null then raise exception 'login'; end if;
  d := public.card_refill(u);
  if p_req is not null then
    select x.res into prev from public.lucky_picks x where x.request_id = p_req and x.user_id = u;
    if found then return prev; end if;
  end if;
  select * into l from public.lucky_picks x where x.id = p_id and x.user_id = u and x.picked is null and x.day = public.card_day() for update;
  if not found then raise exception 'offer'; end if;
  k := public.lucky_cost(l.cards);
  if d.energy < k then raise exception 'energy'; end if;
  s := 1 + floor(public.card_rnd() * 5)::int;
  pick := l.cards[s];
  isnew := not exists (select 1 from public.inventory v where v.user_id = u and v.card_id = pick and v.qty > 0);
  insert into public.inventory (user_id, card_id, qty) values (u, pick, 1)
    on conflict (user_id, card_id) do update set qty = public.inventory.qty + 1;
  update public.dust set energy = energy - k where user_id = u returning * into d;
  out := jsonb_build_object('card', pick, 'slot', s, 'new', isnew, 'energy', d.energy, 'cost', k);
  update public.lucky_picks set picked = pick, picked_at = now(), request_id = p_req, res = out where id = l.id;
  return out;
end $$;
revoke all on function public.lucky_pick(uuid, uuid) from public, anon, authenticated;
grant execute on function public.lucky_pick(uuid, uuid) to authenticated;
