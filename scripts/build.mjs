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
const sablonSayfa = fs.readFileSync(P('scripts/sablonlar/sayfa.html'), 'utf8');
const EDEVLET = 'https://www.turkiye.gov.tr/saglik-titck-nobetci-eczane-sorgulama';
// JSON-LD (Google için yapısal veri); </script> kaçışı
const jsonld = o => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...o }).replace(/</g, '\\u003c')}</script>`;
const kirinti = adimlar => ({ '@type': 'BreadcrumbList', itemListElement: adimlar.map(([ad, url], i) => ({ '@type': 'ListItem', position: i + 1, name: ad, item: url })) });
const telE164 = t => { const d = str(t).replace(/\D/g, ''); return /^0\d{10}$/.test(d) ? '+90' + d.slice(1) : undefined; };
const eczaneLD = (p, ilce, il) => ({
  '@type': 'Pharmacy', name: str(p.ad),
  ...(telE164(p.tel) ? { telephone: telE164(p.tel) } : {}),
  address: { '@type': 'PostalAddress', ...(str(p.adres) ? { streetAddress: str(p.adres) } : {}), addressLocality: ilce.ad, addressRegion: il.ad, addressCountry: 'TR' },
});
const kaynakBilgi = k => /turkiye\.gov\.tr/.test(k?.url || '')
  ? "Liste e-Devlet'ten alınır (Türk Eczacıları Birliği kayıtları, il sağlık müdürlüğü onaylı)."
  : `Liste ${esc(k?.ad || 'eczacı odası')} tarafından yayımlanan resmî nöbet sayfasından alınır.`;
const BILGI_SON = ' Her eczanenin nöbet saatleri altında yazar. Nöbetlerde zorunlu değişiklik olabileceğinden gitmeden önce eczaneyi arayın.';
// Liste tarihine göre "Nöbette / Bu gece / Eski liste" rozeti (ilçe şablonundaki betiğin aynısı)
const nobetBetigi = (tarih, tarihYazi) => `<script>
(function () {
  const NOBET = '${tarih}';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'}).formatToParts(new Date()).map(x => [x.type, x.value]));
  const today = \`\${p.year}-\${p.month}-\${p.day}\`, h = +p.hour;
  const d = new Date(today + 'T12:00:00Z'); if (h < 9) d.setUTCDate(d.getUTCDate() - 1);
  const gecerli = d.toISOString().slice(0, 10);
  const s = document.getElementById('state'); if (!s) return;
  if (NOBET === gecerli) { s.textContent = h >= 9 && h < 19 ? 'Bu gece' : 'Nöbette'; return; }
  s.textContent = NOBET > gecerli ? 'Yaklaşan nöbet' : 'Eski liste';
  if (NOBET < gecerli) { const st = document.getElementById('stale'); st.textContent = 'Bu liste ${tarihYazi} nöbetine aittir; bugünün listesi henüz eklenmedi. Lütfen eczaneyi arayarak teyit edin.'; st.hidden = false; }
})();
</script>`;
const sayfaYaz = (yol, { baslik, aciklama, crumb, govde, ld = '', script = '', noindex = false }) => {
  const html = sablonSayfa
    .replaceAll('{{BASLIK}}', esc(baslik)).replaceAll('{{ACIKLAMA}}', esc(aciklama))
    .replaceAll('{{URL}}', `${SITE_URL}/${yol.replace(/index\.html$/, '')}`).replaceAll('{{SITE}}', SITE_URL)
    .replace('{{JSONLD}}', () => (noindex ? '<meta name="robots" content="noindex">\n' : '') + ld)
    .replace('{{CRUMB}}', () => crumb).replace('{{GOVDE}}', () => govde).replace('{{SCRIPT}}', () => script);
  fs.mkdirSync(new URL('.', P(yol)), { recursive: true });
  fs.writeFileSync(P(yol), html);
};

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
const ilOzet = {}; // ilSlug → { tarih, kaynak, kaynakHtml, ilceler }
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
      const digerHtml = `<section class="card" aria-labelledby="h-o">\n<h2 class="lbl" id="h-o" style="margin:0">${esc(tamlayan(il.ad))} diğer ilçeleri</h2>\n${diger.length ? `<div class="ilce">\n${diger.map(x => `<a href="${esc(x.ilce.slug)}.html">${esc(x.ilce.ad)}</a>`).join('')}\n</div>\n` : ''}<a href="./" style="font-weight:600;text-decoration:none">Tüm ${esc(il.ad)} nöbetçi eczaneleri →</a>\n</section>`;
      const ld = jsonld({ '@graph': [
        kirinti([['Ana sayfa', `${SITE_URL}/`], ['Nöbetçi eczaneler', `${SITE_URL}/nobetci-eczane/`], [il.ad, `${SITE_URL}/nobetci-eczane/${il.slug}/`], [ilce.ad, `${SITE_URL}/nobetci-eczane/${il.slug}/${ilce.slug}.html`]]),
        { '@type': 'ItemList', name: `${ilce.ad} nöbetçi eczaneler (${tarih})`, itemListElement: list.map((p, i) => ({ '@type': 'ListItem', position: i + 1, item: eczaneLD(p, ilce, il) })) },
      ] });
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
        .replace('{{JSONLD}}', () => ld)
        .replace('{{BILGI}}', () => kaynakBilgi(kaynak) + BILGI_SON)
        .replace('{{LISTE}}', () => kart)
        .replace('{{DIGER}}', () => digerHtml);
      fs.mkdirSync(P(`nobetci-eczane/${il.slug}/`), { recursive: true });
      fs.writeFileSync(P(yol), html);
      sayfalar.push({ yol, tarih });
    }
    ilOzet[ilSlug] = { tarih, kaynak, kaynakHtml, ilceler };
  }
}

