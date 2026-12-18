-- İletişim talepleri eşzamanlılık testi (0012) — 1/6 HAZIRLIK KONTROLÜ. Yalnızca funda1959-test. Hiçbir şey yazmaz.
-- Ön kayıtlar artık Sekme A'nın kendi işleminde oluşturulur (2_sekme_a.sql): kurulum ile sekmeler
-- arasında geçen süre 10 dakikalık pencereyi bozamaz.
do $$
begin
  if (select name from app_environment) is distinct from 'test' then
    raise exception 'DUR: bu betik yalnızca funda1959-test içindir';
  end if;
  if exists (select 1 from contact_requests
              where client_request_id like 'eszamanli-0012-%' or client_key = repeat('e5', 32)) then
    raise exception 'DUR: önceki test kaydı duruyor — önce 6_temizlik.sql';
  end if;
end $$;
-- beklenen: hazir = true
select true as hazir;
