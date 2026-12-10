-- Betly 055: Spezial-Erfolge für Casino und Party, gekoppelt an die gebuchte Runde. Im SQL Editor einfügen und «Run» drücken (nach 054). Mehrfach ausführen schadet nicht.
-- Der Browser meldet den Erfolg mit Einzelheiten (Karten, Einsätze …). Er zählt nur, wenn im Kassenbuch (ledger) die passende Runde gerade gebucht ist und die Angaben
-- nach den Spielregeln genau diesen Einsatz und diese Auszahlung ergeben. Das ist keine Fälschungssicherheit: die Runde selbst rechnet weiterhin der Browser,
-- also gleiche Sicherheit wie bei den Erfolgen über Gewinnhöhe und Siege (020, 029). record_feat bleibt gesperrt.
-- Wird 032 erneut ausgeführt, danach auch 055 erneut ausführen (032 schaltet diese Erfolge aus).

update public.achievements set enabled = true where id in ('roulette-feat-zero', 'blackjack-feat-natural', 'blackjack-feat-double', 'blackjack-feat-charlie', 'holdem-feat-monster',
  'jass-feat-stoeck', 'jass-feat-match', 'durak-feat-clean', 'durak-feat-dump', 'words-feat-octo', 'ships-feat-flawless', 'slf-feat-perfect', 'doodle-feat-artist', 'tetris-feat-versus');

-- Auszahlung der eben gebuchten Runde (letzte Auszahlung des Spiels, höchstens 5 Minuten alt), wenn die Einsätze direkt davor zusammen p_stake ergeben; sonst null.
create or replace function public.feat_paid(u uuid, p_game text, p_stake numeric) returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare p public.ledger; prev bigint;
begin
  select * into p from public.ledger l where l.user_id = u and l.game = p_game and l.reason = 'payout' and l.created_at > now() - interval '5 minutes' order by l.id desc limit 1;
  if not found or p_stake is null or p_stake <= 0 then return null; end if;
  select max(l.id) into prev from public.ledger l where l.user_id = u and l.game = p_game and l.reason = 'payout' and l.id < p.id and l.created_at > now() - interval '12 hours';
  if exists (select 1 from (select sum(-l.delta) over (order by l.id desc) s from public.ledger l
      where l.user_id = u and l.game = p_game and l.reason = 'stake' and l.id < p.id and l.id > coalesce(prev, 0) and l.created_at > now() - interval '12 hours') x where x.s = round(p_stake, 2)) then
    return p.delta;
  end if;
  return null;
end $$;
revoke all on function public.feat_paid(uuid, text, numeric) from public, anon, authenticated;

-- Läuft gerade eine Runde mit Einsatz (oder wurde sie vor höchstens 5 Minuten ausbezahlt)?
create or replace function public.feat_table(u uuid, p_game text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select not exists (select 1 from public.ledger p where p.user_id = u and p.game = p_game and p.reason = 'payout' and p.id > s.id and p.created_at < now() - interval '5 minutes')
    from public.ledger s join public.games g on g.id = p_game
    where s.user_id = u and s.game = p_game and s.reason = 'stake' and s.created_at > now() - g.timeout order by s.id desc limit 1), false)
$$;
revoke all on function public.feat_table(uuid, text) from public, anon, authenticated;

-- Karten als [[a, b], …]: p_min bis p_max Stück, alle verschieden, a und b in den Grenzen?
create or replace function public.feat_cards(p jsonb, p_min int, p_max int, a0 int, a1 int, b0 int, b1 int) returns boolean
language sql immutable security definer set search_path = '' as $$
  select coalesce(count(*) between p_min and p_max and count(distinct c) = count(*) and bool_and((c ->> 0)::int between a0 and a1 and (c ->> 1)::int between b0 and b1 and jsonb_array_length(c) = 2), false)
  from jsonb_array_elements(p) c
$$;
revoke all on function public.feat_cards(jsonb, int, int, int, int, int, int) from public, anon, authenticated;

-- Blackjack-Summe einer Hand aus Rängen 1 (Ass) bis 13, wie total() in src/games/blackjack.ts
create or replace function public.feat_bj(p jsonb) returns int
language sql immutable security definer set search_path = '' as $$
  select case when bool_or(r not between 1 and 13) then null when bool_or(r = 1) and sum(least(r, 10)) <= 11 then sum(least(r, 10)) + 10 else sum(least(r, 10)) end::int
  from (select x::int r from jsonb_array_elements_text(p) x) y
$$;
revoke all on function public.feat_bj(jsonb) from public, anon, authenticated;

-- Spezial-Erfolg melden: true = zählt (oder zählte schon), false = keine passende Runde oder Angaben falsch. Fehler: login
create or replace function public.report_feat(p_id text, p jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); s numeric; b numeric; paid numeric; want numeric := 0; tot numeric := 0; ok boolean := false; hit boolean := false;
  x jsonb; y jsonb; v int; d int; dbj boolean; pays numeric; pay numeric; n int; m int; lead int; win int; best int; pw int; i int;
