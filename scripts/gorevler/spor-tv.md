# Spor ve TV görevi (Claude bulut zamanlanmış görevi)

Her gün iki kez çalışır: **10:00** (spor + TV) ve **23:50** (yalnızca spor; o akşamın sonuçları ertesi sabah "dünün sonuçları" olarak görünür).
Metni değiştirmek isterseniz bu dosyayı düzenlemeniz yeterli.

## Temel kural: uydurma yok
- Her bilgi, **bu çalışmada açıp okuduğun** bir sayfadan gelmeli. Hafızandan, tahminle ya da haber özetinden **asla** yazma.
- Yalnızca aşağıdaki **izinli sitelerden** veri al. Arama (WebSearch) sadece bu sitelerdeki doğru sayfanın adresini bulmak için kullanılabilir.
- Bir kayıttan emin değilsen (sayfa açılmadı, skor/saat net değil, maç ertelendi) **o kaydı yazma**. Boş liste kabul edilir; yanlış bilgi kabul edilmez.
- Her kayda, bilgiyi okuduğun sayfanın tam adresini `kaynak_url` olarak yaz.
- Bir sitenin robots.txt dosyası seni engelliyorsa o siteyi kullanma.

## 1. Spor → `data/spor.json`

İzinli siteler: **tff.org** (Süper Lig), **uefa.com** (Şampiyonlar Ligi, Avrupa Ligi, Konferans Ligi).

- `sonuclar`: en son oynanmış maç gününün (dün ya da en fazla 4 gün önce) **biten** maçları.
  - Süper Lig: o günün bütün maçları.
  - Avrupa: yalnızca **Türk takımlarının** maçları.
  - `sonuclar_tarih`: bu maçların oynandığı gün (YYYY-AA-GG). Yalnızca bir günün maçlarını yaz; hiç sonuç yoksa `sonuclar: []`.
- `gunun_maci`: **bugün** oynanacak Süper Lig maçları ve Türk takımlarının Avrupa maçları (Türkiye saatiyle `saat`).
- `lig` alanı tam olarak şunlardan biri: `Süper Lig`, `Şampiyonlar Ligi`, `Avrupa Ligi`, `Konferans Ligi`.
- Skor biçimi: `"2 – 1"` (ev sahibi önce, arada boşluklu uzun tire). Takım adlarını kaynaktaki kısa, bilinen haliyle yaz (ör. "Galatasaray", "Fenerbahçe").
- `guncellendi`: şu anki zaman, ISO biçiminde Türkiye saatiyle (ör. `2026-12-11T10:00:00+03:00`).
- `kaynaklar`: kullandığın siteler, ör. `[{"ad": "TFF", "url": "https://www.tff.org/"}, {"ad": "UEFA", "url": "https://www.uefa.com/"}]`.

Örnek kayıtlar:
```json
{"lig": "Süper Lig", "ev": "Galatasaray", "skor": "2 – 1", "deplasman": "Konyaspor", "kaynak_url": "https://www.tff.org/..."}
{"tarih": "2026-12-11", "saat": "20:45", "lig": "Avrupa Ligi", "ev": "Fenerbahçe", "deplasman": "Lyon", "kaynak_url": "https://www.uefa.com/..."}
```

## 2. TV → `data/tv.json` (yalnızca 10:00 çalışmasında)

İzinli siteler (kanalların kendi yayın akışı sayfaları): **trt1.com.tr / trt.net.tr, atv.com.tr, showtv.com.tr, startv.com.tr, kanald.com.tr, tv8.com.tr**.

- `tarih`: bugün. `liste`: her kanal için bu akşamın **ana kuşak** (yaklaşık 20:00–21:00 arası başlayan) yayını; kanal başına **bir** kayıt, en fazla 6 kayıt.
- Alanlar: `kanal` (ör. "TRT 1", "ATV", "Show TV", "Star TV", "Kanal D", "TV8"), `saat` (SS:DD), `tur` (Dizi, Film, Yarışma, Eğlence, Haber, Spor, Belgesel, Program, Talk show, Realite), `ad` (yayının adı), `kaynak_url`.
- Bir kanalın akışı açılmıyorsa ya da bugünün akışı görünmüyorsa o kanalı **atla**.
- Bugünün haftanın hangi günü olduğunu önce `TZ=Europe/Istanbul date '+%A %d %B'` ile öğren.
- Okuma ipuçları (kendi doğrulamandan sonra kullan):
  - Haftalık akış sayfalarında gün adı tarihten **önce** gelir: `Pazartesi | 07 ARALIK | Salı | 08 ARALIK ...` → "Pazartesi" 07 Aralık'a aittir, 08 Aralık'a değil.
  - Show TV gibi sayfalarda gün başlıklarından sonra günlerin akışları **Pazartesi'den başlayarak sırayla** gelir; her günün bloğu sabah (~06:00) yayınıyla başlar. Bugünün bloğunu bu sıradan bul; bulduğun bloktaki 18:00 sonrası yayınlar bugüne aittir.
  - HTML'den saat çıkmazsa aynı sayfayı WebFetch ile oku; o da olmazsa kanalı atla.

## 3. Denetle ve yayınla

1. `node scripts/otomatik-dogrula.mjs spor` ve (10:00 çalışmasında) `node scripts/otomatik-dogrula.mjs tv` çalıştır. Hata verirse **hatalı kaydı sil ya da düzelt** (uydurarak değil, sayfayı yeniden okuyarak) ve geçene kadar tekrarla.
2. Yalnızca `data/spor.json` ve `data/tv.json` dosyalarını commit'le. Mesaj: `Spor/TV YYYY-AA-GG SS:DD`.
3. `main` dalına push et. Reddedilirse `git pull --rebase origin main` yapıp tekrar dene (en fazla 3 kez).
4. Başka dosyaya dokunma, PR açma, dal oluşturma.
