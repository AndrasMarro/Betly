-- Betly 036 (v3.35.0): Läufe sofort prüfen. Sobald ein Lauf 'pending' wird, startet die Datenbank den GitHub-Workflow
-- «Verify runs», statt auf dessen Zeitplan zu warten. Ohne Token passiert nichts und der Zeitplan bleibt wie bisher.
--
-- Token einrichten (macht der Besitzer selbst, nie ins Repo schreiben):
--   1. github.com → Settings → Developer settings → Fine-grained tokens: nur Repository Betly, Berechtigung «Actions: Read and write».
--   2. Supabase → SQL Editor:  select vault.create_secret('<Token>', 'github_dispatch_token');
-- Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht.

do $$ begin
  create extension if not exists pg_net;
exception when others then raise notice 'pg_net nicht verfügbar: %', sqlerrm;
end $$;

-- ponytail: ein Aufruf pro fertigem Lauf; GitHub fasst wartende Starts zusammen (concurrency). Bei viel Verkehr hier drosseln.
create or replace function public.kick_verify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare tok text;
begin
  begin
    select s.decrypted_secret into tok from vault.decrypted_secrets s where s.name = 'github_dispatch_token';
    if tok is not null then
      perform net.http_post(
        url := 'https://api.github.com/repos/AndrasMarro/Betly/actions/workflows/verify-runs.yml/dispatches',
        body := '{"ref":"main"}'::jsonb,
        headers := jsonb_build_object('Authorization', 'Bearer ' || tok, 'Accept', 'application/vnd.github+json',
          'User-Agent', 'betly-db', 'Content-Type', 'application/json'));
    end if;
  exception when others then null; -- das Speichern eines Laufs darf daran nie scheitern
  end;
  return null;
end $$;
revoke all on function public.kick_verify() from public, anon, authenticated;

drop trigger if exists runs_kick_verify on public.runs;
create trigger runs_kick_verify after update of status on public.runs
  for each row when (old.status = 'open' and new.status = 'pending')
  execute function public.kick_verify();