begin
  if u is null then raise exception 'login'; end if;
  if not exists (select 1 from public.achievements a where a.id = p_id and a.kind = 'feat' and a.enabled) then return false; end if;
  if exists (select 1 from public.achievement_feats f where f.user_id = u and f.id = p_id) then return true; end if;
  if p is null or jsonb_typeof(p) <> 'object' or length(p::text) > 8000 then return false; end if;
  s := (p ->> 's')::numeric; b := (p ->> 'b')::numeric; -- Einsatz und Auszahlung der Runde

  if p_id = 'roulette-feat-zero' then
    -- z: alle Einsätze [[Zahlen], Betrag], half: La Partage. Gerechnet wird mit der Null, wie payout() in src/games/roulette.ts.
    for x in select * from jsonb_array_elements(p -> 'z') loop
      pay := (x ->> 1)::numeric; n := jsonb_array_length(x -> 0);
      if pay is null or pay <= 0 or n not in (1, 2, 3, 4, 6, 12, 18) then return false; end if;
      tot := tot + pay;
      if (x -> 0) @> '0' then
        if not (x -> 0 in ('[0]', '[0,1]', '[0,2]', '[0,3]', '[0,1,2]', '[0,2,3]', '[0,1,2,3]')) then return false; end if;
        want := want + pay * 36 / n; hit := true;
      elsif n = 18 and (p ->> 'half')::boolean then want := want + pay / 2; end if;
    end loop;
    paid := public.feat_paid(u, 'roulette', s);
    ok := hit and abs(tot - s) < 0.01 and abs(want - b) < 0.011 and paid = round(b, 2);

  elsif p_id in ('blackjack-feat-natural', 'blackjack-feat-double', 'blackjack-feat-charlie') then
    -- h: Hände {c: Ränge, bet, d: verdoppelt, sp: geteilt, su: aufgegeben}, dealer: Ränge, ins: Versicherung, bj: Blackjack-Quote. Wie settle() in src/games/blackjack.ts.
    pays := (p ->> 'bj')::numeric; d := public.feat_bj(p -> 'dealer'); dbj := d = 21 and jsonb_array_length(p -> 'dealer') = 2;
    if d is null or pays is null or pays not in (1, 1.2, 1.5) or jsonb_array_length(p -> 'h') not between 1 and 20 or coalesce((p ->> 'ins')::numeric, 0) < 0 then return false; end if;
    tot := coalesce((p ->> 'ins')::numeric, 0); want := case when dbj then 3 * tot else 0 end;
    for x in select * from jsonb_array_elements(p -> 'h') loop
      pay := (x ->> 'bet')::numeric; v := public.feat_bj(x -> 'c'); n := jsonb_array_length(x -> 'c');
      if pay is null or pay <= 0 or v is null or n < 2 then return false; end if;
      tot := tot + pay;
      if coalesce((x ->> 'su')::boolean, false) then want := want + pay / 2; continue; end if;
      if v > 21 then continue; end if;
      if v = 21 and n = 2 and not coalesce((x ->> 'sp')::boolean, false) then
        want := want + case when dbj then pay else pay * (1 + pays) end;
        hit := hit or (p_id = 'blackjack-feat-natural' and not dbj);
      elsif dbj then continue;
      elsif d > 21 or v > d then
        want := want + 2 * pay;
        hit := hit or (p_id = 'blackjack-feat-double' and coalesce((x ->> 'd')::boolean, false) and n = 3) or (p_id = 'blackjack-feat-charlie' and n >= 5);
      elsif v = d then want := want + pay; hit := hit or (p_id = 'blackjack-feat-charlie' and n >= 5); end if;
    end loop;
    paid := public.feat_paid(u, 'blackjack', s);
    ok := hit and abs(tot - s) < 0.01 and abs(want - b) < 0.011 and paid = round(b, 2);

  elsif p_id = 'holdem-feat-monster' then
    -- c: eigene 2 und offene 3-5 Karten [Rang 1-13, Farbe 0-3]: Vierling oder Straight Flush
    ok := public.feat_cards(p -> 'c', 5, 7, 1, 13, 0, 3) and public.feat_table(u, 'holdem') and (
      exists (select 1 from jsonb_array_elements(p -> 'c') c group by c ->> 0 having count(*) = 4)
      or exists (select 1 from generate_series(1, 10) lo, generate_series(0, 3) f
        where (select count(*) from jsonb_array_elements(p -> 'c') c where (c ->> 1)::int = f and ((c ->> 0)::int between lo and lo + 4 or (lo = 10 and (c ->> 0)::int = 1))) = 5));

  elsif p_id = 'jass-feat-stoeck' then
    -- m: Trumpf 0-3, h: die eigenen neun Karten [Farbe, Rang]
    m := (p ->> 'm')::int;
    ok := m between 0 and 3 and public.feat_cards(p -> 'h', 9, 9, 0, 3, 6, 14) and (p -> 'h') @> jsonb_build_array(jsonb_build_array(m, 12)) and (p -> 'h') @> jsonb_build_array(jsonb_build_array(m, 13))
      and public.feat_table(u, 'jass');

  elsif p_id = 'jass-feat-match' then
    -- m: 0-3, 4 = Obenabe, 5 = Undenufe; me: Platz; t: neun Stiche zu vier Karten [Platz, Farbe, Rang]. Alle Stiche gehen an das eigene Team (wie trickWinner() in src/games/jass.ts).
    m := (p ->> 'm')::int;
    if m is null or m not between 0 and 5 or coalesce((p ->> 'me')::int, -1) not between 0 and 3 or jsonb_array_length(p -> 't') <> 9 then return false; end if;
    if not public.feat_cards((select jsonb_agg(jsonb_build_array(c -> 1, c -> 2)) from jsonb_array_elements(p -> 't') t, jsonb_array_elements(t) c), 36, 36, 0, 3, 6, 14) then return false; end if;
    win := null;
    for x in select * from jsonb_array_elements(p -> 't') loop
      if jsonb_array_length(x) <> 4 then return false; end if;
      best := -1; lead := (x -> 0 ->> 1)::int; n := (x -> 0 ->> 0)::int; i := 0;
      if win is not null and n is distinct from win then return false; end if; -- der Gewinner des letzten Stichs spielt aus
      for y in select * from jsonb_array_elements(x) loop
        if (y ->> 0)::int is distinct from (n + i) % 4 then return false; end if;
        v := (y ->> 2)::int;
        pw := case when (y ->> 1)::int = m then 100 + array_position(array[6, 7, 8, 10, 12, 13, 14, 9, 11], v) when (y ->> 1)::int <> lead then -1 when m = 5 then 20 - v else v end;
        if pw > best then best := pw; win := (n + i) % 4; end if;
        i := i + 1;
      end loop;
      if win % 2 <> (p ->> 'me')::int % 2 then return false; end if;
    end loop;
    ok := public.feat_table(u, 'jass');

  elsif p_id = 'durak-feat-clean' then
    -- n: Anzahl Spieler. Auszahlung wie payout() in src/games/durak.ts (weniger, wenn das Gewinnfenster der Stunde voll ist)
    n := (p ->> 'n')::int;
    if n is null or n not between 2 and 6 then return false; end if;
    paid := public.feat_paid(u, 'durak', s);
    ok := paid > s and paid <= round(s * floor(n::numeric / (n - 1) * 97) / 100, 2) + 0.01;

  elsif p_id = 'durak-feat-dump' then
    ok := public.feat_cards(p -> 'c', 6, 12, 0, 3, 6, 14) and public.feat_table(u, 'durak');

  elsif p_id = 'words-feat-octo' then
    -- w: die 8 gesuchten Wörter, g: alle Versuche (höchstens 13). Auszahlung wie multFor() in src/games/words.ts
    n := jsonb_array_length(p -> 'g');
    if jsonb_array_length(p -> 'w') <> 8 or n not between 8 and 13 or (select count(distinct w) from jsonb_array_elements_text(p -> 'w') w where length(w) = 5) <> 8
      or not (p -> 'g') @> (p -> 'w') then return false; end if;
    want := s * round(0.5 * 1.35 ^ (13 - n), 2); paid := public.feat_paid(u, 'words', s);
    ok := abs(want - b) < 0.011 and paid <= b;

  elsif p_id = 'ships-feat-flawless' then
    ok := (p ->> 'lost')::int between 0 and 1 and public.feat_paid(u, 'ships', s) > s;

  elsif p_id = 'doodle-feat-artist' then
    ok := public.feat_paid(u, 'doodle', s) > s;

  elsif p_id = 'slf-feat-perfect' then
    -- l: Buchstabe, a: die eigenen Antworten in Kleinbuchstaben ohne Akzente, wie norm() in src/games/slf.ts
    ok := (p ->> 'l') ~ '^[A-Z]$' and jsonb_array_length(p -> 'a') between 3 and 30 and public.feat_table(u, 'slf')
      and not exists (select 1 from jsonb_array_elements_text(p -> 'a') a where a is null or length(a) < 2 or left(a, 1) <> lower(p ->> 'l'));

  elsif p_id = 'tetris-feat-versus' then
    -- n: Anzahl Spieler. Versus kostet nichts; der Siegbonus von 50 je Gegner muss in der letzten Auszahlung stecken
    n := (p ->> 'n')::int;
    ok := n between 2 and 12 and coalesce((select l.delta from public.ledger l where l.user_id = u and l.game = 'tetris' and l.reason = 'payout' and l.created_at > now() - interval '5 minutes' order by l.id desc limit 1), 0) >= 50 * (n - 1);
  end if;

  if not coalesce(ok, false) then return false; end if;
  insert into public.achievement_feats (user_id, id) values (u, p_id) on conflict do nothing;
  return true;
exception when data_exception then return false; -- unbrauchbare Angaben
end $$;
revoke all on function public.report_feat(text, jsonb) from public, anon, authenticated;
grant execute on function public.report_feat(text, jsonb) to authenticated;
