# Bugün Ne Oldu — buguneoldu.com

Sabah tek bakışta okunan, reklamsız, Türkçe günlük özet sayfası. GitHub Pages'te çalışır; veriyi GitHub Actions günceller. Ek sunucu yoktur.

## Nasıl güncellerim?

Bilgisayara bir şey kurmanız gerekmez; GitHub'ın web sayfası yeterli. **Kaydettiğiniz anda site kendiliğinden güncellenir** (2–3 dakika sürer).

1. https://github.com/barkincan0604-coder/buguneoldu adresini açın ve giriş yapın.
2. `data` klasörüne, sonra `manual.json` dosyasına tıklayın.
3. Sağ üstteki **kalem simgesine** (Edit this file) tıklayın.
4. Değiştirmek istediğiniz bölümü düzenleyin. Her bölümün içindeki `_ornek` alanı doğru biçimi gösterir; onu kopyalayıp gerçek alanlara kendi bilginizi yazabilirsiniz.
5. Sağ üstte yeşil **Commit changes…** düğmesine, açılan pencerede yine **Commit changes**'a basın.
6. 2–3 dakika sonra buguneoldu.com'u yenileyin. İlerlemeyi depodaki **Actions** sekmesinden izleyebilirsiniz (yeşil tik = yayında).

**Dikkat edilecekler**
- Tarihler `2026-12-10` biçiminde (yıl-ay-gün). Ondalıklarda nokta: `199.90`.
- Her satırın sonundaki virgüller ve tırnaklar önemli. Bir hata yaparsanız Actions sekmesinde iş kırmızı olur ve site **eski hâliyle kalır** (bozulmaz); dosyayı düzeltip yeniden kaydetmeniz yeterli.
- Tarihi geçmiş bilgi sitede kendiliğinden gizlenir; eski kayıtları silmek zorunda değilsiniz.

**Hangi bölüm elle, hangisi otomatik?**

| Bölüm | Nasıl güncellenir |
|---|---|
| Döviz, altın, bitcoin, hava, namaz vakitleri, gündem (TRT Haber + AA, son 24 saatin en yeni 7 başlığı), tarihte bugün | Otomatik (GitHub Actions) |
| Akaryakıt | Otomatik, EPDK'dan günde 2 kez (05:30 ve ~16:30) |
| Burç | Otomatik, her sabah 05:30'da Claude (Sonnet) yazar → `data/burc.json`. O gün yazılmazsa `manual.json`'daki `burclar` gösterilir. Kurallar: `scripts/burc-gorevi.md` |
| Nöbetçi eczane | Otomatik, e-Devlet "TİTCK Nöbetçi Eczane Sorgulama" hizmetinden (05:30, 08:30, 18:30) → `data/eczane.json`. 81 il sorgulanır; e-Devlet'te kaydı olmayan 10 il (Artvin, Aydın, Burdur, Edirne, Eskişehir, Hakkari, Kayseri, Kilis, Malatya, Muş) bağlı oldukları eczacı odasının kendi nöbet sayfasından okunur. Konya'nın oda sitesi adres/telefonu yalnızca tarayıcıya veriyor; Konya gizli kalır |
| Spor | Otomatik, her yarım saatte: Süper Lig TFF'den (`scripts/sources/superlig.mjs`), Avrupa kupaları UEFA'dan — ertesi gün: ŞL'de günün bütün maçları (önce FB/GS), AL'de önce Beşiktaş + büyük kulüpler, KL'de yalnızca Trabzonspor (`scripts/sources/avrupa.mjs`) → `data/today.json > superlig, avrupa`. Dünün sonuçları + bugünün Süper Lig maçları/skorları |
| TV | Otomatik, 3 saatte bir ve gün başında: TRT 1, ATV, Show TV, Star TV, Kanal D, TV8'in kendi yayın akışı sayfalarından ana kuşak (20:00–21:30) yayını → `data/today.json > tv` (`scripts/sources/tv.mjs`). Her kanalda bugünün tarihi sayfadan doğrulanır; doğrulanamayan kanal atlanır. NOW robots.txt ile yasakladığı için yok |
| Market indirimleri | Otomatik, her gün: BİM Aktüel (son 7 günde başlayan aktüel günleri) ve ŞOK İndirimli Ürünler (eski/indirimli fiyatı yazanlar), önce gıda/temizlik → `data/today.json > market` (`scripts/sources/market.mjs`). A101/Migros/CarrefourSA bot korumalı, Hakmar indirim göstermiyor → yok |
| Günün atasözü | `data/manual.json > gunun_sozu` — 273 Türk atasözü, her gün sıradaki (yılın gününe göre). Değiştirmek için listeyi düzenleyin |
| BIST 100 | Kapalı (yasal ve ücretsiz kaynak yok) |

## Dosyalar

