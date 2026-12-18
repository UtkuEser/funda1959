-- İletişim talepleri eşzamanlılık testi (0012) — 3/6 SEKME B. Sekme A çalışırken (ilk 30 sn içinde) çalıştır.
-- A ile AYNI istek kimliğini (eszamanli-0012-A) farklı bir mesajla gönderir: tekrar gönderim / çift tıklama.
-- Beklenen: A bitene kadar bekler, yeni satır açmaz, A'nın satırını döndürür.
do $$
declare t0 timestamptz; t1 timestamptz; r jsonb; s text;
begin
  if (select name from app_environment) is distinct from 'test' then
    raise exception 'DUR: bu betik yalnızca funda1959-test içindir';
  end if;
  t0 := clock_timestamp();
  begin
    r := submit_contact_request(jsonb_build_object(
      'client_request_id', 'eszamanli-0012-A', 'client_key', repeat('e5', 32),
      'full_name', 'Eşzamanlılık Testi', 'email', 'eszamanlilik-0012@example.invalid',
      'subject', 'genel', 'message', 'Sekme B mesajı (aynı istek, kaydedilmemeli)'));
    s := case when (r->>'duplicate')::boolean then 'tekrar_dondu' else 'kaydetti' end;
  exception when others then
    s := sqlerrm;
  end;
  t1 := clock_timestamp();
  perform set_config('ecc.sonuc', s, false);
  perform set_config('ecc.id', coalesce(r->>'id', ''), false);
  perform set_config('ecc.bekleme', round(extract(epoch from t1 - t0)::numeric, 1)::text, false);
end $$;
-- beklenen: sonuc = tekrar_dondu, kilit_bekleme_sn >= 1, karar = GEÇTİ
select 'B' as sekme, current_setting('ecc.sonuc') as sonuc, current_setting('ecc.id') as kayit_id,
       current_setting('ecc.bekleme') as kilit_bekleme_sn,
       case when current_setting('ecc.sonuc') = 'tekrar_dondu' and current_setting('ecc.bekleme')::numeric >= 1
              then 'GEÇTİ: A bitene kadar bekledi, aynı talep için ikinci satır açılmadı'
            when current_setting('ecc.sonuc') = 'tekrar_dondu'
              then 'TEKRARLA: B beklemedi (A çoktan bitmişti) — 6, 1, 2, 3, 4 sırasıyla yeniden'
            when current_setting('ecc.sonuc') = 'kaydetti'
              then 'B kendi satırını açtı: ya A''dan önce çalıştı ya da çift kayıt — 5_dogrulama.sql sonucuna bak'
            else 'BEKLENMEYEN: ' || current_setting('ecc.sonuc') end as karar;
