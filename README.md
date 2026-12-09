# Bugün Ne Oldu — buguneoldu.com

Sabah tek bakışta okunan, reklamsız, Türkçe günlük özet sayfası. GitHub Pages'te çalışır; veriyi GitHub Actions günceller. Ek sunucu yoktur.

## Dosyalar

| Yol | Ne işe yarar |
|---|---|
| `index.html` | Ana sayfa. Veriyi `data/*.json` dosyalarından okur; boş ya da eski bölümün kartı gizlenir. |
| `hakkinda.html` | Hakkında, veri kaynakları ve gizlilik. |
| `data/today.json` | **Otomatik.** Döviz, bitcoin, hava, namaz, gündem, tarihte bugün. Elle düzenlemeyin. |
| `data/history.json` | **Otomatik.** Dünle farkı hesaplamak için son 30 TCMB bülteni. |
| `data/manual.json` | **Elle.** Akaryakıt, nöbetçi eczane, Süper Lig, TV, market, burç, günün sözü. Nasıl doldurulacağı dosyanın içinde yazıyor. |
| `data/iller.json` | 81 il, 973 ilçe ([turkiye-api](https://github.com/ubeydeozdmr/turkiye-api), MIT). |
| `scripts/fetch.mjs` | Veri toplayıcı (`--full` / `--quick`). |
| `scripts/build.mjs` | Nöbetçi eczane sayfalarını ve `sitemap.xml`'i üretir. |
| `scripts/config.mjs` | Altın / BIST kaynağı açma-kapama. |
| `nobetci-eczane/` | **Otomatik üretilir**, elle düzenlemeyin. |

## Zamanlama

`.github/workflows/update.yml`:
- 05:30 TSİ: tam güncelleme
- 06:00–24:00 TSİ, 30 dakikada bir: döviz, bitcoin, hava, gündem
- `main`'e her push'ta (ör. manual.json düzenlenince): sayfalar üretilir ve yayınlanır
- Actions sekmesinden "Run workflow" ile elle de çalıştırılabilir.

Bir kaynak hata verirse iş kırmızı görünür ama site son iyi veriyle yayında kalır. Veri değişmediyse commit atılmaz.

## manual.json nasıl güncellenir?

GitHub'da `data/manual.json` → kalem simgesi → düzenle → "Commit changes". Birkaç dakika içinde site güncellenir.
Her bölümdeki `_ornek` alanı biçimi gösterir ve sitede görünmez. Tarihler `YYYY-AA-GG`.

## Yerelde deneme

```
node scripts/fetch.mjs --full
node scripts/build.mjs
python -m http.server 8000   # sonra http://localhost:8000
```