| Yol | Ne işe yarar |
|---|---|
| `index.html` | Ana sayfa. Veriyi `data/*.json` dosyalarından okur; boş ya da eski bölümün kartı gizlenir. |
| `hakkinda.html` | Hakkında, veri kaynakları ve gizlilik. |
| `data/today.json` | **Otomatik.** Döviz, altın, bitcoin, hava, namaz, gündem, tarihte bugün, akaryakıt. Elle düzenlemeyin. |
| `data/history.json` | **Otomatik.** Dünle farkı hesaplamak için son 30 TCMB bülteni. |
| `data/burc.json` | **Otomatik.** Günün burç yorumları (Claude bulut görevi). |
| `data/manual.json` | **Elle.** Günün atasözü listesi (+ otomatik bölümler için yedek alanlar). |
| `data/spor.json`, `data/tv.json`, `data/market.json` | **Kullanılmıyor** (eski bulut görevlerinin dosyaları; görevler kapatıldı). Spor, TV ve market artık `data/today.json` içinde, kodla. |
| `data/iller.json` | 81 il, 973 ilçe ([turkiye-api](https://github.com/ubeydeozdmr/turkiye-api), MIT). |
| `scripts/fetch.mjs` | Veri toplayıcı (`--full` / `--quick`). |
| `scripts/sources/akaryakit.mjs` | EPDK akaryakıt kaynağı. |
| `scripts/sources/eczane.mjs` | e-Devlet TİTCK nöbetçi eczane okuyucusu (iller sırayla, aralarda bekleme; onaylanmamış ya da ilçesi eşleşmeyen kayıt atılır). |
| `scripts/sources/eczane-oda.mjs` | e-Devlet'te kaydı olmayan iller için eczacı odası sayfaları (sayfada bugünün tarihi yoksa il atlanır; belde → ilçe bağlılıkları sabit listede). |
| `data/eczane.json` | **Otomatik.** Bugünün ve dünün nöbet listeleri. |
| `scripts/burc-gorevi.md`, `scripts/burc-dogrula.mjs` | Burç görevinin talimatı ve yayın öncesi denetimi. |
| `scripts/build.mjs` | Nöbetçi eczane sayfalarını (ilçe, il ve `/nobetci-eczane/` merkez sayfası; Google için schema.org yapısal verisiyle), il başına akaryakıt (`/akaryakit/`, EPDK verisi en çok 1 gün eskiyse) ve namaz vakti (`/namaz-vakitleri/`) sayfalarını, il başına hava durumu (`/hava-durumu/`), `/doviz-altin/` sayfasını, hepsine WhatsApp paylaş düğmesini ve `sitemap.xml`'i üretir. Listesi olmayan il sayfası `noindex`. |
| `app/` | **Bugünlük** Android uygulaması (Capacitor). `hazirla.mjs` ana sayfadan `www/` üretir (veri buguneoldu.com'dan okunur), `app.js` uygulamaya özel davranışlar: namaz vakti bildirimleri, konumdan il, paylaş, çevrimdışı. APK'yı `.github/workflows/android.yml` derler; simge kaynağı `app/magaza/simge.html`. |
| `scripts/indexnow.mjs`, `577b0cf2651c9944bf6a36e8e48a075c.txt` | Her sabahki tam güncellemeden sonra site haritasındaki adresleri IndexNow ile Bing ve Yandex'e bildirir. Anahtar dosyası gizli değildir, doğrulama için kökte yayımlanır. |
| `scripts/sablonlar/eczane.html`, `sayfa.html` | İlçe sayfası şablonu; il/merkez sayfaları için ortak şablon. |
| `404.html`, `manifest.webmanifest`, `icon-192/512.png` | Siteye özel "sayfa bulunamadı" sayfası ve "ana ekrana ekle" bilgileri. |
| `scripts/config.mjs` | Altın / BIST kaynağı açma-kapama. |
| `nobetci-eczane/` | **Otomatik üretilir**, elle düzenlemeyin. Yalnızca verisi olan ilçelere sayfa açılır. |

## Zamanlama

`.github/workflows/update.yml` (saatler Türkiye saati):
- 05:30: tam güncelleme (akaryakıt, namaz vakitleri, tarihte bugün dahil)
- 06:00–24:00, 30 dakikada bir: döviz, altın, bitcoin, hava, gündem; akaryakıt günde ikinci kez (~16:30)
- `main`'e her push'ta (ör. manual.json düzenlenince): sayfalar üretilir ve yayınlanır
- Actions sekmesinden "Run workflow" ile elle de çalıştırılabilir.

Burç görevi GitHub Actions'ta değil, Claude'un bulut zamanlanmış görevlerinde çalışır (Max planına dahil, ek ücret yok).

Bir kaynak hata verirse iş kırmızı görünür ama site son iyi veriyle yayında kalır. Veri değişmediyse commit atılmaz.

## Yerelde deneme

```
node scripts/fetch.mjs --full
node scripts/build.mjs
python -m http.server 8000   # sonra http://localhost:8000
```
