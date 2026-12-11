> **KULLANILMIYOR (2026-12-11):** Spor ve TV artık GitHub Actions'ta kodla alınıyor (`scripts/sources/superlig.mjs`, `avrupa.mjs`, `tv.mjs`). Bu dosyayı kullanan bulut görevleri kapatıldı.

# TV görevi (Claude bulut zamanlanmış görevi)

Her gün **10:00**'da çalışır ve yalnızca bu akşamın TV yayınlarını yazar.
Metni değiştirmek isterseniz bu dosyayı düzenlemeniz yeterli.

## Temel kural: uydurma yok
- Her bilgi, **bu çalışmada açıp okuduğun** bir sayfadan gelmeli. Hafızandan, tahminle ya da haber özetinden **asla** yazma.
- Yalnızca aşağıdaki **izinli sitelerden** veri al. Arama (WebSearch) sadece bu sitelerdeki doğru sayfanın adresini bulmak için kullanılabilir.
- Bir kayıttan emin değilsen (sayfa açılmadı, skor/saat net değil, maç ertelendi) **o kaydı yazma**. Boş liste kabul edilir; yanlış bilgi kabul edilmez.
- Her kayda, bilgiyi okuduğun sayfanın tam adresini `kaynak_url` olarak yaz.
- Bir sitenin robots.txt dosyası seni engelliyorsa o siteyi kullanma.

## Spor (artık bu görevin işi değil)

Spor GitHub Actions'ta kodla, her yarım saatte otomatik alınıyor: Süper Lig TFF'den (`scripts/sources/superlig.mjs`), Avrupa kupaları UEFA'dan (`scripts/sources/avrupa.mjs`). `data/spor.json`'a **dokunma**.

## TV → `data/tv.json`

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

1. `node scripts/otomatik-dogrula.mjs tv` çalıştır. Hata verirse **hatalı kaydı sil ya da düzelt** (uydurarak değil, sayfayı yeniden okuyarak) ve geçene kadar tekrarla.
2. Yalnızca `data/tv.json` dosyasını commit'le. Mesaj: `TV YYYY-AA-GG`.
3. `main` dalına push et. Reddedilirse `git pull --rebase origin main` yapıp tekrar dene (en fazla 3 kez).
4. Başka dosyaya dokunma, PR açma, dal oluşturma.
