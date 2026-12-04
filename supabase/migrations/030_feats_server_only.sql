-- Betly: Notfall-Fix zu 029 (v3.30.1). Im SQL Editor einfügen und «Run» drücken. Mehrfach ausführen schadet nicht, auch wenn 029 noch fehlt.
-- 029 erlaubte jedem angemeldeten Konto, Spezial-Erfolge (kind 'feat') per RPC record_feat selbst freizuschalten und danach
-- Credits, Energie, Tauschmarken und Titel abzuholen. Bis die Feats aus Serverdaten (geprüfte Läufe, gebuchte Runden) kommen,
-- darf der Client sie nicht melden; noch nicht abgeholte, selbst gemeldete Feats werden entfernt.
do $$
begin
  if to_regprocedure('public.record_feat(text)') is not null then
    execute 'revoke all on function public.record_feat(text) from public, anon, authenticated';
  end if;
  if to_regclass('public.achievement_feats') is not null then
    delete from public.achievement_feats f
      where not exists (select 1 from public.achievement_claims c where c.user_id = f.user_id and c.id = f.id);
  end if;
end $$;
