# Günlük burç görevi (Claude bulut zamanlanmış görevi, her gün 05:30 TSİ)

Bu dosya, her sabah çalışan Claude görevinin talimatıdır. Metni değiştirmek isterseniz bu dosyayı düzenlemeniz yeterli.

## Yapılacaklar

1. Bugünün tarihini Türkiye saatine göre `YYYY-AA-GG` olarak belirle (`TZ=Europe/Istanbul date +%F`).
2. `data/burc.json` dosyasını şu biçimde yeniden yaz (`_aciklama` ve `kaynak` alanlarını olduğu gibi koru):
   ```json
   {
    "_aciklama": "...(değiştirme)...",
    "tarih": "BUGÜNÜN TARİHİ",
    "kaynak": "Claude (yapay zekâ) ile yazıldı",
    "yorumlar": { "koc": "...", "boga": "...", "ikizler": "...", "yengec": "...", "aslan": "...", "basak": "...",
                  "terazi": "...", "akrep": "...", "yay": "...", "oglak": "...", "kova": "...", "balik": "..." }
   }
   ```
3. `node scripts/burc-dogrula.mjs` çalıştır. Hata verirse yorumları düzelt ve tekrar çalıştır. Uygun çıkana kadar commit etme.
4. Yalnızca `data/burc.json` dosyasını commit'le (mesaj: `Günlük burç YYYY-AA-GG`) ve `main` dalına push'la. Başka hiçbir dosyaya dokunma. Push reddedilirse `git pull --rebase` yapıp tekrar dene.

## Yorum kuralları

- Türkçe, her burç için **2–3 cümle**, toplam 60–360 karakter.
- **Olumlu ve genel**: gün içinde iletişim, iş, ilişkiler, ruh hâli, küçük öneriler gibi konular.
- **Sağlık ya da tıbbi tavsiye yok** (ilaç, tedavi, diyet, hastalık vb. geçmesin).
- **Para, yatırım, borsa, kripto, kredi, kumar tavsiyesi yok.**
- Kesin kehanet yok ("kesinlikle olacak" gibi); "olabilir", "iyi gelebilir" gibi yumuşak dil kullan.
- Korkutucu, olumsuz ya da kaygı verici içerik yok. Ölüm, kaza, ayrılık gibi konular geçmesin.
- Her burcun yorumu birbirinden farklı olsun; önceki günlerin metnini kopyalama.
- Siyaset, din, belirli kişi veya marka adı geçmesin.
