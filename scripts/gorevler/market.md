> **KULLANILMIYOR (2026-12-11):** Market artık GitHub Actions'ta kodla alınıyor (`scripts/sources/market.mjs`). Bu dosyayı kullanan bulut görevi kapatıldı.

# Market indirimleri görevi (Claude bulut zamanlanmış görevi)

Haftada iki kez çalışır: **Pazartesi ve Perşembe 08:00** (A101 ve ŞOK'un aktüel günlerine göre).
Metni değiştirmek isterseniz bu dosyayı düzenlemeniz yeterli.

## Temel kural: uydurma yok
- Her ürün ve fiyat, **bu çalışmada açıp okuduğun** marketin kendi sayfasından gelmeli. Hafızandan ya da tahminle **asla** yazma.
- İzinli siteler: **a101.com.tr** ve **sokmarket.com.tr** (marketlerin kendi aktüel/kampanya sayfaları). Arama (WebSearch) sadece bu sitelerdeki doğru sayfayı bulmak için kullanılabilir. BİM'i kullanma.
- Fiyatı, kampanya tarihini ya da ürün adını net okuyamadığın ürünü **yazma**. Boş liste kabul edilir; yanlış bilgi kabul edilmez.
- Bir sitenin robots.txt dosyası seni engelliyorsa o siteyi kullanma.

## `data/market.json`

- `liste`: şu an geçerli (ya da bu hafta başlayacak) aktüel kampanyalardan, geniş kitleyi ilgilendiren **en fazla 8 ürün** (her marketten en fazla 4). Gıda, temizlik ve küçük ev aletleri öncelikli.
- Alanlar:
  - `market`: `"A101"` ya da `"ŞOK"`
  - `urun`: kısa ürün adı (marka + ürün, ör. "Arçelik çay makinesi")
  - `gun`: kısa açıklama (ör. "Perşembe aktüel", "Hafta sonu")
  - `fiyat`: TL, sayı (ör. `1299.9`)
  - `eski_fiyat`: sayfada üstü çizili eski fiyat varsa sayı, yoksa alanı hiç yazma
  - `baslangic`, `bitis`: kampanyanın geçerli olduğu ilk ve son gün (YYYY-AA-GG). Bitiş sayfada yazmıyorsa: A101/ŞOK aktüel ürünleri için "stoklarla sınırlı" olduğundan başlangıçtan itibaren **7 gün** yaz.
  - `kaynak_url`: ürünü gördüğün sayfanın tam adresi
- `guncellendi`: şu anki zaman, ISO biçiminde Türkiye saatiyle.
- `kaynaklar`: ör. `[{"ad": "A101 Aktüel", "url": "https://www.a101.com.tr/..."}, {"ad": "ŞOK Aktüel", "url": "https://www.sokmarket.com.tr/..."}]`

## Denetle ve yayınla

1. `node scripts/otomatik-dogrula.mjs market` çalıştır. Hata verirse hatalı ürünü sil ya da sayfayı yeniden okuyarak düzelt; geçene kadar tekrarla.
2. Yalnızca `data/market.json` dosyasını commit'le. Mesaj: `Market YYYY-AA-GG`.
3. `main` dalına push et. Reddedilirse `git pull --rebase origin main` yapıp tekrar dene (en fazla 3 kez).
4. Başka dosyaya dokunma, PR açma, dal oluşturma.
