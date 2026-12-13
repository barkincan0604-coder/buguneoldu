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
for (const d of ['akaryakit/', 'namaz-vakitleri/']) fs.rmSync(P(d), { recursive: true, force: true });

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
const T = readJSON('data/today.json', {});
const gunFark = (a, b) => Math.round((new Date(a + 'T12:00:00Z') - new Date(b + 'T12:00:00Z')) / 864e5);
const nf2 = x => Number(x).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Akaryakıt: EPDK il fiyatları en çok 1 gün eskiyse sayfalanır
const AK = isObj(T.akaryakit?.iller) && /^\d{4}-\d\d-\d\d$/.test(str(T.akaryakit.tarih)) && gunFark(today, T.akaryakit.tarih) <= 1 ? T.akaryakit : null;
// Namaz: bugünün 6 vakti olan iller
const NM = isObj(T.namaz?.iller) ? T.namaz : null;
const namazVar = slug => { const g = NM?.iller?.[slug]?.[today]; return Array.isArray(g) && g.length === 6 && g.every(x => /^\d\d:\d\d$/.test(x)); };
const akVar = slug => isObj(AK?.iller?.[slug]) && ['benzin', 'motorin', 'lpg'].some(k => typeof AK.iller[slug][k] === 'number');
// Aynı ilin diğer sayfalarına bağlantılar
const ilBaglantilari = (il, haric) => [
  haric !== 'eczane' && ilOzet[il.slug] ? `<a href="/nobetci-eczane/${il.slug}/">${esc(il.ad)} nöbetçi eczaneler</a>` : '',
  haric !== 'akaryakit' && akVar(il.slug) ? `<a href="/akaryakit/${il.slug}/">${esc(il.ad)} akaryakıt fiyatları</a>` : '',
  haric !== 'namaz' && namazVar(il.slug) ? `<a href="/namaz-vakitleri/${il.slug}/">${esc(il.ad)} namaz vakitleri</a>` : '',
].filter(Boolean).join('');
const ilBaglantiKarti = (il, haric) => { const l = ilBaglantilari(il, haric); return l ? `<section class="card"><h2 class="lbl" style="margin:0">${esc(il.ad)} için diğer sayfalar</h2><div class="ilce">${l}</div></section>` : ''; };
// Paylaş: WhatsApp + (destekleyen telefonlarda) sistem paylaşımı + bağlantıyı kopyala
const paylas = (metin, url) => `<div class="share"><a class="wa" href="https://wa.me/?text=${encodeURIComponent(metin + ' ' + url)}" target="_blank" rel="noopener">WhatsApp'ta paylaş</a><button type="button" data-paylas="${esc(url)}" data-metin="${esc(metin)}" hidden>Paylaş</button><button type="button" data-kopyala="${esc(url)}">Bağlantıyı kopyala</button></div>`;
const PAYLAS_BETIK = `<script>
document.querySelectorAll('[data-paylas]').forEach(b => { if (navigator.share) { b.hidden = false; b.onclick = () => navigator.share({ title: document.title, text: b.dataset.metin, url: b.dataset.paylas }).catch(() => {}); } });
document.querySelectorAll('[data-kopyala]').forEach(b => b.onclick = () => navigator.clipboard?.writeText(b.dataset.kopyala).then(() => { b.textContent = 'Kopyalandı'; setTimeout(() => b.textContent = 'Bağlantıyı kopyala', 2000); }));
</script>`;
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
      const digerHtml = `<section class="card" aria-labelledby="h-o">\n<h2 class="lbl" id="h-o" style="margin:0">${esc(tamlayan(il.ad))} diğer ilçeleri</h2>\n${diger.length ? `<div class="ilce">\n${diger.map(x => `<a href="${esc(x.ilce.slug)}.html">${esc(x.ilce.ad)}</a>`).join('')}\n</div>\n` : ''}<a href="./" style="font-weight:600;text-decoration:none">Tüm ${esc(il.ad)} nöbetçi eczaneleri →</a>\n${(() => { const l = ilBaglantilari(il, 'eczane'); return l ? `<div class="ilce">${l}</div>\n` : ''; })()}</section>`;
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
        .replace('{{PAYLAS}}', () => paylas(`Bugün ${bulunma(ilce.ad)} nöbetçi eczaneler:`, `${SITE_URL}/${yol}`) + PAYLAS_BETIK)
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
    crumb, script: nobetBetigi(tarih, esc(ty)) + PAYLAS_BETIK,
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
${paylas(`Bugün ${bulunma(il.ad)} nöbetçi eczaneler:`, `${SITE_URL}/nobetci-eczane/${il.slug}/`)}
${ilBaglantiKarti(il, 'eczane')}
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