// ---- il sayfaları: /nobetci-eczane/{il}/ (81 ilin hepsi; listesi olmayan il noindex) ----
const ilSayfalari = [];
for (const il of iller) {
  const oz = ilOzet[il.slug];
  const yol = `nobetci-eczane/${il.slug}/index.html`;
  const crumb = `<a href="/">Ana sayfa</a> › <a href="/nobetci-eczane/">Nöbetçi eczaneler</a> › ${esc(il.ad)}`;
  const kirintiLD = kirinti([['Ana sayfa', `${SITE_URL}/`], ['Nöbetçi eczaneler', `${SITE_URL}/nobetci-eczane/`], [il.ad, `${SITE_URL}/nobetci-eczane/${il.slug}/`]]);
  if (!oz) {
    sayfaYaz(yol, {
      baslik: `${il.ad} Nöbetçi Eczaneler · Bugün Ne Oldu`, aciklama: `${il.ad} nöbetçi eczaneler.`, crumb, noindex: true,
      ld: jsonld(kirintiLD),
      govde: `<header><h1 class="disp">${esc(il.ad)} nöbetçi eczaneler</h1></header>
<section class="card"><p class="info">${esc(tamlayan(il.ad))} bugünkü nöbet listesini şu an otomatik olarak alamıyoruz; tahmini liste göstermiyoruz. Resmî liste için <a href="${EDEVLET}" rel="noopener">e-Devlet nöbetçi eczane sorgulamasına</a> bakabilir ya da 112'yi arayabilirsiniz.</p></section>`,
    });
    continue;
  }
  const { tarih, kaynak, kaynakHtml, ilceler } = oz;
  const ty = tarihYazi(tarih);
  const toplam = ilceler.reduce((n, x) => n + x.list.length, 0);
  const bolumler = ilceler.slice().sort((a, b) => a.ilce.ad.localeCompare(b.ilce.ad, 'tr')).map(({ ilce, list }) => `<section class="card" aria-labelledby="h-${esc(ilce.slug)}">
<h2 class="disp" id="h-${esc(ilce.slug)}"><a href="${esc(ilce.slug)}.html">${esc(ilce.ad)}</a></h2>
${list.map(p => { const tel = str(p.tel), dig = tel.replace(/[^\d+]/g, ''); return `<div class="row"><div><b>${esc(p.ad)}</b><div class="addr">${esc(str(p.adres) || `${ilce.ad} / ${il.ad}`)}</div>${str(p.not) ? `<div class="not">${esc(p.not)}</div>` : ''}</div>${dig ? `<a class="tel" href="tel:${esc(dig)}">${esc(tel)}</a>` : ''}</div>`; }).join('\n')}
<a class="more" href="${esc(ilce.slug)}.html">${esc(ilce.ad)} sayfası: yol tarifi ve ayrıntılar →</a>
</section>`).join('\n');
  const verisiz = il.ilceler.filter(x => !ilceler.some(y => y.ilce.slug === x.slug));
  sayfaYaz(yol, {
    baslik: `${il.ad} Nöbetçi Eczaneler (Bugün) · Bugün Ne Oldu`,
    aciklama: `${il.ad} ve ilçelerinde bugün nöbetçi eczaneler: ${ilceler.length} ilçede ${toplam} eczane, adres ve telefon. Her gün güncellenir.`,
    crumb, script: nobetBetigi(tarih, esc(ty)),
    ld: jsonld({ '@graph': [kirintiLD, { '@type': 'ItemList', name: `${il.ad} nöbetçi eczaneler (${tarih})`,
      itemListElement: ilceler.flatMap(({ ilce, list }) => list.map(p => eczaneLD(p, ilce, il))).map((item, i) => ({ '@type': 'ListItem', position: i + 1, item })) }] }),
    govde: `<div class="stale" id="stale" hidden></div>
<header><h1 class="disp">${esc(il.ad)} nöbetçi eczaneler</h1>
<div class="sub"><span class="badge" id="state">Nöbette</span><span>${esc(ty)} nöbet listesi · ${ilceler.length} ilçede ${toplam} eczane</span></div></header>
<section class="card" aria-labelledby="h-ilc"><h2 class="lbl" id="h-ilc" style="margin:0">İlçeler</h2>
<div class="ilce">${ilceler.slice().sort((a, b) => a.ilce.ad.localeCompare(b.ilce.ad, 'tr')).map(x => `<a href="${esc(x.ilce.slug)}.html">${esc(x.ilce.ad)}</a>`).join('')}</div>
${verisiz.length ? `<p class="info" style="font-size:13px">Bugün listesi olmayan ilçeler: ${verisiz.map(x => esc(x.ad)).join(', ')}. Bu ilçeler için resmî listeye <a href="${EDEVLET}" rel="noopener">e-Devlet nöbetçi eczane sorgulamasından</a> bakabilirsiniz.</p>` : ''}
</section>
${bolumler}
<div class="src">Kaynak: ${kaynakHtml} · ${esc(ty)} nöbet listesi</div>
<section class="card"><h2 class="lbl" style="margin:0">Nöbetçi eczane nasıl çalışır?</h2><p class="info">${kaynakBilgi(kaynak)}${BILGI_SON}</p></section>`,
  });
  ilSayfalari.push({ yol: `nobetci-eczane/${il.slug}/`, tarih });
}

