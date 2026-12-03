-- Betly: Schlüssel für die Waffen-Kisten (v3.10.0). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.
-- Erst Kiste wählen, dann Schlüssel kaufen (Preis der Kiste), dann aufschliessen. open_case verbraucht jetzt einen Schlüssel statt Credits.
-- Sperrreihenfolge: Geldbörse, weapon_keys, weapon_pity, weapon_inv.

create table if not exists public.weapon_keys (
  user_id uuid not null references auth.users on delete cascade,
  case_id text not null references public.weapon_cases,
  n int not null default 0 check (n >= 0),
  primary key (user_id, case_id)
);
alter table public.weapon_keys enable row level security;
revoke all on public.weapon_keys from anon, authenticated;
grant select on public.weapon_keys to authenticated;
drop policy if exists weapon_keys_own on public.weapon_keys;
create policy weapon_keys_own on public.weapon_keys for select to authenticated using (user_id = auth.uid());

-- je Kauf eine Zeile, damit dieselbe Anfrage nur einmal bucht; intern
create table if not exists public.weapon_key_buys (
  id bigserial primary key,
  user_id uuid not null references auth.users on delete cascade,
  case_id text not null references public.weapon_cases,
  request_id uuid unique,
  created_at timestamptz not null default now()
);
alter table public.weapon_key_buys enable row level security;
revoke all on public.weapon_key_buys from anon, authenticated;

-- Schlüssel kaufen. Fehler: login, case, funds. Gleiche p_req nochmal: nichts gebucht.
create or replace function public.buy_key(p_case text, p_req uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); cs public.weapon_cases; bal numeric; k int;
begin
  if u is null then raise exception 'login'; end if;
  select * into cs from public.weapon_cases c where c.id = p_case;
  if not found then raise exception 'case'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if not found then raise exception 'login'; end if;
  if p_req is not null and exists (select 1 from public.weapon_key_buys b where b.request_id = p_req and b.user_id = u) then
    return jsonb_build_object('keys', coalesce((select x.n from public.weapon_keys x where x.user_id = u and x.case_id = cs.id), 0), 'balance', bal);
  end if;
  if bal < cs.price then raise exception 'funds'; end if;
  insert into public.weapon_keys (user_id, case_id, n) values (u, cs.id, 1)
    on conflict (user_id, case_id) do update set n = public.weapon_keys.n + 1 returning n into k;
  update public.wallets set balance = wallets.balance - cs.price where user_id = u returning wallets.balance into bal;
  insert into public.weapon_key_buys (user_id, case_id, request_id) values (u, cs.id, p_req);
  insert into public.ledger (user_id, delta, reason) values (u, -cs.price, 'case');
  return jsonb_build_object('keys', k, 'balance', bal);
end $$;
revoke all on function public.buy_key(text, uuid) from public, anon, authenticated;
grant execute on function public.buy_key(text, uuid) to authenticated;

-- Kiste aufschliessen: verbraucht 1 Schlüssel. Fehler: login, case, key, rate. Gleiche p_req nochmal: dasselbe Ergebnis.
create or replace function public.open_case(p_case text, p_req uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid(); cs public.weapon_cases; bal numeric; py public.weapon_pity; pr public.weapon_opens; kn int;
  x float8; acc float8 := 0; t int; k record; pick text; isnew boolean; np int;
begin
  if u is null then raise exception 'login'; end if;
  select * into cs from public.weapon_cases c where c.id = p_case;
  if not found then raise exception 'case'; end if;
  select w.balance into bal from public.wallets w where w.user_id = u for update;
  if not found then raise exception 'login'; end if;
  if p_req is not null then
    select * into pr from public.weapon_opens o where o.request_id = p_req and o.user_id = u;
    if found then
      return jsonb_build_object('weapon', pr.weapon_id, 'rarity', (select w.rarity from public.weapons w where w.id = pr.weapon_id),
        'new', pr.is_new, 'balance', pr.balance,
        'keys', coalesce((select y.n from public.weapon_keys y where y.user_id = u and y.case_id = cs.id), 0));
    end if;
  end if;
  if (select count(*) from public.weapon_opens o where o.user_id = u and o.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'rate';
  end if;
  select y.n into kn from public.weapon_keys y where y.user_id = u and y.case_id = cs.id for update;
  if coalesce(kn, 0) < 1 then raise exception 'key'; end if;
  update public.weapon_keys set n = n - 1 where user_id = u and case_id = cs.id;
  insert into public.weapon_pity (user_id, case_id) values (u, cs.id) on conflict do nothing;
  select * into py from public.weapon_pity y where y.user_id = u and y.case_id = cs.id for update;
  x := public.card_rnd();
  for k in select e.key, e.value::float8 as share from jsonb_each_text(cs.odds) e order by e.key loop
    acc := acc + k.share; t := k.key::int;
    exit when x < acc;
  end loop;
  if py.n >= 30 and t < 3 then t := case when public.card_rnd() < 0.75 then 3 else 4 end; end if;
  select w.id into pick from public.weapons w where w."set" = cs.id and w.rarity = t
    order by w.sort offset floor(public.card_rnd() * (select count(*) from public.weapons z where z."set" = cs.id and z.rarity = t))::int limit 1;
  np := case when t >= 3 then 0 else py.n + 1 end;
  update public.weapon_pity set n = np where user_id = u and case_id = cs.id;
  select not exists (select 1 from public.weapon_inv v where v.user_id = u and v.weapon_id = pick and v.qty > 0) into isnew;
  insert into public.weapon_inv (user_id, weapon_id, qty) values (u, pick, 1)
    on conflict (user_id, weapon_id) do update set qty = public.weapon_inv.qty + 1;
  insert into public.weapon_opens (user_id, case_id, weapon_id, request_id, is_new, balance) values (u, cs.id, pick, p_req, isnew, bal);
  return jsonb_build_object('weapon', pick, 'rarity', t, 'new', isnew, 'balance', bal, 'keys', kn - 1);
end $$;
revoke all on function public.open_case(text, uuid) from public, anon, authenticated;
grant execute on function public.open_case(text, uuid) to authenticated;
