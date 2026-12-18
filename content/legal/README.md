# Yasal metinler

Her yasal metin bu klasörde kendi dosyasındadır. Metin eklemek için ilgili dosyayı açın ve metni
ilk satırdaki notun altına yapıştırın. Dosya boşken sitede "Bu metin hazırlanıyor." görünür.

| Dosya | Sitede görünen ad | Nerede kullanılır |
|---|---|---|
| `kvkk-aydinlatma-metni.md` | KVKK Aydınlatma Metni | Kayıt, sipariş/ödeme, iletişim ve özel pasta formları, footer |
| `gizlilik-politikasi.md` | Gizlilik Politikası | Footer |
| `cerez-politikasi.md` | Çerez Politikası | Çerez paneli, çerez tercihleri, footer |
| `uyelik-sozlesmesi.md` | Üyelik Sözleşmesi | Kayıt ve Google/Facebook ile üyelik tamamlama, footer |
| `mesafeli-satis-sozlesmesi.md` | Mesafeli Satış Sözleşmesi | Ödeme adımı, footer |
| `on-bilgilendirme-formu.md` | Ön Bilgilendirme Formu | Ödeme adımı, footer |
| `iptal-ve-iade-kosullari.md` | İptal ve İade Koşulları | Footer |
| `teslimat-kosullari.md` | Teslimat Koşulları | Footer |
| `ticari-elektronik-ileti-onay-metni.md` | Ticari Elektronik İleti Onay Metni | Hesabım › İletişim Tercihlerim, footer |
| `kvkk-basvuru-formu.md` | KVKK Başvuru Formu | Footer |
| `acik-riza-metni.md` | Açık Rıza Metni | Açık rıza kutusu (kullanım amacı belirlenince) |

Adlar ve sıra `src/lib/legal/documents.ts` dosyasındadır.

## Biçim

```
---
surum: 1.0
yururluk: 01.01.2027
---
## Ana başlık
### Alt başlık
Paragraflar arasında bir boş satır bırakın. **Kalın yazı** iki yıldızla.
- Madde işaretli liste
1. Numaralı liste
```

Üstteki `surum` / `yururluk` satırları isteğe bağlıdır; verilirse metnin altında gösterilir.

## Önemli

Metinlerin eklenmesi onay toplamayı kendiliğinden başlatmaz. Kutucuklar, metinler tamamlanıp
onayların sunucuda kayda alınması kurulana ve ayrıca onay verilene kadar önizleme modunda kalır
(`src/lib/legal/consent.ts` → `LEGAL_CONSENT_ACTIVE`).
