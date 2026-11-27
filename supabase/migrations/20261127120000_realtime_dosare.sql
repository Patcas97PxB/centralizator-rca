-- Modificări live între colegi: tabelele dosare și servicii trimit schimbările prin Supabase Realtime.
-- Realtime respectă RLS: fiecare cont primește doar ce are voie să vadă (regula „doar @autonom.com”).
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'dosare') then
    alter publication supabase_realtime add table public.dosare;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'servicii') then
    alter publication supabase_realtime add table public.servicii;
  end if;
end $$;
