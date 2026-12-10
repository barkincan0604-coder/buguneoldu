// Nöbetçi eczane sayfalarını ve sitemap.xml'i üretir. Node 20+; dış bağımlılık yok.
//   node scripts/build.mjs
// - Yalnızca eczane verisi olan ilçeler (data/eczane.json ya da data/manual.json) için /nobetci-eczane/{il}/{ilce}.html üretilir.
// - nobetci-eczane/ klasörü her seferinde baştan üretilir (verisi kaldırılan ilçenin sayfası da kalkar).
import fs from 'node:fs';
import { SITE_URL } from './config.mjs';

const ROOT = new URL('../', import.meta.url);
const P = f => new URL(f, ROOT);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = x => (typeof x === 'string' ? x.trim() : typeof x === 'number' ? String(x) : '');
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());

const readJSON = (f, fb) => { try { return JSON.parse(fs.readFileSync(P(f), 'utf8')); } catch (e) { console.error(`${f} okunamadı: ${e.message}`); return fb; } };
const iller = readJSON('data/iller.json', { iller: [] }).iller;
const manual = readJSON('data/manual.json', {});
const sablon = fs.readFileSync(P('scripts/sablonlar/eczane.html'), 'utf8');

// Türkçe ekler: Ankara'da / İzmir'de / Muş'ta ; Ankara'nın / İzmir'in / Muş'un
const sonUnlu = s => (s.toLocaleLowerCase('tr').match(/[aeıioöuü](?=[^aeıioöuü]*$)/) || ['a'])[0];
const bulunma = s => { const l = s.toLocaleLowerCase('tr'); return `${s}'${/[çfhkpsşt]$/.test(l) ? 't' : 'd'}${'aıou'.includes(sonUnlu(s)) ? 'a' : 'e'}`; };
const tamlayan = s => {
  const v = sonUnlu(s), u = { a: 'ı', ı: 'ı', e: 'i', i: 'i', o: 'u', u: 'u', ö: 'ü', ü: 'ü' }[v];
  return `${s}'${/[aeıioöuü]$/.test(s.toLocaleLowerCase('tr')) ? 'n' : ''}${u}n`;
};
const tarihYazi = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long', timeZone: 'UTC' });

// ---- eczane sayfaları ----
const outDir = P('nobetci-eczane/');
fs.rmSync(outDir, { recursive: true, force: true });

// Kaynaklar: data/eczane.json (otomatik, oda siteleri) + data/manual.json > eczaneler (elle).
// Bir il otomatik listede varsa o il için otomatik liste kullanılır; yoksa elle girilen.
// Otomatik listede en yeni gün (bugün; yoksa dün) alınır. Her il kendi tarihi ve kaynağıyla sayfalanır.
const auto = readJSON('data/eczane.json', {});
const ilListeleri = {}; // ilSlug → { tarih, kaynak:{ad,url}, ilceler }
{
  const ecz = isObj(manual.eczaneler) ? manual.eczaneler : {};
  const mt = /^\d{4}-\d\d-\d\d$/.test(str(ecz.tarih)) ? ecz.tarih : null;
  if (mt && isObj(ecz.liste)) for (const [il, ilceler] of Object.entries(ecz.liste))
    if (isObj(ilceler)) ilListeleri[il] = { tarih: mt, kaynak: { ad: str(ecz.kaynak) || 'elle derlendi' }, ilceler };
  const gunler = isObj(auto.gunler) ? Object.keys(auto.gunler).filter(g => /^\d{4}-\d\d-\d\d$/.test(g) && g <= today).sort() : [];
  const g = gunler.pop();
  if (g) for (const [il, v] of Object.entries(auto.gunler[g] || {}))
    if (isObj(v?.ilceler) && (!ilListeleri[il] || ilListeleri[il].tarih <= g)) ilListeleri[il] = { tarih: g, kaynak: v.kaynak || {}, ilceler: v.ilceler };
}
const sayfalar = [];
const uyari = [];

