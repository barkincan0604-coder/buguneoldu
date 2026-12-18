// IndexNow: site haritasındaki adresleri Bing, Yandex ve diğer IndexNow arama motorlarına bildirir.
// Anahtar gizli değildir; doğrulama için sitenin kökünde {anahtar}.txt olarak yayımlanır (IndexNow kuralı).
// Google IndexNow kullanmaz; Google için Search Console'daki site haritası yeterlidir.
import fs from 'node:fs';

const ANAHTAR = '577b0cf2651c9944bf6a36e8e48a075c';
const HOST = 'buguneoldu.com';

const KOK = new URL('../', import.meta.url); // sitemap.xml yalnızca dizindir; adresler sitemap-{bölüm}.xml dosyalarında
const xml = fs.readdirSync(KOK).filter(f => /^sitemap-[a-z-]+\.xml$/.test(f)).map(f => fs.readFileSync(new URL(f, KOK), 'utf8')).join('\n');
const urller = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].replace(/&amp;/g, '&')).filter(u => u.startsWith(`https://${HOST}/`));
if (!urller.length) { console.log('Site haritasında adres yok, bildirim atlandı.'); process.exit(0); }

// Bir istekte en çok 10.000 adres
for (let i = 0; i < urller.length; i += 10000) {
  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: HOST, key: ANAHTAR, keyLocation: `https://${HOST}/${ANAHTAR}.txt`, urlList: urller.slice(i, i + 10000) }),
    signal: AbortSignal.timeout(30000),
  });
  // 200/202 kabul; 422/429 vb. yayını etkilemez, yalnızca uyarı
  console.log(`IndexNow: ${urller.slice(i, i + 10000).length} adres → HTTP ${res.status}`);
  if (!res.ok) console.log('::warning::IndexNow bildirimi kabul edilmedi: HTTP ' + res.status + ' ' + (await res.text()).slice(0, 200));
}
