// Bulut görevlerinin yazdığı data/spor.json, data/tv.json, data/market.json dosyalarını yayından önce denetler.
//   node scripts/otomatik-dogrula.mjs spor|tv|market
// Hata varsa 1 koduyla çıkar; o dosya commit'lenmemelidir.
import fs from 'node:fs';

const tur = process.argv[2];
if (!['spor', 'tv', 'market'].includes(tur)) { console.error('kullanım: node scripts/otomatik-dogrula.mjs spor|tv|market'); process.exit(2); }

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
const gunFark = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);
const ISO = /^\d{4}-\d{2}-\d{2}$/, SAAT = /^([01]\d|2[0-3]):[0-5]\d$/;
const yazi = (v, min = 1, max = 120) => typeof v === 'string' && v.trim().length >= min && v.trim().length <= max && v === v.trim();

const ALAN = {
  spor: ['tff.org', 'uefa.com'],
  tv: ['trt1.com.tr', 'trt.net.tr', 'atv.com.tr', 'showtv.com.tr', 'startv.com.tr', 'kanald.com.tr', 'tv8.com.tr'],
  market: ['a101.com.tr', 'sokmarket.com.tr'],
};
const urlUygun = u => {
  try { const x = new URL(u); return x.protocol === 'https:' && ALAN[tur].some(d => x.hostname === d || x.hostname.endsWith('.' + d)); }
  catch { return false; }
};

const hata = [];
let j;
try { j = JSON.parse(fs.readFileSync(new URL(`../data/${tur}.json`, import.meta.url), 'utf8')); }
catch (e) { console.error(`${tur}.json geçerli JSON değil:`, e.message); process.exit(1); }

const kaynaklar = Array.isArray(j.kaynaklar) ? j.kaynaklar : null;
if (!kaynaklar) hata.push('kaynaklar dizi değil');
else kaynaklar.forEach((k, i) => { if (!yazi(k?.ad, 2, 60) || !urlUygun(k?.url)) hata.push(`kaynaklar[${i}]: ad/url uygun değil (izinli alanlar: ${ALAN[tur].join(', ')})`); });

function kayitUrl(k, yer) { if (!urlUygun(k.kaynak_url)) hata.push(`${yer}: kaynak_url izinli alanlarda değil`); }

if (tur === 'spor') {
  const LIG = ['Süper Lig', 'Şampiyonlar Ligi', 'Avrupa Ligi', 'Konferans Ligi'];
  if (!String(j.guncellendi).startsWith(TODAY)) hata.push(`guncellendi bugün (${TODAY}) değil`);
  const s = Array.isArray(j.sonuclar) ? j.sonuclar : (hata.push('sonuclar dizi değil'), []);
  const g = Array.isArray(j.gunun_maci) ? j.gunun_maci : (hata.push('gunun_maci dizi değil'), []);
  if (s.length) {
    if (!ISO.test(j.sonuclar_tarih)) hata.push('sonuclar_tarih YYYY-AA-GG değil');
    else { const f = gunFark(TODAY, j.sonuclar_tarih); if (f < 0 || f > 4) hata.push('sonuclar_tarih bugün ile 4 gün öncesi arasında olmalı'); }
  }
  if (s.length > 20) hata.push('en fazla 20 sonuç');
  if (g.length > 12) hata.push('en fazla 12 maç');
  const ciftler = new Set();
  s.forEach((m, i) => {
    const y = `sonuclar[${i}]`;
    if (!LIG.includes(m.lig)) hata.push(`${y}: lig "${m.lig}" izinli değil`);
    if (!yazi(m.ev, 2, 40) || !yazi(m.deplasman, 2, 40) || m.ev === m.deplasman) hata.push(`${y}: takım adları uygun değil`);
    if (!/^\d{1,2} – \d{1,2}$/.test(m.skor)) hata.push(`${y}: skor "${m.skor}" biçimi "2 – 1" olmalı`);
    const c = m.ev + '|' + m.deplasman; if (ciftler.has(c)) hata.push(`${y}: aynı maç iki kez`); ciftler.add(c);
    kayitUrl(m, y);
  });
  g.forEach((m, i) => {
    const y = `gunun_maci[${i}]`;
    if (m.tarih !== TODAY) hata.push(`${y}: tarih bugün değil`);
    if (!SAAT.test(m.saat)) hata.push(`${y}: saat SS:DD değil`);
    if (!LIG.includes(m.lig)) hata.push(`${y}: lig "${m.lig}" izinli değil`);
    if (!yazi(m.ev, 2, 40) || !yazi(m.deplasman, 2, 40) || m.ev === m.deplasman) hata.push(`${y}: takım adları uygun değil`);
    kayitUrl(m, y);
  });
}

