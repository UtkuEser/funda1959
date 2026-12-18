-- İletişim talepleri eşzamanlılık testi (0012) — 6/6 TEMİZLİK. Yalnızca bu testin kayıtlarını siler.
do $$
begin
  if (select name from app_environment) is distinct from 'test' then
    raise exception 'DUR: bu betik yalnızca funda1959-test içindir';
  end if;
  delete from contact_requests where client_request_id like 'eszamanli-0012-%' or client_key = repeat('e5', 32);
end $$;
-- beklenen: kalan = 0, karar = TEMİZ
select count(*) as kalan,
       case when count(*) = 0 then 'TEMİZ' else 'KALDI' end as karar
  from contact_requests where client_request_id like 'eszamanli-0012-%' or client_key = repeat('e5', 32);
