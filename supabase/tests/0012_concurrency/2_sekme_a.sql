-- İletişim talepleri eşzamanlılık testi (0012) — 2/6 SEKME A.
-- Çalıştır ve HEMEN (30 sn içinde) Sekme B'yi (3) ve Sekme C'yi (4) çalıştır.
-- TEK işlemde aynı gönderen için 3 talep kaydeder (2 ön kayıt + A) ve işlemi 30 sn açık tutar.
-- Bu sürede istek ve gönderen kilitleri A'dadır; B ve C beklemek zorundadır.
do $$
declare
  v_tut int := 30;  -- kaydettikten sonra kilidi kaç saniye tutsun
  k text := repeat('e5', 32);
  t0 timestamptz; t1 timestamptz; r jsonb; s text;
begin
  if (select name from app_environment) is distinct from 'test' then
    raise exception 'DUR: bu betik yalnızca funda1959-test içindir';
  end if;
  if exists (select 1 from contact_requests
              where client_request_id like 'eszamanli-0012-%' or client_key = k) then
    raise exception 'DUR: önceki test kaydı duruyor — önce 6_temizlik.sql';
  end if;
  t0 := clock_timestamp();
  begin
    perform submit_contact_request(jsonb_build_object(
      'client_request_id', 'eszamanli-0012-on-' || n, 'client_key', k,
      'full_name', 'Eşzamanlılık Testi', 'email', 'eszamanlilik-0012@example.invalid',
      'subject', 'genel', 'message', 'Eşzamanlılık testi ön kaydı ' || n))
    from generate_series(1, 2) n;
    r := submit_contact_request(jsonb_build_object(
      'client_request_id', 'eszamanli-0012-A', 'client_key', k,
      'full_name', 'Eşzamanlılık Testi', 'email', 'eszamanlilik-0012@example.invalid',
      'subject', 'genel', 'message', 'Sekme A mesajı (ilk gelen)'));
    t1 := clock_timestamp();
    s := case when (r->>'duplicate')::boolean then 'tekrar_dondu' else 'kaydetti' end;
    perform pg_sleep(v_tut);
  exception when others then
    s := sqlerrm;   -- hepsi geri alınır
  end;
  perform set_config('ecc.sonuc', s, false);
  perform set_config('ecc.id', coalesce(r->>'id', ''), false);
  perform set_config('ecc.bekleme', round(extract(epoch from coalesce(t1, clock_timestamp()) - t0)::numeric, 1)::text, false);
end $$;
-- beklenen: sonuc = kaydetti, gonderen_satiri = 3
select 'A' as sekme, current_setting('ecc.sonuc') as sonuc, current_setting('ecc.id') as kayit_id,
       current_setting('ecc.bekleme') as kilit_bekleme_sn,
       (select count(*) from contact_requests where client_key = repeat('e5', 32)) as gonderen_satiri,
       case when current_setting('ecc.sonuc') = 'kaydetti' then 'A tamam — Sekme B ve C sonuçlarına bak'
            when current_setting('ecc.sonuc') in ('tekrar_dondu', 'rate_limited')
              then 'B veya C, A''dan önce çalışmış — 6, 1, 2, 3, 4 sırasıyla yeniden'
            else 'BEKLENMEYEN: ' || current_setting('ecc.sonuc') end as karar;