if (tur === 'tv') {
  const TUR = ['Dizi', 'Film', 'Yarışma', 'Eğlence', 'Haber', 'Spor', 'Belgesel', 'Program', 'Talk show', 'Realite'];
  if (j.tarih !== TODAY) hata.push(`tarih bugün (${TODAY}) değil`);
  const l = Array.isArray(j.liste) ? j.liste : (hata.push('liste dizi değil'), []);
  if (l.length > 10) hata.push('en fazla 10 yayın');
  const kanallar = new Set();
  l.forEach((x, i) => {
    const y = `liste[${i}]`;
    if (!yazi(x.kanal, 2, 20)) hata.push(`${y}: kanal uygun değil`);
    if (!yazi(x.ad, 2, 80)) hata.push(`${y}: ad uygun değil`);
    if (!SAAT.test(x.saat) || x.saat < '18:00') hata.push(`${y}: saat 18:00–23:59 arasında SS:DD olmalı`);
    if (!TUR.includes(x.tur)) hata.push(`${y}: tür "${x.tur}" (izinli: ${TUR.join(', ')})`);
    if (kanallar.has(x.kanal)) hata.push(`${y}: ${x.kanal} iki kez (kanal başına bir ana kuşak yayını)`); kanallar.add(x.kanal);
    kayitUrl(x, y);
  });
}

if (tur === 'market') {
  if (!String(j.guncellendi).startsWith(TODAY)) hata.push(`guncellendi bugün (${TODAY}) değil`);
  const l = Array.isArray(j.liste) ? j.liste : (hata.push('liste dizi değil'), []);
  if (l.length > 10) hata.push('en fazla 10 ürün');
  l.forEach((x, i) => {
    const y = `liste[${i}]`;
    if (!['A101', 'ŞOK'].includes(x.market)) hata.push(`${y}: market A101 ya da ŞOK olmalı`);
    if (!yazi(x.urun, 3, 70)) hata.push(`${y}: ürün adı uygun değil`);
    if (!yazi(x.gun, 3, 30)) hata.push(`${y}: gun (ör. "Perşembe aktüel") uygun değil`);
    if (typeof x.fiyat !== 'number' || !(x.fiyat > 0 && x.fiyat < 200000)) hata.push(`${y}: fiyat sayı değil ya da akla yatkın değil`);
    if (x.eski_fiyat != null && !(typeof x.eski_fiyat === 'number' && x.eski_fiyat > x.fiyat)) hata.push(`${y}: eski_fiyat fiyattan büyük bir sayı olmalı`);
    if (!ISO.test(x.baslangic) || !ISO.test(x.bitis) || x.baslangic > x.bitis) hata.push(`${y}: baslangic/bitis uygun değil`);
    else { if (x.bitis < TODAY) hata.push(`${y}: kampanya bitmiş`); if (gunFark(x.bitis, x.baslangic) > 21) hata.push(`${y}: kampanya 21 günden uzun`); }
    kayitUrl(x, y);
  });
}

if (hata.length) { console.error(`${tur}.json REDDEDİLDİ:\n- ` + hata.join('\n- ')); process.exit(1); }
console.log(`${tur}.json uygun (${TODAY})`);
