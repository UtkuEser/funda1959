-- Funda 1959 — QR menü aktarımı (Merkez'in gönderdiği menü listesi, 2026-12-05)
-- 5 ana kategori, 29 alt kategori, 201 ürün; liste sırası ve kategori içi
-- ürün sırası korunur.
--
-- Önce migration 0017_qr_menu.sql uygulanmış olmalı. TEST projesinde, SQL
-- editöründe bu dosyanın tamamını bir kez çalıştırın.
--
-- * Kayıtlar 0017'deki Merkez fonksiyonlarıyla (qr_menu_save_category /
--   qr_menu_save_item) yazılır: aynı kurallar, aynı kısıtlar. E-ticaret
--   tablolarına (ürünler, fiyatlar, stoklar, siparişler) dokunmaz.
-- * Tek işlem: bir kayıt bile reddedilirse hiçbir şey kaydedilmez ve hata
--   mesajı görünür. Sonunda eklenen/var olan sayıları kontrol edilir.
-- * Yeniden çalıştırılabilir, çoğaltmaz: kategori adıyla, ürün kendi
--   kategorisinde adıyla eşleşir (büyük/küçük harf farkı gözetilmez). Var
--   olan kayıt atlanır ve DEĞİŞTİRİLMEZ (admin'de yapılan düzeltmeler korunur).
-- * Kategoriler YAYINDA, ürünler "görünür" işaretli eklenir: aktarımdan sonra
--   müşteri menüsü (/qr-menu) hepsini gösterir. Gizlemek admin > QR Menü'den
--   kategori/ürün düzenlenerek yapılır.
-- * İki seviye: ana kategori (açılış ekranı) → alt kategori → ürün.
--   KAHVALTILAR: Kahvaltı Tabakları (listedeki "Kahvaltılar"), Yumurtalar,
--   Omletler, Tostlar, Gözlemeler · BAŞLANGIÇLAR: Çorbalar, Aperatifler ·
--   ANA YEMEKLER: Sandviçler, Makarnalar, Salatalar, Basmati Kaseler, Dürümler,
--   Krepler, Quesadilla, Burgerler, Pizzalar, Yoğurtlu Yemekler, Schnitzel,
--   Tavuk Yemekleri, Et Yemekleri · TATLILAR: Pastalar ve Tatlılar (listedeki
--   "Tatlılar"), Sütlü Tatlılar · İÇECEKLER: Sıcak İçecekler, Espresso Bazlı
--   Kahveler, Doğal Soğuk Çaylar, Limonatalar, Frozen & Milkshake, Italian
--   Sodas, Soğuk İçecekler. Ana kategoriler adresle (slug) eşleşir; hepsi
--   admin'den değiştirilebilir.
-- * Listedeki yorumlar: "Browni / Islak Kek / Sacher — Dondurmalı" fiyatları
--   seçenek olarak (temel fiyat + "Dondurmalı"); "Brioche / kruvasan üstü —
--   Lütfen hamur seçiniz" notu yalnız Kahvaltı Tabağı 1–3'e; Yumurtalar'daki
--   "Soğan, biber" notu hangi ürüne ait olduğu belli olmadığı için AKTARILMADI.
-- * Yalnız test projesi: Production'a aktarmak ayrı onay ister (aşağıdaki
--   ortam kontrolü).

create temp table if not exists qr_import_result (kind text, category text, name text, result text);
truncate qr_import_result;