// ---- merkez sayfa: /nobetci-eczane/ (81 il, alfabetik) ----
{
  const harfler = {};
  for (const il of [...iller].sort((a, b) => a.ad.localeCompare(b.ad, 'tr'))) (harfler[il.ad[0].toLocaleUpperCase('tr')] ??= []).push(il);
  sayfaYaz('nobetci-eczane/index.html', {
    baslik: 'Nöbetçi Eczaneler (Bugün) · 81 İl · Bugün Ne Oldu',
    aciklama: "Türkiye'nin 81 ilinde ve ilçelerinde bugün nöbetçi eczaneler: adres, telefon ve yol tarifi. Resmî listelerden her gün güncellenir.",
    crumb: '<a href="/">Ana sayfa</a> › Nöbetçi eczaneler',
    ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Nöbetçi eczaneler', `${SITE_URL}/nobetci-eczane/`]])),
    govde: `<header><h1 class="disp">Nöbetçi eczaneler</h1>
<div class="sub"><span>81 il · ${sayfalar.length} ilçe sayfası · her gün resmî listelerden</span></div></header>
<section class="card" aria-label="İller">
${Object.entries(harfler).map(([h, l]) => `<div class="harf">${esc(h)}</div><div class="ilce">${l.map(il => ilOzet[il.slug] ? `<a href="${esc(il.slug)}/">${esc(il.ad)}</a>` : `<span title="Bugünün listesi yok">${esc(il.ad)}</span>`).join('')}</div>`).join('\n')}
</section>
<section class="card"><h2 class="lbl" style="margin:0">Liste nereden geliyor?</h2><p class="info">İllerin çoğunda liste e-Devlet'teki Sağlık Bakanlığı (TİTCK) nöbetçi eczane sorgulamasından, e-Devlet'te kaydı olmayan illerde ilin bağlı olduğu eczacı odasının resmî nöbet sayfasından alınır. Liste tahmin edilmez; bir ilin listesi alınamazsa o il gösterilmez.${BILGI_SON}</p></section>`,
  });
}

// ---- sitemap.xml ----
const urls = [
  { loc: `${SITE_URL}/`, lastmod: today, freq: 'hourly', pr: '1.0' },
  { loc: `${SITE_URL}/hakkinda.html`, lastmod: null, freq: 'monthly', pr: '0.3' },
  { loc: `${SITE_URL}/nobetci-eczane/`, lastmod: today, freq: 'daily', pr: '0.8' },
  ...ilSayfalari.map(s => ({ loc: `${SITE_URL}/${s.yol}`, lastmod: s.tarih, freq: 'daily', pr: '0.7' })),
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
console.log(`${sayfalar.length} ilçe + ${ilSayfalari.length} il eczane sayfası üretildi; sitemap'te ${urls.length} adres var.`);