{
  for (const [ilSlug, { tarih, kaynak, ilceler: ilceMap }] of Object.entries(ilListeleri)) {
    const il = iller.find(x => x.slug === ilSlug);
    if (!il) { uyari.push(`Bilinmeyen il: ${ilSlug}`); continue; }
    const kaynakHtml = kaynak.url && /^https:\/\//.test(kaynak.url) ? `<a href="${esc(kaynak.url)}" rel="noopener">${esc(kaynak.ad)}</a>` : esc(kaynak.ad || 'elle derlendi');
    const ilceler = Object.entries(ilceMap)
      .map(([slug, list]) => ({ ilce: il.ilceler.find(x => x.slug === slug), slug, list: (Array.isArray(list) ? list : []).filter(p => str(p?.ad)) }))
      .filter(x => { if (!x.ilce) uyari.push(`Bilinmeyen ilçe: ${ilSlug}/${x.slug}`); return x.ilce && x.list.length; });

    for (const { ilce, list } of ilceler) {
      const kart = list.map(p => {
        const tel = str(p.tel), dig = tel.replace(/[^\d+]/g, '');
        const adres = str(p.adres) || `${ilce.ad} / ${il.ad}`;
        const harita = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${str(p.ad)} ${adres}${/\/\s*\S+$/.test(adres) ? '' : `, ${ilce.ad} / ${il.ad}`}`);
        return `<article class="ph"><b class="disp">${esc(p.ad)}</b><div class="addr">${esc(adres)}</div>${str(p.not) ? `<div class="not">${esc(p.not)}</div>` : ''}${tel ? `<div class="tel">${esc(tel)}</div>` : ''}
<div class="acts">${dig ? `<a class="call" href="tel:${esc(dig)}">Ara</a>` : ''}<a class="map" href="${esc(harita)}" target="_blank" rel="noopener">Yol tarifi</a></div></article>`;
      }).join('\n');
      const diger = ilceler.filter(x => x.ilce.slug !== ilce.slug);
      const digerHtml = diger.length
        ? `<section class="card" aria-labelledby="h-o">\n<h2 class="lbl" id="h-o" style="margin:0">${esc(tamlayan(il.ad))} diğer ilçeleri</h2>\n<div class="ilce">\n${diger.map(x => `<a href="${esc(x.ilce.slug)}.html">${esc(x.ilce.ad)}</a>`).join('')}\n</div>\n</section>`
        : '';
      const yol = `nobetci-eczane/${il.slug}/${ilce.slug}.html`;
      const html = sablon
        .replaceAll("{{ILCE}}'de", esc(bulunma(ilce.ad)))
        .replaceAll('{{IL}}', esc(il.ad))
        .replaceAll('{{ILCE}}', esc(ilce.ad))
        .replaceAll('{{URL}}', `${SITE_URL}/${yol}`)
        .replaceAll('{{SITE}}', SITE_URL)
        .replaceAll('{{TARIH_YAZI}}', esc(tarihYazi(tarih)))
        .replaceAll('{{TARIH}}', tarih)
        .replaceAll('{{KAYNAK}}', kaynakHtml)
        .replace('{{LISTE}}', () => kart)
        .replace('{{DIGER}}', () => digerHtml);
      fs.mkdirSync(P(`nobetci-eczane/${il.slug}/`), { recursive: true });
      fs.writeFileSync(P(yol), html);
      sayfalar.push({ yol, tarih });
    }
  }
}

// ---- sitemap.xml ----
const urls = [
  { loc: `${SITE_URL}/`, lastmod: today, freq: 'hourly', pr: '1.0' },
  { loc: `${SITE_URL}/hakkinda.html`, lastmod: null, freq: 'monthly', pr: '0.3' },
  ...sayfalar.map(s => ({ loc: `${SITE_URL}/${s.yol}`, lastmod: s.tarih, freq: 'daily', pr: '0.6' })),
];
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<changefreq>${u.freq}</changefreq><priority>${u.pr}</priority></url>`).join('\n')}
</urlset>
`;
const eski = fs.existsSync(P('sitemap.xml')) ? fs.readFileSync(P('sitemap.xml'), 'utf8') : '';
// İçerik aynıysa dosyaya dokunma (gereksiz commit olmasın)
if (eski !== xml) fs.writeFileSync(P('sitemap.xml'), xml);

uyari.forEach(u => console.warn('Uyarı: ' + u));
console.log(`${sayfalar.length} eczane sayfası üretildi; sitemap'te ${urls.length} adres var.`);