do $import$
declare
  v_data  jsonb := $json${
 "sections": [
  {
   "slug": "kahvaltilar",
   "name": "Kahvaltılar"
  },
  {
   "slug": "baslangiclar",
   "name": "Başlangıçlar"
  },
  {
   "slug": "ana-yemekler",
   "name": "Ana Yemekler"
  },
  {
   "slug": "tatlilar",
   "name": "Tatlılar"
  },
  {
   "slug": "icecekler",
   "name": "İçecekler"
  }
 ],
 "categories": [
  {
   "name": "ÇORBALAR",
   "section": "baslangiclar",
   "items": [
    {
     "name": "Günün Çorbası",
     "description": null,
     "price": 200,
     "options": [],
     "note": null
    },
    {
     "name": "Şefin Kolajen Çorbası",
     "description": "Kemik suyu, bal kabağı, soğan, sarımsak, ıspanak, mercimek.",
     "price": 230,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "KAHVALTI TABAKLARI",
   "section": "kahvaltilar",
   "items": [
    {
     "name": "Ev Böreği (Adet)",
     "description": null,
     "price": 65,
     "options": [],
     "note": null
    },
    {
     "name": "Muska Böreği (Adet)",
     "description": null,
     "price": 80,
     "options": [],
     "note": null
    },
    {
     "name": "Peynirli Su Böreği (Porsiyon)",
     "description": null,
     "price": 230,
     "options": [],
     "note": null
    },
    {
     "name": "Simit Tabağı",
     "description": "Ezine peyniri, kiraz domates, salatalık, zeytin, 1 bardak çay.",
     "price": 290,
     "options": [],
     "note": null
    },
    {
     "name": "Kahvaltı Tabağı 1",
     "description": "Labne peyniri, kavrulmuş ıspanak, poşe yumurta, hollandez sos, taze soğan, domates, zeytin.",
     "price": 460,
     "options": [],
     "note": "Brioche / kruvasan üstü — Lütfen hamur seçiniz"
    },
    {
     "name": "Kahvaltı Tabağı 2",
     "description": "Labne peyniri, dilim pastırma, poşe yumurta, hollandez sos, taze soğan, domates, zeytin.",
     "price": 490,
     "options": [],
     "note": "Brioche / kruvasan üstü — Lütfen hamur seçiniz"
    },
    {
     "name": "Kahvaltı Tabağı 3",
     "description": "Avokado ezmesi, hindi füme, poşe yumurta, hollandez sos, taze soğan, domates, zeytin.",
     "price": 530,
     "options": [],
     "note": "Brioche / kruvasan üstü — Lütfen hamur seçiniz"
    },
    {
     "name": "Avokado Kahvaltı Tabağı",
     "description": "Avokado dilimleri, ezine peyniri, tulum peyniri, hindi füme, zeytin, acuka, poşe yumurta, zeytinyağı, çörek otu.",
     "price": 600,
     "options": [],
     "note": null
    },
    {
     "name": "Az Kahvaltı",
     "description": "Ezine peyniri, kaşar peyniri, bal, kaymak, zeytin, kiraz domates, salatalık, yeşillik, bir dilim ev böreği, sahanda tek göz yumurta ve kahvaltı esnasında bir kişi için 2 adet çay.",
     "price": 620,
     "options": [],
     "note": null
    },
    {
     "name": "Sini Kahvaltı",
     "description": "Ezine peyniri, dil peyniri, tulum peyniri, ızgara sucuk, sosis, ızgara biber, bal, kaymak, tereyağı, reçel, tahin pekmez, zeytin, kiraz domates, salatalık, yeşillik, sahanda yumurta, 1 dilim ev böreği ve kahvaltı esnasında bir kişi için 3 adet çay.",
     "price": 750,
     "options": [],
     "note": null
    },
    {
     "name": "Serpme Kahvaltı (2 Kişilik)",
     "description": "Ezine peyniri, kaşar peyniri, tulum peyniri, dil peyniri, zeytin, bal, kaymak, Nestle fındık kreması, reçel, söğüş tabağı, tereyağında sosis, kaşık patates, acuka, simit, 2 adet ev böreği, sahanda sucuklu yumurta, menemen ve kahvaltı esnasında iki kişi için 6 adet çay.",
     "price": 1500,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "YUMURTALAR",
   "section": "kahvaltilar",
   "items": [
    {
     "name": "Sahanda Yumurta",
     "description": null,
     "price": 340,
     "options": [],
     "note": null
    },
    {
     "name": "Menemen",
     "description": null,
     "price": 360,
     "options": [],
     "note": null
    },
    {
     "name": "Sahanda Sucuklu Yumurta",
     "description": null,
     "price": 410,
     "options": [],
     "note": null
    },
    {
     "name": "Sahanda Pastırmalı Yumurta",
     "description": null,
     "price": 430,
     "options": [],
     "note": null
    },
    {
     "name": "Sahanda Kavurmalı Yumurta",
     "description": null,
     "price": 430,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "OMLETLER",
   "section": "kahvaltilar",
   "items": [
    {
     "name": "Sade Omlet",
     "description": null,
     "price": 390,
     "options": [],
     "note": null
    },
    {
     "name": "Mantarlı Kaşarlı Omlet",
     "description": null,
     "price": 410,
     "options": [],
     "note": null
    },
    {
     "name": "Yeşil Omlet",
     "description": "Beyaz peynir, maydanoz, dere otu, nane.",
     "price": 410,
     "options": [],
     "note": null
    },
    {
     "name": "Kaşarlı Omlet",
     "description": null,
     "price": 410,
     "options": [],
     "note": null
    },
    {
     "name": "Sebzeli Omlet",
     "description": "Brokoli, karnabahar, havuç, köy biber, kapya biber.",
     "price": 410,
     "options": [],
     "note": null
    },
    {
     "name": "Beyaz Peynirli Omlet",
     "description": null,
     "price": 410,
     "options": [],
     "note": null
    },
    {
     "name": "Karışık Omlet",
     "description": "Sucuk, salam, sosis, kaşar peyniri.",
     "price": 470,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "TOSTLAR",
   "section": "kahvaltilar",
   "items": [
    {
     "name": "Kaşarlı Peynirli Tost",
     "description": "Yeşillik, domates, salatalık, parmak patates.",
     "price": 400,
     "options": [],
     "note": null
    },
    {
     "name": "Light Tost",
     "description": "Yeşillik, domates, salatalık, patates salatası.",
     "price": 400,
     "options": [],
     "note": null
    },
    {
     "name": "Beyaz Peynirli Tost",
     "description": "Yeşillik, domates, salatalık, parmak patates.",
     "price": 400,
     "options": [],
     "note": null
    },
    {
     "name": "Karışık Tost",
     "description": "Kaşar peyniri, salam, sucuk, yeşillik, domates, salatalık, parmak patates.",
     "price": 430,
     "options": [],
     "note": null
    },
    {
     "name": "Bazlama Kaşarlı Tost",
     "description": "Yeşillik, domates, salatalık, parmak patates.",
     "price": 430,
     "options": [],
     "note": null
    },
    {
     "name": "Egeli Tost",
     "description": "Beyaz peynir, hindi füme, acuka, pesto sos, yeşillik, domates, salatalık, parmak patates.",
     "price": 440,
     "options": [],
     "note": null
    },
    {
     "name": "Bazlama Karışık Tost",
     "description": "Kaşar peyniri, salam, sucuk, yeşillik, domates, salatalık, parmak patates.",
     "price": 480,
     "options": [],
     "note": null
    },
    {
     "name": "Bazlama Kavurmalı Tost",
     "description": "Kaşar peyniri, kavurma, yeşillik, domates, salatalık, parmak patates.",
     "price": 530,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "GÖZLEMELER",
   "section": "kahvaltilar",
   "items": [
    {
     "name": "Beyaz Peynirli Gözleme",
     "description": "Domates, salatalık, parmak patates.",
     "price": 420,
     "options": [],
     "note": null
    },
    {
     "name": "Ispanaklı Beyaz Peynirli Gözleme",
     "description": "Domates, salatalık, parmak patates.",
     "price": 420,
     "options": [],
     "note": null
    },
    {
     "name": "Kaşarlı Gözleme",
     "description": "Domates, salatalık, parmak patates.",
     "price": 420,
     "options": [],
     "note": null
    },
    {
     "name": "Patatesli Kaşarlı Gözleme",
     "description": "Domates, salatalık, parmak patates.",
     "price": 420,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "APERATİFLER",
   "section": "baslangiclar",
   "items": [
    {
     "name": "Parmak Patates",
     "description": "Tartar sos, peri peri sos.",
     "price": 300,
     "options": [],
     "note": null
    },
    {
     "name": "Kaşık Patates",
     "description": "Tartar sos, peri peri sos.",
     "price": 330,
     "options": [],
     "note": null
    },
    {
     "name": "Soğan Halkası",
     "description": "Parmak patates, tartar sos, peri peri sos.",
     "price": 330,
     "options": [],
     "note": null
    },
    {
     "name": "Sosis Tava",
     "description": "Parmak patates, tartar sos, peri peri sos.",
     "price": 410,
     "options": [],
     "note": null
    },
    {
     "name": "Sıcak Tabağı",
     "description": "Çıtır tavuk, sosis, soğan halkası, mozzarella stick, parmak patates, soslar.",
     "price": 470,
     "options": [],
     "note": null
    },
    {
     "name": "Cajun Tavuk",
     "description": "Parmak patates, tartar sos, peri peri sos.",
     "price": 580,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "SANDVİÇLER",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Hindi Füme Sandviç",
     "description": "Labne peyniri, aysberg, domates, turşu, kaşık patates, soslar.",
     "price": 500,
     "options": [],
     "note": null
    },
    {
     "name": "Tiftik Tavuklu Sandviç",
     "description": "Pesto sos, aysberg, domates, cheddar peyniri, kaşık patates, soslar.",
     "price": 540,
     "options": [],
     "note": null
    },
    {
     "name": "Bazlama Tavuk Sandviç",
     "description": "Kaşar peyniri, beşamel sos, mantar, kaşık patates, soslar.",
     "price": 560,
     "options": [],
     "note": null
    },
    {
     "name": "Cajun Tavuk Sandviç",
     "description": "Cheddar peyniri, sezar sos, aysberg, domates, turşu, kaşık patates, soslar.",
     "price": 560,
     "options": [],
     "note": null
    },
    {
     "name": "Köfte Sandviç",
     "description": "Kaşar peyniri, aysberg, domates, turşu, kaşık patates, sosla.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Tiftik Etli Sandviç",
     "description": "Pesto sos, aysberg, domates, cheddar peyniri, kaşık patates, soslar.",
     "price": 630,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "MAKARNALAR",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Penne Arabiata",
     "description": "Kiraz domates, zeytin, acı arabiata sos, parmesan peyniri.",
     "price": 470,
     "options": [],
     "note": null
    },
    {
     "name": "Penne Pesto",
     "description": "Kremalı Peste sos, parmesan peyniri.",
     "price": 470,
     "options": [],
     "note": null
    },
    {
     "name": "Mantı",
     "description": null,
     "price": 500,
     "options": [],
     "note": null
    },
    {
     "name": "Fettuccine Alfredo",
     "description": "Jülyen tavuk, krema, mantar, parmesan peyniri.",
     "price": 500,
     "options": [],
     "note": null
    },
    {
     "name": "Spaghetti Bolognese",
     "description": "Kıymalı bolognese sos, parmesan peyniri.",
     "price": 500,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "SALATALAR",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Hellim Salata",
     "description": "Akdeniz yeşillikleri, domates, salatalık, mısır, zeytin, sos.",
     "price": 450,
     "options": [],
     "note": null
    },
    {
     "name": "Izgara Tavuklu Sezar Salata",
     "description": "Aysberg, domates, kruton ekmek, parmesan peyniri.",
     "price": 480,
     "options": [],
     "note": null
    },
    {
     "name": "Izgara Tavuk Salata",
     "description": "Akdeniz yeşilliği, domates, salatalık, mısır, zeytin, köz biber, özel salata sos.",
     "price": 480,
     "options": [],
     "note": null
    },
    {
     "name": "Çıtır Tavuklu Sezar Salata",
     "description": "Aysberg, domates, kruton ekmek, parmesan peyniri.",
     "price": 480,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "BASMATİ KASELER",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Soya Soslu Tavuk Kase",
     "description": "Sotelenmiş tavuk but, basmati pirinci, soslu patates salatası, cevizli roka salatası, pancar.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Acılı Tavuk Kase",
     "description": "Sotelenmiş tavuk but, basmati pirinci, soslu patates salatası, cevizli roka salatası, pancar.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Tavuk Tiftik Kase",
     "description": "Basmati pirinci, soslu patates salatası, cevizli roka salatası, pancar.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Izgara Tavuk Kase",
     "description": "Izgara tavuk göğsü, basmati pirinci, soslu patates salatası, cevizli roka salatası, pancar.",
     "price": 620,
     "options": [],
     "note": null
    },
    {
     "name": "Köfteli Kase",
     "description": "Basmati, patates salatası, roka, pancar.",
     "price": 670,
     "options": [],
     "note": null
    },
    {
     "name": "Etli Tiftik Kase",
     "description": "Basmati pirinci, soslu patates salatası, cevizli roka salatası, pancar.",
     "price": 670,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "DÜRÜMLER",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Tavuk Dürüm",
     "description": "Jülyen tavuk göğsü, renkli biberler, soğan, mantar, soya sosu, kaşar peyniri, Akdeniz yeşilliği, kaşık patates, tartar sos, peri peri sos.",
     "price": 550,
     "options": [],
     "note": null
    },
    {
     "name": "Cajun Dürüm",
     "description": "Burger sos, aysberg, turşu, Akdeniz yeşilliği, kaşık patates, tartar sos, peri peri sos.",
     "price": 560,
     "options": [],
     "note": null
    },
    {
     "name": "Sezar Dürüm",
     "description": "Izgara tavuk parçaları, sezar sos, aysberg, turşu, Akdeniz yeşilliği, kaşık patates, tartar sos, peri peri sos.",
     "price": 560,
     "options": [],
     "note": null
    },
    {
     "name": "Köfte Dürüm",
     "description": "Renkli biberler, soğan, mantar, soya sosu, kaşar peyniri, Akdeniz yeşilliği, kaşık patates, tartar sos, peri peri sos.",
     "price": 570,
     "options": [],
     "note": null
    },
    {
     "name": "Biftek Dürüm",
     "description": "Jülyen biftek, renkli biberler, soğan, mantar, soya sosu, kaşar peyniri, Akdeniz yeşilliği, kaşık patates, tartar sos, peri peri sos.",
     "price": 630,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "KREPLER",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Sebzeli Krep",
     "description": "Brokoli, karnabahar, biber, havuç, krema, kaşar peyniri, parmak patates.",
     "price": 470,
     "options": [],
     "note": null
    },
    {
     "name": "Tavuklu Mantarlı Krep",
     "description": "Sote tavuk göğsü, mantar, krema, kaşar peyniri, parmak patates.",
     "price": 550,
     "options": [],
     "note": null
    },
    {
     "name": "Etli Mantarlı Krep",
     "description": "Sote biftek, mantar, krema, kaşar peyniri, parmak patates.",
     "price": 630,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "QUESEDILLA",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Tavuklu Quesadilla",
     "description": "Jülyen tavuk göğsü, avokado sos, Meksika biberi, Meksika fasulyesi, köy biberi, kapya biberi, soğan, cheddar peyniri, Akdeniz yeşilliği, kaşık patates, tartar sos, peri peri sos.",
     "price": 550,
     "options": [],
     "note": null
    },
    {
     "name": "Biftek Quesadilla",
     "description": "Jülyen biftek, avokado sos, Meksika biberi, Meksika fasulyesi, köy biberi, kapya biberi, soğan, cheddar peyniri, Akdeniz yeşilliği, kaşık patates, tartar sos, peri peri sos.",
     "price": 630,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "BURGERLER",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Çıtır Tavuk Burger",
     "description": "Cheddar peyniri, burger sos, karamelize soğan, roka, köz biber, parmak patates, tartar sos, peri peri sos.",
     "price": 530,
     "options": [],
     "note": null
    },
    {
     "name": "Klasik Burger",
     "description": "Aysberg, domates, turşu, burger sos, parmak patates, tartar sos, peri peri sos.",
     "price": 530,
     "options": [],
     "note": null
    },
    {
     "name": "Meksika Burger",
     "description": "Aysberg, domates, turşu, burger sos, soğan halkası, jalapeno biber turşusu, parmak patates, tartar sos, peri peri sos.",
     "price": 550,
     "options": [],
     "note": null
    },
    {
     "name": "Mushroom Burger",
     "description": "Aysberg, domates, turşu, burger sos, cheddarlı mantar sos, parmak patates, tartar sos, peri peri sos.",
     "price": 550,
     "options": [],
     "note": null
    },
    {
     "name": "BBQ Kibrit Burger",
     "description": "Aysberg, domates, turşu, burger sos, karamelize soğan, parmak patates, tartar sos, peri peri sos.",
     "price": 590,
     "options": [],
     "note": null
    },
    {
     "name": "Funda Burger",
     "description": "Çift burger köftesi, aysberg, domates, turşu, burger sos, pastırma, cheddar peyniri, parmak patates, tartar sos, peri peri sos.",
     "price": 620,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "PİZZALAR",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Margherita Pizza",
     "description": "Pizza sos, mozarella peyniri, domates, fesleğen, pesto sos.",
     "price": 550,
     "options": [],
     "note": null
    },
    {
     "name": "Dört Peynirli Pizza",
     "description": "Pizza sos, mozarella peyniri, dil peyniri, parmesan, cheddar peyniri, roka.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Funghi Pizza",
     "description": "Pizza sos, mozarella peyniri, mantar.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Funda Pizza",
     "description": "Pizza sos, mozarella peyniri, ıspanak, mantar, mısır, jalapeno biber turşusu.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Tavuk Pizza",
     "description": "Pizza sos, mozarella peyniri, soğan, biber, mantar, kekik.",
     "price": 600,
     "options": [],
     "note": null
    },
    {
     "name": "Karışık Pizza",
     "description": "Pizza sos, mozarella peyniri, salam, sucuk, sosis, zeytin, mısır, mantar, köy biber, kapya biber.",
     "price": 630,
     "options": [],
     "note": null
    },
    {
     "name": "Pepperoni Pizza",
     "description": "Pizza sos, mozarella peyniri, pepperoni sucuk.",
     "price": 630,
     "options": [],
     "note": null
    },
    {
     "name": "Biftek Pizza",
     "description": "Pizza sos, mozarella peyniri, soğan, biber, mantar, kekik.",
     "price": 650,
     "options": [],
     "note": null
    },
    {
     "name": "Kavurmalı Pizza",
     "description": "Pizza sos, mozarella peyniri, soğan, biber, mantar, roka.",
     "price": 650,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "YOĞURTLU YEMEKLER",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Yoğurtlu Tavuk Sarma",
     "description": "Mantar, sarımsak, domates sos, yoğurt, köz domates, köz biber, kaşar peyniri, parmak patates.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Yoğurtlu Köfte Sarma",
     "description": "Mantar, sarımsak, domates sos, yoğurt, köz domates, köz biber, kaşar peyniri, parmak patates.",
     "price": 670,
     "options": [],
     "note": null
    },
    {
     "name": "Yoğurtlu Biftek Sarma",
     "description": "Mantar, sarımsak, domates sos, yoğurt, köz domates, köz biber, kaşar peyniri, parmak patates.",
     "price": 700,
     "options": [],
     "note": null
    },
    {
     "name": "Çökertme Tavuk",
     "description": "Bazlama ekmeği, sarımsak, domates sos, köz biber, köz domates, yoğurt, kibrit patates.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Çökertme Biftek",
     "description": "Bazlama ekmeği, sarımsak, domates sos, köz biber, köz domates, yoğurt, kibrit patates.",
     "price": 700,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "SCHNITZEL",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Tavuk Schnitzel",
     "description": "Soslu patates salatası, cevizli roka salatası, parmesan.",
     "price": 600,
     "options": [],
     "note": null
    },
    {
     "name": "Mısır Soslu Tavuk Schnitzel",
     "description": "Soslu patates salatası, cevizli roka salatası.",
     "price": 620,
     "options": [],
     "note": null
    },
    {
     "name": "Mantar Soslu Tavuk Schnitzel",
     "description": "Soslu patates salatası, cevizli roka salatası.",
     "price": 620,
     "options": [],
     "note": null
    },
    {
     "name": "Sezar Tavuk Schnitzel",
     "description": "Sezar soslu yeşillik, parmak patates, tartar sos, peri peri sos.",
     "price": 620,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "TAVUK YEMEKLERİ",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Tavuk Stroganoff",
     "description": "Jülyen tavuk göğsü, kuru soğan, turşu, mantar, krema, patates püresi, cevizli roka salatası.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Thai Tavuk",
     "description": "Jülyen tavuk göğsü, fileto havuç, kapya biber, köy biber, mantar, kuru soğan, soya filizi, taze soğan, patates püresi, cevizli roka salatası.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Köri Tavuk",
     "description": "Tavuk but parçaları, biber, soğan, pirinç pilavı, cevizli roka salatası.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Tikka Masala Tavuk",
     "description": "Tavuk but parçaları, soğan, domates, mantar, pirinç pilavı, cevizli roka salatası.",
     "price": 580,
     "options": [],
     "note": null
    },
    {
     "name": "Meksika Tavuk",
     "description": "Tavuk but parçaları, biber, mantar, Meksika fasulyesi, jalapeno biber turşusu, pirinç pilavı, cevizli roka salatası.",
     "price": 580,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "ET YEMEKLERİ",
   "section": "ana-yemekler",
   "items": [
    {
     "name": "Güveçte Köfte",
     "description": "Köz patlıcan yatağında ızgara köfte, cevizli roka salatası.",
     "price": 670,
     "options": [],
     "note": null
    },
    {
     "name": "Izgara Köfte",
     "description": "Köz domates, köz biber, pirinç pilavı, cevizli roka salatası.",
     "price": 670,
     "options": [],
     "note": null
    },
    {
     "name": "İstiridye Soslu Biftek",
     "description": "Jülyen biftek, havuç, kapya biber, köy biberi, mantar, soğan, patates püresi, cevizli roka salatası.",
     "price": 690,
     "options": [],
     "note": null
    },
    {
     "name": "Biftek Stroganoff",
     "description": "Jülyen biftek, kuru soğan, turşu, mantar, krema, patates püresi, cevizli roka salatası.",
     "price": 690,
     "options": [],
     "note": null
    },
    {
     "name": "Güveç Biftek Kavurma",
     "description": "Soğan, renkli biberler, domates, mantar, pirinç pilavı, cevizli roka salatası.",
     "price": 690,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "PASTALAR VE TATLILAR",
   "section": "tatlilar",
   "items": [
    {
     "name": "Yaş Pasta",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Milföy Pasta",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Çilekli Gizem",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Oreo Pasta",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Duka Pasta",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Snickers Pasta",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Ankara Sarma",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Polka Pasta",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Kestaneli Tombul Pasta",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Unsuz Moy Çilekli",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Unsuz Çilekli",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Unsuz Budapeşte",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Petifür Ekler Tabağı",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Alman Pastası",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Madlen Pasta",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Cheesecake",
     "description": "Çikolata, frambuaz, vişne seçenekleri.",
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Browni",
     "description": null,
     "price": 300,
     "options": [
      {
       "label": "Dondurmalı",
       "price": 390
      }
     ],
     "note": null
    },
    {
     "name": "Islak Kek",
     "description": null,
     "price": 300,
     "options": [
      {
       "label": "Dondurmalı",
       "price": 390
      }
     ],
     "note": null
    },
    {
     "name": "Sacher",
     "description": null,
     "price": 320,
     "options": [
      {
       "label": "Dondurmalı",
       "price": 440
      }
     ],
     "note": null
    },
    {
     "name": "Dondurma (Top)",
     "description": null,
     "price": 90,
     "options": [],
     "note": null
    },
    {
     "name": "Dondurmalı Pasta",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Cevizli Baklava",
     "description": null,
     "price": 350,
     "options": [],
     "note": null
    },
    {
     "name": "Fıstıklı Baklava",
     "description": null,
     "price": 400,
     "options": [],
     "note": null
    },
    {
     "name": "Şöbiyet",
     "description": null,
     "price": 400,
     "options": [],
     "note": null
    },
    {
     "name": "Özel Dürüm",
     "description": null,
     "price": 400,
     "options": [],
     "note": null
    },
    {
     "name": "Midye",
     "description": null,
     "price": 400,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "SÜTLÜ TATLILAR",
   "section": "tatlilar",
   "items": [
    {
     "name": "Fırın Sütlaç",
     "description": null,
     "price": 300,
     "options": [],
     "note": null
    },
    {
     "name": "Kazandibi",
     "description": null,
     "price": 300,
     "options": [],
     "note": null
    },
    {
     "name": "Tavuk Göğsü",
     "description": null,
     "price": 300,
     "options": [],
     "note": null
    },
    {
     "name": "Aşure",
     "description": null,
     "price": 300,
     "options": [],
     "note": null
    },
    {
     "name": "Keşkül",
     "description": null,
     "price": 300,
     "options": [],
     "note": null
    },
    {
     "name": "İncir Uyutma",
     "description": null,
     "price": 300,
     "options": [],
     "note": null
    },
    {
     "name": "Supangle",
     "description": null,
     "price": 300,
     "options": [],
     "note": null
    },
    {
     "name": "Profiterol",
     "description": null,
     "price": 300,
     "options": [],
     "note": null
    },
    {
     "name": "Tiramisu",
     "description": null,
     "price": 300,
     "options": [],
     "note": null
    },
    {
     "name": "Spoonful",
     "description": null,
     "price": 300,
     "options": [],
     "note": null
    },
    {
     "name": "Trileçe",
     "description": null,
     "price": 300,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "SICAK İÇECEKLER",
   "section": "icecekler",
   "items": [
    {
     "name": "Çay",
     "description": null,
     "price": 85,
     "options": [],
     "note": null
    },
    {
     "name": "Fincan Çay",
     "description": null,
     "price": 95,
     "options": [],
     "note": null
    },
    {
     "name": "Türk Kahvesi / Dibek Kahvesi",
     "description": null,
     "price": 170,
     "options": [],
     "note": null
    },
    {
     "name": "Demleme Filtre Kahve",
     "description": null,
     "price": 180,
     "options": [],
     "note": null
    },
    {
     "name": "French Press Filtre Kahve",
     "description": null,
     "price": 240,
     "options": [],
     "note": null
    },
    {
     "name": "Nescafe",
     "description": null,
     "price": 180,
     "options": [],
     "note": null
    },
    {
     "name": "Sütlü Nescafe",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Sıcak Çikolata",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Sahlep (Mevsiminde)",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Ihlamur",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Kış Çayı",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Nane Limon",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Yeşil Çay",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Zencefil Limon",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "ESPRESSO BAZLI KAHVELER",
   "section": "icecekler",
   "items": [
    {
     "name": "Espresso",
     "description": null,
     "price": 170,
     "options": [],
     "note": null
    },
    {
     "name": "Double Espresso",
     "description": null,
     "price": 210,
     "options": [],
     "note": null
    },
    {
     "name": "Espresso Macchiato",
     "description": null,
     "price": 210,
     "options": [],
     "note": null
    },
    {
     "name": "Americano",
     "description": null,
     "price": 210,
     "options": [],
     "note": null
    },
    {
     "name": "Cappuccino",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Latte",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Flat White",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Mocha",
     "description": null,
     "price": 230,
     "options": [],
     "note": null
    },
    {
     "name": "Iced Americano",
     "description": null,
     "price": 230,
     "options": [],
     "note": null
    },
    {
     "name": "Iced Latte",
     "description": null,
     "price": 250,
     "options": [],
     "note": null
    },
    {
     "name": "Iced Mocha",
     "description": null,
     "price": 270,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "DOĞAL SOĞUK ÇAYLAR",
   "section": "icecekler",
   "items": [
    {
     "name": "Teakina Hibiskus – Orman Meyveli Demleme Çay",
     "description": null,
     "price": 140,
     "options": [],
     "note": null
    },
    {
     "name": "Teakina Şeftali – Zencefilli Demleme Çay",
     "description": null,
     "price": 140,
     "options": [],
     "note": null
    },
    {
     "name": "Teakina Elma – Tarçınlı Demleme Çay",
     "description": null,
     "price": 140,
     "options": [],
     "note": null
    },
    {
     "name": "Teakina Limon Otu – Naneli Demleme Çay",
     "description": null,
     "price": 140,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "LİMONATALAR",
   "section": "icecekler",
   "items": [
    {
     "name": "Limonata",
     "description": null,
     "price": 200,
     "options": [],
     "note": null
    },
    {
     "name": "Naneli Limonata",
     "description": null,
     "price": 230,
     "options": [],
     "note": null
    },
    {
     "name": "Çilekli Limonata",
     "description": null,
     "price": 230,
     "options": [],
     "note": null
    },
    {
     "name": "Ananaslı Limonata",
     "description": null,
     "price": 230,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "FROZEN & MILKSHAKE",
   "section": "icecekler",
   "items": [
    {
     "name": "Karadut & Karpuz",
     "description": null,
     "price": 280,
     "options": [],
     "note": null
    },
    {
     "name": "Kavun & Çilek",
     "description": null,
     "price": 280,
     "options": [],
     "note": null
    },
    {
     "name": "Yaban Mersini & Mango",
     "description": null,
     "price": 280,
     "options": [],
     "note": null
    },
    {
     "name": "Mango & Muz",
     "description": null,
     "price": 280,
     "options": [],
     "note": null
    },
    {
     "name": "Milkshake",
     "description": "Vanilya, çikolata, karamel, muz, çilek seçenekleri.",
     "price": 300,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "ITALIAN SODAS",
   "section": "icecekler",
   "items": [
    {
     "name": "Mint Lime",
     "description": "Nane, limon.",
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Strawberry",
     "description": "Çilek.",
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Blue Lime",
     "description": "Turunç, limon.",
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Black & Rasp Berry",
     "description": "Böğürtlen, frambuaz.",
     "price": 220,
     "options": [],
     "note": null
    }
   ]
  },
  {
   "name": "SOĞUK İÇECEKLER",
   "section": "icecekler",
   "items": [
    {
     "name": "Portakal Suyu Taze Sıkım",
     "description": null,
     "price": 200,
     "options": [],
     "note": null
    },
    {
     "name": "Nar Suyu (Mevsiminde)",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Nar-Portakal (Mevsiminde)",
     "description": null,
     "price": 220,
     "options": [],
     "note": null
    },
    {
     "name": "Maden Suyu",
     "description": null,
     "price": 60,
     "options": [],
     "note": null
    },
    {
     "name": "Meyveli Maden Suyu",
     "description": null,
     "price": 70,
     "options": [],
     "note": null
    },
    {
     "name": "Ayran",
     "description": null,
     "price": 70,
     "options": [],
     "note": null
    },
    {
     "name": "Maden Suyu & Limon",
     "description": null,
     "price": 100,
     "options": [],
     "note": null
    },
    {
     "name": "Coca-Cola Orijinal Tat",
     "description": null,
     "price": 120,
     "options": [],
     "note": null
    },
    {
     "name": "Coca-Cola Zero Sugar",
     "description": null,
     "price": 120,
     "options": [],
     "note": null
    },
    {
     "name": "Coca-Cola Light",
     "description": null,
     "price": 120,
     "options": [],
     "note": null
    },
    {
     "name": "Fanta",
     "description": null,
     "price": 120,
     "options": [],
     "note": null
    },
    {
     "name": "Cappy",
     "description": "Vişne, şeftali, karışık seçenekleri.",
     "price": 120,
     "options": [],
     "note": null
    },
    {
     "name": "Fuse Tea",
     "description": "Şeftali, mango-ananas seçenekleri.",
     "price": 120,
     "options": [],
     "note": null
    },
    {
     "name": "Su (Damla)",
     "description": null,
     "price": 50,
     "options": [],
     "note": null
    }
   ]
  }
 ]
}$json$::jsonb;
  v_actor constant text := 'Menü aktarımı 2026-12';
  v_env   text;
  c       jsonb;
  ci      bigint;
  it      jsonb;
  ii      bigint;
  v_cat   uuid;
  v_sec   uuid;
  sc      jsonb;
  v_res   jsonb;
  v_found integer;
begin
  select name into v_env from public.app_environment limit 1;
  if v_env is distinct from 'test' then
    raise exception 'Bu aktarım yalnız test projesi içindir (app_environment = %).', coalesce(v_env, 'yok');
  end if;

  -- the main categories first (matched by address), in the list's order
  for sc in select value from jsonb_array_elements(v_data->'sections') loop
    if exists (select 1 from public.qr_menu_sections where slug = sc->>'slug') then
      insert into qr_import_result values ('ana kategori', sc->>'name', sc->>'name', 'mevcut');
    else
      v_res := public.qr_menu_save_section(jsonb_build_object(
        'actor_account', 'merkez', 'actor', v_actor,
        'client_request_id', 'qrimp-s-' || (sc->>'slug'),
        'slug', sc->>'slug', 'name', sc->>'name', 'is_published', true, 'image', 'keep'));
      insert into qr_import_result values ('ana kategori', sc->>'name', sc->>'name',
        case when (v_res->>'duplicate')::boolean then 'mevcut' else 'eklendi' end);
    end if;
  end loop;

  for c, ci in select value, ordinality from jsonb_array_elements(v_data->'categories') with ordinality loop
    select id into v_sec from public.qr_menu_sections where slug = c->>'section';
    select id into v_cat from public.qr_menu_categories where lower(name) = lower(c->>'name');
    if found then
      insert into qr_import_result values ('kategori', c->>'name', c->>'name', 'mevcut');
    else
      v_res := public.qr_menu_save_category(jsonb_build_object(
        'actor_account', 'merkez', 'actor', v_actor,
        'client_request_id', 'qrimp-c-' || md5(c->>'name'),
        'name', c->>'name', 'section_id', v_sec, 'is_published', true));
      v_cat := (v_res->>'saved_id')::uuid;
      insert into qr_import_result values ('kategori', c->>'name', c->>'name',
        case when (v_res->>'duplicate')::boolean then 'mevcut' else 'eklendi' end);
    end if;

    for it, ii in select value, ordinality from jsonb_array_elements(c->'items') with ordinality loop
      if exists (select 1 from public.qr_menu_items where category_id = v_cat and lower(name) = lower(it->>'name')) then
        insert into qr_import_result values ('ürün', c->>'name', it->>'name', 'mevcut');
        continue;
      end if;
      v_res := public.qr_menu_save_item(jsonb_build_object(
        'actor_account', 'merkez', 'actor', v_actor,
        'client_request_id', 'qrimp-i-' || md5((c->>'name') || '|' || (it->>'name')),
        'category_id', v_cat,
        'name', it->>'name',
        'description', it->>'description',
        'price', it->'price',
        'options', it->'options',
        'note', it->>'note',
        'is_published', true,
        'image', 'keep',
        'position', ii));
      insert into qr_import_result values ('ürün', c->>'name', it->>'name',
        case when (v_res->>'duplicate')::boolean then 'mevcut' else 'eklendi' end);
    end loop;
  end loop;

  -- every listed main category, category and item is now in the database
  select count(*) into v_found
    from jsonb_array_elements(v_data->'sections') ss
    join public.qr_menu_sections qs on qs.slug = ss->>'slug';
  if v_found <> 5 then raise exception 'Doğrulama: % / 5 ana kategori bulundu; hiçbir şey kaydedilmedi.', v_found; end if;
  select count(*) into v_found
    from jsonb_array_elements(v_data->'categories') cc
    join public.qr_menu_categories qc on lower(qc.name) = lower(cc->>'name');
  if v_found <> 29 then raise exception 'Doğrulama: % / 29 kategori bulundu; hiçbir şey kaydedilmedi.', v_found; end if;
  select count(*) into v_found
    from jsonb_array_elements(v_data->'categories') cc
    join public.qr_menu_categories qc on lower(qc.name) = lower(cc->>'name')
    cross join lateral jsonb_array_elements(cc->'items') ci2
    join public.qr_menu_items qi on qi.category_id = qc.id and lower(qi.name) = lower(ci2->>'name');
  if v_found <> 201 then raise exception 'Doğrulama: % / 201 ürün bulundu; hiçbir şey kaydedilmedi.', v_found; end if;
end
$import$;

-- sonuç: bu çalıştırmada eklenen / zaten var olan, ve veritabanındaki toplamlar
select 'ana kategori' as kayit,
       count(*) filter (where result = 'eklendi') as eklenen,
       count(*) filter (where result = 'mevcut') as zaten_vardi
  from qr_import_result where kind = 'ana kategori'
union all
select 'kategori',
       count(*) filter (where result = 'eklendi') as eklenen,
       count(*) filter (where result = 'mevcut') as zaten_vardi
  from qr_import_result where kind = 'kategori'
union all
select 'ürün',
       count(*) filter (where result = 'eklendi'),
       count(*) filter (where result = 'mevcut')
  from qr_import_result where kind = 'ürün'
union all
select 'toplam ana kategori (veritabanı)', (select count(*) from public.qr_menu_sections), null
union all
select 'toplam kategori (veritabanı)', (select count(*) from public.qr_menu_categories), null
union all
select 'toplam ürün (veritabanı)', (select count(*) from public.qr_menu_items), null;
