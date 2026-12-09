-- Betly 044 (v3.42.0): Ein Wonder Pick mit einer Gold-Karte kostet 4 Energie (Holo oder schlechter 1, Full-Art 2). Mehrfach ausführen schadet nicht.
create or replace function public.lucky_cost(cs text[]) returns int
language sql stable security definer set search_path = '' as $$
  select case when max(c.rarity) = 4 then 4 else greatest(1, coalesce(max(c.rarity), 0) - 1) end
  from public.cards c, unnest(cs) x(id) where c.id = x.id
$$;
revoke all on function public.lucky_cost(text[]) from public, anon, authenticated;