// ---- akaryakıt: /akaryakit/ ve /akaryakit/{il}/ ----
const akSayfalari = [];
if (AK) {
  const YAKIT = [['benzin', 'Benzin (95)'], ['motorin', 'Motorin'], ['lpg', 'LPG (otogaz)']];
  const varIller = iller.filter(il => akVar(il.slug));
  const ort = Object.fromEntries(YAKIT.map(([k]) => { const v = varIller.map(il => AK.iller[il.slug][k]).filter(x => typeof x === 'number'); return [k, v.length ? v.reduce((a, b) => a + b, 0) / v.length : null]; }));
  const sira = k => varIller.filter(il => typeof AK.iller[il.slug][k] === 'number').sort((a, b) => AK.iller[a.slug][k] - AK.iller[b.slug][k]);
  const ty = tarihYazi(AK.tarih);
  const kaynakA = `<a href="${esc(AK.kaynak?.url || 'https://www.epdk.gov.tr/')}" rel="noopener">EPDK</a>`;
  const bilgiA = "Fiyatlar, akaryakıt firmalarının EPDK'ya bildirdiği il fiyatlarının ortancasıdır (litre başına, KDV dahil pompa fiyatı). İstasyona ve markaya göre farklılık gösterebilir.";
  const degisimYazi = d => typeof d !== 'number' || d === 0 ? 'dünden değişmedi' : `dünden ${d > 0 ? '+' : '−'}${nf2(Math.abs(d))} ₺`;
  for (const il of varIller) {
    const f = AK.iller[il.slug], dg = isObj(f.degisim) ? f.degisim : {};
    const yakitlar = YAKIT.filter(([k]) => typeof f[k] === 'number');
    const bs = sira('benzin'), n = bs.findIndex(x => x.slug === il.slug) + 1;
    const yol = `akaryakit/${il.slug}/index.html`;
    sayfaYaz(yol, {
      baslik: `${il.ad} Akaryakıt Fiyatları Bugün: Benzin, Motorin, LPG · Bugün Ne Oldu`,
      aciklama: `${il.ad} güncel akaryakıt fiyatları (${ty}): ${yakitlar.map(([k, ad]) => `${ad.replace(/ \(.*/, '')} ${nf2(f[k])} TL`).join(', ')}. EPDK verisi, her gün güncellenir.`,
      crumb: `<a href="/">Ana sayfa</a> › <a href="/akaryakit/">Akaryakıt fiyatları</a> › ${esc(il.ad)}`,
      ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Akaryakıt fiyatları', `${SITE_URL}/akaryakit/`], [il.ad, `${SITE_URL}/akaryakit/${il.slug}/`]])),
      script: PAYLAS_BETIK,
      govde: `<header><h1 class="disp">${esc(il.ad)} akaryakıt fiyatları</h1>
<div class="sub"><span>${esc(ty)} · litre fiyatı</span></div></header>
<section class="card"><div class="tiles">${yakitlar.map(([k, ad]) => `<div class="tile"><span>${esc(ad)}</span><b>${nf2(f[k])} ₺</b><small>${esc(degisimYazi(dg[k]))}</small></div>`).join('')}</div>
${f.son_degisiklik && /^\d{4}-\d\d-\d\d$/.test(f.son_degisiklik) ? `<p class="info" style="font-size:14px">Fiyatlar en son ${esc(tarihYazi(f.son_degisiklik))} değişti.</p>` : ''}
<div class="src">Kaynak: ${kaynakA} (firma fiyatlarının ortancası, ${esc(ty)})</div></section>
<section class="card"><h2 class="lbl" style="margin:0">Türkiye ortalamasıyla karşılaştırma</h2>
<table class="tbl"><thead><tr><th>Yakıt</th><th>${esc(il.ad)}</th><th>81 il ortalaması</th><th>Fark</th></tr></thead><tbody>
${yakitlar.filter(([k]) => ort[k] != null).map(([k, ad]) => { const d = f[k] - ort[k]; return `<tr><td>${esc(ad)}</td><td>${nf2(f[k])} ₺</td><td>${nf2(ort[k])} ₺</td><td>${Math.abs(d) < 0.005 ? '—' : (d > 0 ? '+' : '−') + nf2(Math.abs(d)) + ' ₺'}</td></tr>`; }).join('')}
</tbody></table>
${n ? `<p class="info" style="font-size:14px">${esc(il.ad)}, benzinde ${bs.length} il arasında en ucuz ${n}. sırada.</p>` : ''}</section>
${paylas(`${il.ad} akaryakıt fiyatları bugün:`, `${SITE_URL}/akaryakit/${il.slug}/`)}
${ilBaglantiKarti(il, 'akaryakit')}
<section class="card"><h2 class="lbl" style="margin:0">Bu fiyatlar nasıl hesaplanıyor?</h2><p class="info">${bilgiA}</p></section>`,
    });
    akSayfalari.push({ yol: `akaryakit/${il.slug}/`, tarih: AK.tarih });
  }
  const ucuz = sira('benzin');
  sayfaYaz('akaryakit/index.html', {
    baslik: 'Akaryakıt Fiyatları Bugün · 81 İl Benzin, Motorin, LPG · Bugün Ne Oldu',
    aciklama: `81 ilde güncel akaryakıt fiyatları (${ty}): benzin, motorin ve LPG litre fiyatları. EPDK verisi, her gün güncellenir.`,
    crumb: '<a href="/">Ana sayfa</a> › Akaryakıt fiyatları',
    ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Akaryakıt fiyatları', `${SITE_URL}/akaryakit/`]])),
    govde: `<header><h1 class="disp">Akaryakıt fiyatları</h1><div class="sub"><span>${esc(ty)} · 81 il · litre fiyatı</span></div></header>
${ucuz.length ? `<section class="card"><h2 class="lbl" style="margin:0">Benzinin en ucuz ve en pahalı olduğu iller</h2>
<div class="tiles"><div class="tile"><span>En ucuz</span><b>${nf2(AK.iller[ucuz[0].slug].benzin)} ₺</b><small><a href="${ucuz[0].slug}/">${esc(ucuz[0].ad)}</a></small></div><div class="tile"><span>81 il ortalaması</span><b>${nf2(ort.benzin)} ₺</b><small>benzin (95)</small></div><div class="tile"><span>En pahalı</span><b>${nf2(AK.iller[ucuz.at(-1).slug].benzin)} ₺</b><small><a href="${ucuz.at(-1).slug}/">${esc(ucuz.at(-1).ad)}</a></small></div></div></section>` : ''}
<section class="card"><table class="tbl"><thead><tr><th>İl</th><th>Benzin</th><th>Motorin</th><th>LPG</th></tr></thead><tbody>
${[...varIller].sort((a, b) => a.ad.localeCompare(b.ad, 'tr')).map(il => { const f = AK.iller[il.slug], c = k => typeof f[k] === 'number' ? nf2(f[k]) : '—'; return `<tr><td><a href="${il.slug}/">${esc(il.ad)}</a></td><td>${c('benzin')}</td><td>${c('motorin')}</td><td>${c('lpg')}</td></tr>`; }).join('\n')}
</tbody></table><div class="src">Kaynak: ${kaynakA} (firma fiyatlarının ortancası, ₺/litre)</div></section>
<section class="card"><h2 class="lbl" style="margin:0">Bu fiyatlar nasıl hesaplanıyor?</h2><p class="info">${bilgiA}</p></section>`,
  });
}

// ---- namaz vakitleri: /namaz-vakitleri/ ve /namaz-vakitleri/{il}/ ----
const nmSayfalari = [];
if (NM) {
  const AD = ['İmsak', 'Güneş', 'Öğle', 'İkindi', 'Akşam', 'Yatsı'];
  const yarin = new Date(today + 'T12:00:00Z'); yarin.setUTCDate(yarin.getUTCDate() + 1);
  const YARIN = yarin.toISOString().slice(0, 10);
  const kaynakN = `<a href="${esc(NM.kaynak?.url || 'https://aladhan.com/')}" rel="noopener">${esc(NM.kaynak?.ad || 'Aladhan')}</a>`;
  const bilgiN = "Vakitler, Aladhan servisinde Diyanet İşleri Başkanlığı'nın hesaplama yöntemiyle il merkezi için hesaplanır. Diyanet'in yayımladığı takvimle arada küçük farklar olabilir; ilçelerde birkaç dakika fark görülebilir.";
  const varIller = iller.filter(il => namazVar(il.slug));
  for (const il of varIller) {
    const g = NM.iller[il.slug], bu = g[today], ya = Array.isArray(g[YARIN]) && g[YARIN].length === 6 ? g[YARIN] : null;
    sayfaYaz(`namaz-vakitleri/${il.slug}/index.html`, {
      baslik: `${il.ad} Namaz Vakitleri Bugün: İmsak, Öğle, Akşam · Bugün Ne Oldu`,
      aciklama: `${il.ad} namaz vakitleri (${tarihYazi(today)}): İmsak ${bu[0]}, Güneş ${bu[1]}, Öğle ${bu[2]}, İkindi ${bu[3]}, Akşam ${bu[4]}, Yatsı ${bu[5]}.`,
      crumb: `<a href="/">Ana sayfa</a> › <a href="/namaz-vakitleri/">Namaz vakitleri</a> › ${esc(il.ad)}`,
      ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Namaz vakitleri', `${SITE_URL}/namaz-vakitleri/`], [il.ad, `${SITE_URL}/namaz-vakitleri/${il.slug}/`]])),
      script: PAYLAS_BETIK + `<script>
// Sayfa ${today} için üretildi; gece yarısından sonra (yeni sayfa gelene kadar) yarının vakitlerine geçer ve sıradaki vakti işaretler.
(function () {
  const V = ${JSON.stringify({ [today]: bu, ...(ya ? { [YARIN]: ya } : {}) })}, AD = ${JSON.stringify(AD)};
  const ciz = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date()).map(x => [x.type, x.value]));
    const gun = p.year + '-' + p.month + '-' + p.day, dk = +p.hour * 60 + +p.minute, t = V[gun];
    const el = document.getElementById('vakit'), sb = document.getElementById('sonraki');
    if (!t) { sb.textContent = 'Bu sayfadaki vakitler eski; yenisi birazdan eklenecek.'; return; }
    document.getElementById('gun').textContent = new Date(gun + 'T12:00:00Z').toLocaleDateString('tr-TR', {day: 'numeric', month: 'long', weekday: 'long', timeZone: 'UTC'});
    const m = t.map(x => +x.slice(0, 2) * 60 + +x.slice(3));
    const i = m.findIndex(v => v > dk);
    el.innerHTML = t.map((x, k) => '<div class="tile' + (k === i ? ' on' : '') + '"><span>' + AD[k] + '</span><b>' + x + '</b></div>').join('');
    if (i >= 0) { const f = m[i] - dk; sb.textContent = AD[i] + ' vaktine ' + (f >= 60 ? Math.floor(f / 60) + ' sa ' : '') + (f % 60) + ' dk kaldı'; } else sb.textContent = 'Bugünün vakitleri tamamlandı.';
  };
  ciz(); setInterval(ciz, 30000);
})();
</script>`,
      govde: `<header><h1 class="disp">${esc(il.ad)} namaz vakitleri</h1>
<div class="sub"><span id="gun">${esc(tarihYazi(today))}</span><span class="badge" id="sonraki"></span></div></header>
<section class="card"><div class="tiles" id="vakit">${bu.map((x, k) => `<div class="tile"><span>${AD[k]}</span><b>${x}</b></div>`).join('')}</div>
<div class="src">Kaynak: ${kaynakN}</div></section>
${ya ? `<section class="card"><h2 class="lbl" style="margin:0">Yarın (${esc(tarihYazi(YARIN))})</h2><table class="tbl"><thead><tr>${AD.map(a => `<th>${a}</th>`).join('')}</tr></thead><tbody><tr>${ya.map(x => `<td>${x}</td>`).join('')}</tr></tbody></table></section>` : ''}
${paylas(`${il.ad} namaz vakitleri bugün:`, `${SITE_URL}/namaz-vakitleri/${il.slug}/`)}
${ilBaglantiKarti(il, 'namaz')}
<section class="card"><h2 class="lbl" style="margin:0">Vakitler nasıl hesaplanıyor?</h2><p class="info">${bilgiN}</p></section>`,
    });
    nmSayfalari.push({ yol: `namaz-vakitleri/${il.slug}/`, tarih: today });
  }
  sayfaYaz('namaz-vakitleri/index.html', {
    baslik: 'Namaz Vakitleri Bugün · 81 İl · Bugün Ne Oldu',
    aciklama: `81 ilde bugünün namaz vakitleri (${tarihYazi(today)}): imsak, güneş, öğle, ikindi, akşam ve yatsı.`,
    crumb: '<a href="/">Ana sayfa</a> › Namaz vakitleri',
    ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Namaz vakitleri', `${SITE_URL}/namaz-vakitleri/`]])),
    govde: `<header><h1 class="disp">Namaz vakitleri</h1><div class="sub"><span>${esc(tarihYazi(today))} · 81 il merkezi</span></div></header>
<section class="card"><table class="tbl"><thead><tr><th>İl</th><th>İmsak</th><th>Öğle</th><th>Akşam</th><th>Yatsı</th></tr></thead><tbody>
${[...varIller].sort((a, b) => a.ad.localeCompare(b.ad, 'tr')).map(il => { const t = NM.iller[il.slug][today]; return `<tr><td><a href="${il.slug}/">${esc(il.ad)}</a></td><td>${t[0]}</td><td>${t[2]}</td><td>${t[4]}</td><td>${t[5]}</td></tr>`; }).join('\n')}
</tbody></table><div class="src">Kaynak: ${kaynakN}</div></section>
<section class="card"><h2 class="lbl" style="margin:0">Vakitler nasıl hesaplanıyor?</h2><p class="info">${bilgiN}</p></section>`,
  });
}

// ---- sitemap.xml ----
const urls = [
  { loc: `${SITE_URL}/`, lastmod: today, freq: 'hourly', pr: '1.0' },
  { loc: `${SITE_URL}/hakkinda.html`, lastmod: null, freq: 'monthly', pr: '0.3' },
  { loc: `${SITE_URL}/nobetci-eczane/`, lastmod: today, freq: 'daily', pr: '0.8' },
  ...ilSayfalari.map(s => ({ loc: `${SITE_URL}/${s.yol}`, lastmod: s.tarih, freq: 'daily', pr: '0.7' })),
  ...(AK ? [{ loc: `${SITE_URL}/akaryakit/`, lastmod: AK.tarih, freq: 'daily', pr: '0.7' }] : []),
  ...akSayfalari.map(s => ({ loc: `${SITE_URL}/${s.yol}`, lastmod: s.tarih, freq: 'daily', pr: '0.6' })),
  ...(NM ? [{ loc: `${SITE_URL}/namaz-vakitleri/`, lastmod: today, freq: 'daily', pr: '0.7' }] : []),
  ...nmSayfalari.map(s => ({ loc: `${SITE_URL}/${s.yol}`, lastmod: s.tarih, freq: 'daily', pr: '0.6' })),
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
console.log(`${sayfalar.length} ilçe + ${ilSayfalari.length} il eczane, ${akSayfalari.length} akaryakıt, ${nmSayfalari.length} namaz sayfası üretildi; sitemap'te ${urls.length} adres var.`);
