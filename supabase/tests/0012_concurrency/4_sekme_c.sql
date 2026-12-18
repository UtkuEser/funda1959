-- İletişim talepleri eşzamanlılık testi (0012) — 4/6 SEKME C. Sekme A çalışırken (ilk 30 sn içinde) çalıştır.
-- Aynı gönderenden YENİ bir talep (eszamanli-0012-C). A'nın işlemi bitince gönderenin 10 dakikadaki 4. talebi olur.
-- Beklenen: A bitene kadar bekler, A'nın 3 talebini de sayar ve rate_limited alır (sınır yarışta aşılmaz).
-- gorulen_onceki: çağrıdan sonra C'nin penceresinde (10 dk) görünen, C dışındaki talepler — tanı için.
do $$
declare t0 timestamptz; t1 timestamptz; r jsonb; s text;
begin
  if (select name from app_environment) is distinct from 'test' then
    raise exception 'DUR: bu betik yalnızca funda1959-test içindir';
  end if;
  t0 := clock_timestamp();
  begin
    r := submit_contact_request(jsonb_build_object(
      'client_request_id', 'eszamanli-0012-C', 'client_key', repeat('e5', 32),
      'full_name', 'Eşzamanlılık Testi', 'email', 'eszamanlilik-0012@example.invalid',
      'subject', 'genel', 'message', 'Sekme C mesajı (sınırı aşmamalı)'));
    s := case when (r->>'duplicate')::boolean then 'tekrar_dondu' else 'kaydetti' end;
  exception when others then
    s := sqlerrm;
  end;
  t1 := clock_timestamp();
  perform set_config('ecc.sonuc', s, false);
  perform set_config('ecc.bekleme', round(extract(epoch from t1 - t0)::numeric, 1)::text, false);
  perform set_config('ecc.gorulen', (select count(*) from contact_requests
                                       where client_key = repeat('e5', 32) and client_request_id <> 'eszamanli-0012-C'
                                         and created_at > now() - interval '10 minutes')::text, false);
end $$;
-- beklenen: sonuc = rate_limited, kilit_bekleme_sn >= 1, gorulen_onceki = 3, karar = GEÇTİ
select 'C' as sekme, current_setting('ecc.sonuc') as sonuc, current_setting('ecc.bekleme') as kilit_bekleme_sn,
       current_setting('ecc.gorulen')::int as gorulen_onceki,
       case when current_setting('ecc.sonuc') = 'rate_limited' and current_setting('ecc.bekleme')::numeric >= 1
              then 'GEÇTİ: A bitene kadar bekledi, A''nın taleplerini saydı, sınırı aşmadı'
            when current_setting('ecc.sonuc') = 'rate_limited'
              then 'TEKRARLA: C beklemedi (A çoktan bitmişti) — 6, 1, 2, 3, 4 sırasıyla yeniden'
            when current_setting('ecc.sonuc') = 'kaydetti' and current_setting('ecc.gorulen')::int < 3
              then 'TEKRARLA: A''nın talepleri C''nin 10 dakikalık penceresinde değil ya da A henüz başlamamıştı — 6, 1, 2, 3, 4 sırasıyla yeniden'
            when current_setting('ecc.sonuc') = 'kaydetti'
              then 'KALDI: 3 talep pencerede olduğu hâlde C kaydetti — sınır yarışta aşıldı'
            else 'BEKLENMEYEN: ' || current_setting('ecc.sonuc') end as karar;
