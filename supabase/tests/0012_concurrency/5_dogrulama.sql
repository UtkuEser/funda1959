-- İletişim talepleri eşzamanlılık testi (0012) — 5/6 DOĞRULAMA. A, B ve C bittikten sonra. Salt okunur.
-- Çift kayıt ve sınır aşımı olmadığını gösterir; işlemlerin gerçekten çakıştığını ise
-- Sekme B ve C'nin kilit_bekleme_sn >= 1 sonucu gösterir.
-- ilk_son_fark_sn: gönderenin ilk ve son talebi arasındaki süre — 600 sn'den kısa olmalı (10 dk pencere).
with s as (
  select
    (select count(*) from contact_requests where client_key = repeat('e5', 32))                       as gonderen_satiri,
    (select count(*) from contact_requests where client_request_id = 'eszamanli-0012-A')                as a_satiri,
    (select min(message) from contact_requests where client_request_id = 'eszamanli-0012-A')            as a_mesaji,
    (select count(*) from contact_requests where client_request_id = 'eszamanli-0012-C')                as c_satiri,
    (select count(*) from contact_requests where client_request_id like 'eszamanli-0012-%')             as test_satiri,
    (select round(extract(epoch from max(created_at) - min(created_at))::numeric, 1)
       from contact_requests where client_key = repeat('e5', 32))                                       as ilk_son_fark_sn
)
select s.*,
       case when gonderen_satiri = 3 and a_satiri = 1 and a_mesaji = 'Sekme A mesajı (ilk gelen)'
                 and c_satiri = 0 and test_satiri = 3
            then 'GEÇTİ'
            when c_satiri = 1 and ilk_son_fark_sn >= 600
            then 'GEÇERSİZ: talepler 10 dakikalık pencereye sığmadı — 6, 1, 2, 3, 4 sırasıyla yeniden'
            else 'KALDI' end as karar
  from s;
