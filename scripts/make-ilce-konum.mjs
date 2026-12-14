// data/ilce-konum.json dosyasını üretir (tek seferlik; ilçe hava ve namaz sayfaları için ilçe merkez koordinatları).
// Kaynak: Open-Meteo konum arama servisi (GeoNames verisi, CC BY 4.0): https://open-meteo.com/en/docs/geocoding-api
// Eşleme kuralı: sonuç Türkiye'de olmalı, idari bölgesi (admin1) ilçenin bağlı olduğu il olmalı ve il merkezine
// 250 km'den yakın olmalı. Eşleşmeyen ilçe dosyaya YAZILMAZ (sayfası üretilmez); tahmin yapılmaz.
// "Merkez" ilçeler il merkezinin koordinatını alır. Adıyla bulunamayan yeni ilçelerde (ör. Efeler, Çukurova) o ilçenin
// sınırları içindeki (admin2) en büyük yerleşim alınır. Daha önce bulunanlar korunur; yalnızca eksikler sorgulanır.
// Kullanım: node scripts/make-ilce-konum.mjs
import fs from 'node:fs';

const iller = JSON.parse(fs.readFileSync(new URL('../data/iller.json', import.meta.url), 'utf8')).iller;
const norm = s => String(s || '').replace(/ (İli|İlçesi|Province|District)$/i, '').toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z]/g, '');
const km = (a, b, c, d) => { const R = 6371, r = x => x * Math.PI / 180, x = r(c - a), y = r(d - b);
  return 2 * R * Math.asin(Math.sqrt(Math.sin(x / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(y / 2) ** 2)); };
const bekle = ms => new Promise(r => setTimeout(r, ms));

async function ara(ad) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name: ad, count: '30', language: 'tr', countryCode: 'TR', format: 'json' }),
        { headers: { 'User-Agent': 'buguneoldu.com (ilce konum listesi)' }, signal: AbortSignal.timeout(20000) });
      if (r.status === 429) { await bekle(5000 * (i + 1)); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return (await r.json()).results || [];
    } catch (e) { if (i === 3) throw e; await bekle(2000); }
  }
  return [];
}
const SIRA = { PPLA: 0, PPLA2: 1, ADM2: 2, PPLA3: 3, PPL: 4 };

const onceki = fs.existsSync(new URL('../data/ilce-konum.json', import.meta.url)) ? JSON.parse(fs.readFileSync(new URL('../data/ilce-konum.json', import.meta.url), 'utf8')).iller : {};
const out = {}, eksik = [];
for (const il of iller) {
  out[il.slug] = {};
  for (const ilce of il.ilceler) {
    if (onceki[il.slug]?.[ilce.slug]) { out[il.slug][ilce.slug] = onceki[il.slug][ilce.slug]; continue; }
    if (/^merkez$/i.test(ilce.ad)) { out[il.slug][ilce.slug] = [il.lat, il.lon]; continue; }
    const adlar = [ilce.ad, ilce.ad.replace(/ Merkez$/i, '')];
    let iyi = null;
    for (const ad of adlar) {
      const s = (await ara(ad)).filter(x => norm(x.admin1) === norm(il.ad) && norm(x.name).includes(norm(ad).slice(0, 4))
        && km(il.lat, il.lon, x.latitude, x.longitude) < 250);
      s.sort((a, b) => (norm(a.name) === norm(ad) ? 0 : 1) - (norm(b.name) === norm(ad) ? 0 : 1) || (SIRA[a.feature_code] ?? 9) - (SIRA[b.feature_code] ?? 9) || (b.population || 0) - (a.population || 0));
      if (s[0]) { iyi = s[0]; break; }
      await bekle(150);
    }
    if (iyi) out[il.slug][ilce.slug] = [+iyi.latitude.toFixed(4), +iyi.longitude.toFixed(4)];
    else eksik.push(`${il.ad}/${ilce.ad}`);
    await bekle(150);
  }
  process.stdout.write(il.slug + ' ');
}
const toplam = Object.values(out).reduce((s, x) => s + Object.keys(x).length, 0);
fs.writeFileSync(new URL('../data/ilce-konum.json', import.meta.url), JSON.stringify({
  _kaynak: 'Open-Meteo konum arama (GeoNames, CC BY 4.0) · scripts/make-ilce-konum.mjs ile üretildi; [enlem, boylam]',
  iller: out,
}));
console.log(`\n${toplam} ilçe yazıldı; eşleşmeyen ${eksik.length}: ${eksik.join(', ')}`);
