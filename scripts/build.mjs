// Nöbetçi eczane sayfalarını ve sitemap.xml'i üretir. Node 20+; dış bağımlılık yok.
//   node scripts/build.mjs
// - Yalnızca eczane verisi olan ilçeler (data/eczane.json ya da data/manual.json) için /nobetci-eczane/{il}/{ilce}.html üretilir.
// - nobetci-eczane/ klasörü her seferinde baştan üretilir (verisi kaldırılan ilçenin sayfası da kalkar).
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { SITE_URL } from './config.mjs';
import { ODA_SAYFASI } from './sources/eczane-oda.mjs';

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
// Listesi olmayan sayfada resmî kaynak: e-Devlet'te kaydı olmayan illerde odanın kendi nöbet sayfası
const resmiListe = (il, ek = 'na') => ODA_SAYFASI[il.slug]
  ? `<a href="${ODA_SAYFASI[il.slug].url}" rel="noopener">${esc(ODA_SAYFASI[il.slug].ad)} nöbet sayfası${ek}</a>`
  : `<a href="${EDEVLET}" rel="noopener">e-Devlet nöbetçi eczane sorgulaması${ek}</a>`;
const resmiDugme = il => `<div class="share"><a class="ana" href="${ODA_SAYFASI[il.slug]?.url || EDEVLET}" target="_blank" rel="noopener">${ODA_SAYFASI[il.slug] ? 'Bugünkü listeyi odanın sitesinde aç' : "Bugünkü listeyi e-Devlet'te aç"}</a></div>`;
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
// Bağlantı önizleme görseli (WhatsApp, X, Google): sayfaya özel `gorsel` yoksa bölümün kapağı (gorsel/og, scripts/make-gorsel.py)
const OG_BOLUM = { 'nobetci-eczane': 'eczane', 'namaz-vakitleri': 'namaz', 'hava-durumu': 'hava', 'doviz-altin': 'doviz', akaryakit: 'akaryakit', 'yemek-tarifleri': 'tarif', 'ramazan-imsakiyesi': 'imsakiye', 'dini-gunler': 'dini', 'resmi-tatiller': 'tatil', 'kac-gun-kaldi': 'kacgun', 'bugun-ne-gunu': 'gun' };
const ogYol = (yol, gorsel) => [gorsel?.dosya, `gorsel/og/${OG_BOLUM[yol.split('/')[0].replace(/^.+-kac-gun-kaldi$/, 'kac-gun-kaldi')] || (/-takvimi\//.test(yol) ? 'takvim' : '')}.jpg`].find(f => f && fs.existsSync(P(f)));
const ogEtiket = (yol, gorsel) => { const f = ogYol(yol, gorsel), [w, h] = f && f === gorsel?.dosya ? [gorsel.w, gorsel.h] : [1200, 630]; return `<meta property="og:image" content="${SITE_URL}/${f || 'og.png'}">\n<meta property="og:image:width" content="${w}">\n<meta property="og:image:height" content="${h}">`; };
// Üst menü: açık olan bölüm işaretlenir (bağlantı listesi index.html'dekiyle aynıdır)
const MENU = [['nobetci-eczane','Nöbetçi eczane'], ['doviz-altin','Döviz ve altın'], ['hava-durumu','Hava durumu'], ['namaz-vakitleri','Namaz vakitleri'], ['akaryakit','Akaryakıt'], ['yemek-tarifleri','Yemek tarifleri'], ['kac-gun-kaldi','Kaç gün kaldı?'], ['2027-takvimi','2027 takvimi'], ['cuma-mesajlari','Mesajlar']];
const menu = yol => { const b = yol.split('/')[0], s = /-kac-gun-kaldi$/.test(b) ? 'kac-gun-kaldi' : /-mesajlari$/.test(b) ? 'cuma-mesajlari' : b; return `<nav class="menu" aria-label="Bölümler">${MENU.map(([x, a]) => `<a href="/${x}/"${x === s ? ' aria-current="true"' : ''}>${a}</a>`).join('')}</nav><script>(function () { const m = document.querySelector('.menu'), a = m.querySelector('[aria-current]'); if (a) m.scrollLeft = a.offsetLeft - m.offsetLeft - 16; })();</script>`; };
// Ortak görünüm dosyalarının sürümü: içerik değişince adres de değişir, tarayıcı eskisini kullanmaz
const SURUM = createHash('sha1').update(fs.readFileSync(P('gorsel/site.css'))).update(fs.readFileSync(P('gorsel/site.js'))).digest('hex').slice(0, 8);
// "Bunlara da bak": her sayfanın sonunda başka bölümlerden görselli kartlar. Seçim sayfa adresine bağlıdır, günden güne değişmez.
const DAHA = [['nobetci-eczane', 'Nöbetçi eczaneler', 'eczane'], ['doviz-altin', 'Dolar ve altın bugün', 'doviz'], ['hava-durumu', 'Hava durumu', 'hava'], ['namaz-vakitleri', 'Namaz vakitleri', 'namaz'], ['akaryakit', 'Akaryakıt fiyatları', 'akaryakit'], ['cuma-mesajlari', 'Resimli cuma mesajları', 'cuma-mesajlari'], ['kandil-mesajlari', 'Kandil mesajları', 'kandil-mesajlari'], ['ramazana-kac-gun-kaldi', 'Ramazana kaç gün kaldı?', 'kacgun'], ['2027-takvimi', '2027 takvimi (PDF)', 'takvim'], ['ramazan-imsakiyesi', 'Ramazan imsakiyesi', 'imsakiye'], ['resmi-tatiller', 'Resmî tatiller', 'tatil']];
const DAHA_TARIF = (() => { const f = readJSON('data/tarif-foto.json', {}); return (readJSON('data/tarifler.json', { tarifler: [] }).tarifler || []).filter(t => f[t.slug]?.kucuk).map(t => [t.slug, t.ad, f[t.slug].kucuk]); })();
const daha = yol => {
  const b = yol.split('/')[0], n = createHash('sha1').update(yol).digest().readUInt32BE(0), l = DAHA.filter(x => x[0] !== b), tarif = b !== 'yemek-tarifleri';
  const sec = Array.from({ length: tarif ? 4 : 6 }, (_, i) => l[(n + i * 3) % l.length]).filter((x, i, a) => a.indexOf(x) === i);
  const kart = (u, ad, g) => `<a href="/${u}/"><img src="/${g}" alt="" width="480" height="252" loading="lazy"><b>${esc(ad)}</b></a>`;
  const tr = tarif && DAHA_TARIF.length ? [0, 1].map(i => DAHA_TARIF[(n + i * 41) % DAHA_TARIF.length]) : [];
  return `<section class="card"><h2 class="lbl" style="margin:0">Bunlara da bak</h2><div class="gk">${sec.map(([u, ad, g]) => kart(u, ad, `gorsel/kucuk/${g}.jpg`)).join('')}${tr.map(([s, ad, g]) => kart('yemek-tarifleri/' + s, ad + ' tarifi', g)).join('')}</div></section>`;
};
const ortak = (html, yol) => html.replaceAll('{{SURUM}}', SURUM).replace('{{DAHA}}', () => daha(yol));
const sayfaYaz = (yol, { baslik, aciklama, crumb, govde, ld = '', script = '', noindex = false, gorsel }) => {
  const html = sablonSayfa
    .replaceAll('{{BASLIK}}', esc(baslik)).replaceAll('{{ACIKLAMA}}', esc(aciklama))
    .replaceAll('{{URL}}', `${SITE_URL}/${yol.replace(/index\.html$/, '')}`).replaceAll('{{SITE}}', SITE_URL)
    .replace('{{JSONLD}}', () => (noindex ? '<meta name="robots" content="noindex">\n' : '<meta name="robots" content="max-image-preview:large">\n') + ld).replace('{{OGRESIM}}', () => ogEtiket(yol, gorsel))
    .replace('{{MENU}}', () => menu(yol)).replace('{{CRUMB}}', () => crumb).replace('{{GOVDE}}', () => govde).replace('{{SCRIPT}}', () => script);
  fs.mkdirSync(new URL('.', P(yol)), { recursive: true });
  fs.writeFileSync(P(yol), ortak(html, yol));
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
for (const d of ['akaryakit/', 'namaz-vakitleri/', 'hava-durumu/', 'doviz-altin/', 'yemek-tarifleri/', 'ramazan-imsakiyesi/', 'dini-gunler/', 'resmi-tatiller/']) fs.rmSync(P(d), { recursive: true, force: true });

// Kaynaklar: data/eczane.json (otomatik, oda siteleri) + data/manual.json > eczaneler (elle).
// Bir il otomatik listede varsa o il için otomatik liste kullanılır; yoksa elle girilen.
// Otomatik listede en yeni gün (bugün; yoksa dün) alınır. Her il kendi tarihi ve kaynağıyla sayfalanır.
const gunFark = (a, b) => Math.round((new Date(a + 'T12:00:00Z') - new Date(b + 'T12:00:00Z')) / 864e5);
const auto = readJSON('data/eczane.json', {});
const ilListeleri = {}; // ilSlug → { tarih, kaynak:{ad,url}, ilceler }
{
  const ecz = isObj(manual.eczaneler) ? manual.eczaneler : {};
  const mt = /^\d{4}-\d\d-\d\d$/.test(str(ecz.tarih)) ? ecz.tarih : null;
  if (mt && isObj(ecz.liste)) for (const [il, ilceler] of Object.entries(ecz.liste))
    if (isObj(ilceler)) ilListeleri[il] = { tarih: mt, kaynak: { ad: str(ecz.kaynak) || 'elle derlendi' }, ilceler };
  const gunler = isObj(auto.gunler) ? Object.keys(auto.gunler).filter(g => /^\d{4}-\d\d-\d\d$/.test(g) && g <= today).sort() : [];
  // Bugünü henüz yayımlanmamış iller: sabah 09:00'a kadar dünkü nöbet sürer, o liste kendi tarihiyle gösterilir.
  const saat = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hourCycle: 'h23' }).format(new Date());
  const g = gunler.pop(), once = gunler.pop();
  if (once && saat < 9 && gunFark(today, once) === 1) for (const [il, v] of Object.entries(auto.gunler[once] || {}))
    if (isObj(v?.ilceler) && !auto.gunler[g]?.[il] && !ilListeleri[il]) ilListeleri[il] = { tarih: once, kaynak: v.kaynak || {}, ilceler: v.ilceler };
  if (g) for (const [il, v] of Object.entries(auto.gunler[g] || {}))
    if (isObj(v?.ilceler) && (!ilListeleri[il] || ilListeleri[il].tarih <= g)) ilListeleri[il] = { tarih: g, kaynak: v.kaynak || {}, ilceler: v.ilceler };
}
const sayfalar = [];
const ilOzet = {}; // ilSlug → { tarih, kaynak, kaynakHtml, ilceler }
const T = readJSON('data/today.json', {});
const nf2 = x => Number(x).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Akaryakıt: EPDK il fiyatları en çok 1 gün eskiyse sayfalanır
const AK = isObj(T.akaryakit?.iller) && /^\d{4}-\d\d-\d\d$/.test(str(T.akaryakit.tarih)) && gunFark(today, T.akaryakit.tarih) <= 1 ? T.akaryakit : null;
// Namaz: bugünün 6 vakti olan iller
const NM = isObj(T.namaz?.iller) ? T.namaz : null;
const namazVar = slug => { const g = NM?.iller?.[slug]?.[today]; return Array.isArray(g) && g.length === 6 && g.every(x => /^\d\d:\d\d$/.test(x)); };
// Hava: Open-Meteo, en çok 8 saat eski veriyle sayfalanır (sayfalar 30 dakikada bir yeniden üretilir)
const HV = isObj(T.hava?.iller) && T.hava.alindi && (Date.now() - new Date(T.hava.alindi)) < 8 * 36e5 ? T.hava : null;
const havaVar = slug => { const w = HV?.iller?.[slug]; return isObj(w) && typeof w.t === 'number' && Array.isArray(w.gunler) && w.gunler.some(g => g?.tarih === today && typeof g.max === 'number' && typeof g.min === 'number'); };
const WMO = {0:'Açık',1:'Az bulutlu',2:'Parçalı bulutlu',3:'Kapalı',45:'Sisli',48:'Kırağılı sis',51:'Hafif çisenti',53:'Çisenti',55:'Yoğun çisenti',56:'Dondurucu çisenti',57:'Dondurucu çisenti',
  61:'Hafif yağmurlu',63:'Yağmurlu',65:'Kuvvetli yağmurlu',66:'Dondurucu yağmur',67:'Dondurucu yağmur',71:'Hafif kar yağışlı',73:'Kar yağışlı',75:'Yoğun kar yağışlı',77:'Kar taneli',
  80:'Hafif sağanak',81:'Sağanak yağışlı',82:'Şiddetli sağanak',85:'Hafif kar sağanağı',86:'Kar sağanağı',95:'Gök gürültülü fırtına',96:'Dolulu fırtına',99:'Dolulu fırtına'};
const wmo = (k, gunduz) => k === 0 && gunduz ? 'Güneşli' : (WMO[k] || '');
const derece = x => `${Math.round(x)}°`;
const akVar = slug => isObj(AK?.iller?.[slug]) && ['benzin', 'motorin', 'lpg'].some(k => typeof AK.iller[slug][k] === 'number');
// Aynı ilin diğer sayfalarına bağlantılar
const ilBaglantilari = (il, haric) => [
  haric !== 'eczane' && ilOzet[il.slug] ? `<a href="/nobetci-eczane/${il.slug}/">${esc(il.ad)} nöbetçi eczaneler</a>` : '',
  haric !== 'akaryakit' && akVar(il.slug) ? `<a href="/akaryakit/${il.slug}/">${esc(il.ad)} akaryakıt fiyatları</a>` : '',
  haric !== 'namaz' && namazVar(il.slug) ? `<a href="/namaz-vakitleri/${il.slug}/">${esc(il.ad)} namaz vakitleri</a>` : '',
  haric !== 'hava' && havaVar(il.slug) ? `<a href="/hava-durumu/${il.slug}/">${esc(il.ad)} hava durumu</a>` : '',
  haric && fs.existsSync(P('data/imsakiye-2027.json')) ? `<a href="/ramazan-imsakiyesi/${il.slug}/">${esc(il.ad)} imsakiye 2027</a>` : '',
].filter(Boolean).join('');
const ilBaglantiKarti = (il, haric) => { const l = ilBaglantilari(il, haric); return l ? `<section class="card"><h2 class="lbl" style="margin:0">${esc(il.ad)} için diğer sayfalar</h2><div class="ilce">${l}</div></section>` : ''; };
// Paylaş: WhatsApp + (destekleyen telefonlarda) sistem paylaşımı + bağlantıyı kopyala
const paylas = (metin, url) => `<div class="share"><a class="wa" href="https://wa.me/?text=${encodeURIComponent(metin + ' ' + url)}" target="_blank" rel="noopener">WhatsApp'ta paylaş</a><button type="button" data-paylas="${esc(url)}" data-metin="${esc(metin)}" hidden>Paylaş</button><button type="button" data-kopyala="${esc(url)}">Bağlantıyı kopyala</button></div>`;
const PAYLAS_BETIK = `<script>
document.querySelectorAll('[data-paylas]').forEach(b => { if (navigator.share) { b.hidden = false; b.onclick = () => navigator.share({ title: document.title, text: b.dataset.metin, url: b.dataset.paylas }).catch(() => {}); } });
document.querySelectorAll('[data-kopyala]').forEach(b => b.onclick = () => navigator.clipboard?.writeText(b.dataset.kopyala).then(() => { b.textContent = 'Kopyalandı'; setTimeout(() => b.textContent = 'Bağlantıyı kopyala', 2000); }));
</script>`;
// Resmi dosya olarak paylaşır (telefonda WhatsApp'a doğrudan resim gider); desteklemeyen tarayıcıda düğme gizli kalır
const RESIM_BETIK = `<script>
document.querySelectorAll('[data-resim]').forEach(b => {
  const ad = b.dataset.resim.split('/').pop();
  if (!navigator.canShare || !navigator.canShare({ files: [new File([''], ad, { type: 'image/jpeg' })] })) return;
  b.hidden = false;
  b.onclick = async () => { try { const r = await fetch(b.dataset.resim); if (!r.ok) throw 0; await navigator.share({ files: [new File([await r.blob()], ad, { type: 'image/jpeg' })], text: b.dataset.metin }); } catch (e) { if (e?.name !== 'AbortError') location.href = b.dataset.resim; } };
});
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
        .replaceAll('{{ADLAR}}', () => esc(list.slice(0, 3).map(p => str(p.ad)).join(', ') + (list.length > 3 ? ` ve ${list.length - 3} eczane daha` : '')))
        .replaceAll('{{ILCE}}', esc(ilce.ad))
        .replaceAll('{{URL}}', `${SITE_URL}/${yol}`)
        .replaceAll('{{SITE}}', SITE_URL)
        .replaceAll('{{TARIH_YAZI}}', esc(tarihYazi(tarih)))
        .replaceAll('{{TARIH}}', tarih)
        .replaceAll('{{KAYNAK}}', kaynakHtml)
        .replace('{{JSONLD}}', () => ld)
        .replace('{{MENU}}', () => menu(yol))
        .replace('{{OGRESIM}}', () => ogEtiket(yol))
        .replace('{{BILGI}}', () => kaynakBilgi(kaynak) + BILGI_SON)
        .replace('{{PAYLAS}}', () => paylas(`Bugün ${bulunma(ilce.ad)} nöbetçi eczaneler:`, `${SITE_URL}/${yol}`) + PAYLAS_BETIK)
        .replace('{{LISTE}}', () => kart)
        .replace('{{DIGER}}', () => digerHtml);
      fs.mkdirSync(P(`nobetci-eczane/${il.slug}/`), { recursive: true });
      fs.writeFileSync(P(yol), ortak(html, yol));
      sayfalar.push({ yol, tarih });
    }
    ilOzet[ilSlug] = { tarih, kaynak, kaynakHtml, ilceler };
  }
}

// ---- listesi bugün alınamayan ilçeler ----
// Daha önce sayfası olan ilçenin adresi 404'e düşmesin: liste yerine açıklama ve resmî kaynak gösterilir.
// data/eczane-ilceler.json: "il/ilce" → listesinin son görüldüğü gün (otomatik). 7 günden uzun süredir listesi yoksa noindex.
const gorulen = readJSON('data/eczane-ilceler.json', {});
for (const [ilSlug, oz] of Object.entries(ilOzet)) for (const x of oz.ilceler) {
  const k = `${ilSlug}/${x.ilce.slug}`; if (!(gorulen[k] >= oz.tarih)) gorulen[k] = oz.tarih;
}
fs.writeFileSync(P('data/eczane-ilceler.json'), JSON.stringify(Object.fromEntries(Object.entries(gorulen).sort()), null, 0).replaceAll(',', ',\n') + '\n');
const yakinda = k => gorulen[k] && gunFark(today, gorulen[k]) <= 7;
let bosIlce = 0;
for (const k of Object.keys(gorulen)) {
  const [is, cs] = k.split('/'), il = iller.find(x => x.slug === is), ilce = il?.ilceler.find(x => x.slug === cs);
  const yol = `nobetci-eczane/${is}/${cs}.html`;
  if (!ilce || sayfalar.some(s => s.yol === yol)) continue;
  const diger = (ilOzet[is]?.ilceler || []).map(x => x.ilce);
  const l = ilBaglantilari(il, 'eczane');
  sayfaYaz(yol, {
    baslik: `${ilce.ad} Nöbetçi Eczane (${il.ad}): ${tarihYazi(today)}`,
    aciklama: `${ilce.ad} nöbetçi eczane listesi için resmî kaynak ve ${tamlayan(il.ad)} diğer ilçelerindeki nöbetçi eczaneler.`,
    crumb: `<a href="/">Ana sayfa</a> › <a href="/nobetci-eczane/">Nöbetçi eczaneler</a> › <a href="/nobetci-eczane/${is}/">${esc(il.ad)}</a> › ${esc(ilce.ad)}`,
    noindex: !yakinda(k),
    ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Nöbetçi eczaneler', `${SITE_URL}/nobetci-eczane/`], [il.ad, `${SITE_URL}/nobetci-eczane/${is}/`], [ilce.ad, `${SITE_URL}/${yol}`]])),
    govde: `<header><h1 class="disp">${esc(ilce.ad)} nöbetçi eczaneler</h1></header>
<section class="card"><p class="info">${esc(ilce.ad)} için ${esc(tarihYazi(today))} nöbet listesi şu an elimizde yok; tahmini liste göstermiyoruz. Resmî liste için ${resmiListe(il)} bakabilir ya da 112'yi arayabilirsiniz. Liste yayımlanınca bu sayfa kendiliğinden güncellenir.</p>${resmiDugme(il)}</section>
<section class="card"><h2 class="lbl" style="margin:0">${diger.length ? `${esc(il.ad)} ilinde bugün listesi olan ilçeler` : `${esc(il.ad)}`}</h2>${diger.length ? `<div class="ilce">${diger.map(x => `<a href="${esc(x.slug)}.html">${esc(x.ad)}</a>`).join('')}</div>` : ''}<a href="./" style="font-weight:600;text-decoration:none">Tüm ${esc(il.ad)} nöbetçi eczaneleri →</a>${l ? `<div class="ilce">${l}</div>` : ''}</section>`,
  });
  bosIlce++;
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
      baslik: `${il.ad} Nöbetçi Eczaneler · Bugün Ne Oldu`, aciklama: `${il.ad} nöbetçi eczaneler.`, crumb, noindex: !il.ilceler.some(x => yakinda(`${il.slug}/${x.slug}`)),
      ld: jsonld(kirintiLD),
      govde: `<header><h1 class="disp">${esc(il.ad)} nöbetçi eczaneler</h1></header>
<section class="card"><p class="info">${esc(tamlayan(il.ad))} bugünkü nöbet listesini şu an otomatik olarak alamıyoruz; tahmini liste göstermiyoruz. Resmî liste için ${resmiListe(il)} bakabilir ya da 112'yi arayabilirsiniz.</p>${resmiDugme(il)}</section>
${ilBaglantiKarti(il, 'eczane')}`,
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
  // İlçelerin beşte birinden azı yayımlandıysa liste eksiktir: başlıkta sayı verilmez, sayfada uyarılır
  const eksik = ilceler.length / il.ilceler.length < 0.2;
  const verisiz = il.ilceler.filter(x => !ilceler.some(y => y.ilce.slug === x.slug));
  sayfaYaz(yol, {
    baslik: `${il.ad} Nöbetçi Eczane: ${ty}${eksik ? '' : ` (${toplam} Eczane)`}`,
    aciklama: `${il.ad} nöbetçi eczane listesi, ${ty}: ${ilceler.length} ilçede ${toplam} eczane, adres ve telefon. Her gün güncellenir.`,
    crumb, script: nobetBetigi(tarih, esc(ty)) + PAYLAS_BETIK,
    ld: jsonld({ '@graph': [kirintiLD, { '@type': 'ItemList', name: `${il.ad} nöbetçi eczaneler (${tarih})`,
      itemListElement: ilceler.flatMap(({ ilce, list }) => list.map(p => eczaneLD(p, ilce, il))).map((item, i) => ({ '@type': 'ListItem', position: i + 1, item })) }] }),
    govde: `<div class="stale" id="stale" hidden></div>
<header><h1 class="disp">${esc(il.ad)} nöbetçi eczaneler</h1>
<div class="sub"><span class="badge" id="state">Nöbette</span><span>${esc(ty)} nöbet listesi · ${ilceler.length} ilçede ${toplam} eczane</span></div></header>
${eksik ? `<div class="stale"><b>Bu liste eksik olabilir.</b> Resmî kaynakta bugün ${il.ilceler.length} ilçeden yalnızca ${ilceler.length} tanesinin kaydı var. Diğer ilçeler için ${resmiListe(il)} bakın.</div>` : ''}
<section class="card" aria-labelledby="h-ilc"><h2 class="lbl" id="h-ilc" style="margin:0">İlçeler</h2>
<div class="ilce">${ilceler.slice().sort((a, b) => a.ilce.ad.localeCompare(b.ilce.ad, 'tr')).map(x => `<a href="${esc(x.ilce.slug)}.html">${esc(x.ilce.ad)}</a>`).join('')}</div>
${verisiz.length ? `<p class="info" style="font-size:13px">Bugün listesi olmayan ilçeler: ${verisiz.map(x => esc(x.ad)).join(', ')}. Bu ilçeler için resmî listeye ${resmiListe(il, 'ndan')} bakabilirsiniz.</p>` : ''}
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
    baslik: `Nöbetçi Eczane: ${tarihYazi(today)} · 81 İl ve İlçeleri`,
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
      baslik: `${il.ad} Akaryakıt Fiyatları: Benzin, Motorin (Mazot), LPG (${ty})`,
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

// ---- ilçe verileri (data/ilce-namaz.json, data/ilce-hava.json; fetch.mjs yazar) ----
const ILN = readJSON('data/ilce-namaz.json', {}).iller || {};
const ILH_ = readJSON('data/ilce-hava.json', {});
const ILH = ILH_.alindi && (Date.now() - new Date(ILH_.alindi)) < 14 * 36e5 ? ILH_ : null; // 14 saatten eskiyse ilçe hava sayfası üretilmez
const vakitOk = v => Array.isArray(v) && v.length === 6 && v.every(x => /^\d\d:\d\d$/.test(x));
const ilceNamazVar = (il, ilce) => vakitOk(ILN[il]?.[ilce]?.[today]);
// İlin aylık vakitleri: ILN[il]._il (il merkezi, il sayfasındaki günlük vakitlerle aynı konum)
const ayTablosu = il => {
  const g = { ...ILN[il.slug]?._il }; // bugün ve yarın: sayfanın üstündeki günlük vakitlerle birebir aynı olsun
  for (const [t, v] of Object.entries(NM?.iller?.[il.slug] || {})) if (g[t] && vakitOk(v)) g[t] = v;
  const ay = Object.keys(g).filter(t => t >= today && vakitOk(g[t])).sort();
  if (ay.length < 2) return '';
  return `<section class="card"><h2 class="lbl" style="margin:0">${esc(il.ad)} aylık namaz vakitleri</h2><table class="tbl"><thead><tr><th>Gün</th>${['İmsak', 'Güneş', 'Öğle', 'İkindi', 'Akşam', 'Yatsı'].map(a => `<th>${a}</th>`).join('')}</tr></thead><tbody>
${ay.map(t => `<tr><td>${esc(new Date(t + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'UTC' }))}</td>${g[t].map(x => `<td>${x}</td>`).join('')}</tr>`).join('\n')}
</tbody></table></section>`;
};
const ilceHavaVar = (il, ilce) => { const w = ILH?.iller?.[il]?.[ilce]; return isObj(w) && typeof w.t === 'number' && Array.isArray(w.gunler) && w.gunler.some(g => g?.tarih === today && typeof g.max === 'number'); };
const ilceKarti = (il, tur, haric) => {
  const k = il.ilceler.filter(x => x.slug !== haric && (tur === 'namaz' ? ilceNamazVar(il.slug, x.slug) : ilceHavaVar(il.slug, x.slug)));
  if (!k.length) return '';
  const kok = tur === 'namaz' ? 'namaz-vakitleri' : 'hava-durumu';
  return `<section class="card"><h2 class="lbl" style="margin:0">${esc(il.ad)} ilçeleri: ${tur === 'namaz' ? 'namaz vakitleri' : 'hava durumu'}</h2><div class="ilce">${k.map(x => `<a href="/${kok}/${il.slug}/${x.slug}/">${esc(x.ad)}</a>`).join('')}</div></section>`;
};
// Namaz sayfalarının canlı betiği: sıradaki vakti işaretler, gece yarısından sonra yarına geçer
const namazBetigi = V => `<script>
(function () {
  const V = ${JSON.stringify(V)}, AD = ['İmsak', 'Güneş', 'Öğle', 'İkindi', 'Akşam', 'Yatsı'];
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
</script>`;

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
      baslik: `${il.ad} Namaz Vakitleri: ${tarihYazi(today)} ve Aylık Takvim`,
      aciklama: `${il.ad} namaz vakitleri (${tarihYazi(today)}): İmsak ${bu[0]}, Güneş ${bu[1]}, Öğle ${bu[2]}, İkindi ${bu[3]}, Akşam ${bu[4]}, Yatsı ${bu[5]}.`,
      crumb: `<a href="/">Ana sayfa</a> › <a href="/namaz-vakitleri/">Namaz vakitleri</a> › ${esc(il.ad)}`,
      ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Namaz vakitleri', `${SITE_URL}/namaz-vakitleri/`], [il.ad, `${SITE_URL}/namaz-vakitleri/${il.slug}/`]])),
      script: PAYLAS_BETIK + namazBetigi({ [today]: bu, ...(ya ? { [YARIN]: ya } : {}) }),
      govde: `<header><h1 class="disp">${esc(il.ad)} namaz vakitleri</h1>
<div class="sub"><span id="gun">${esc(tarihYazi(today))}</span><span class="badge" id="sonraki"></span></div></header>
<section class="card"><div class="tiles" id="vakit">${bu.map((x, k) => `<div class="tile"><span>${AD[k]}</span><b>${x}</b></div>`).join('')}</div>
<div class="src">Kaynak: ${kaynakN}</div></section>
${ya ? `<section class="card"><h2 class="lbl" style="margin:0">Yarın (${esc(tarihYazi(YARIN))})</h2><table class="tbl"><thead><tr>${AD.map(a => `<th>${a}</th>`).join('')}</tr></thead><tbody><tr>${ya.map(x => `<td>${x}</td>`).join('')}</tr></tbody></table></section>` : ''}
${paylas(`${il.ad} namaz vakitleri bugün:`, `${SITE_URL}/namaz-vakitleri/${il.slug}/`)}
${ayTablosu(il)}
${ilceKarti(il, 'namaz')}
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

// ---- hava durumu: /hava-durumu/ ve /hava-durumu/{il}/ ----
const hvSayfalari = [];
// Ayrıntı: 16 gün + 48 saat (data/hava-detay.json). 14 saatten eskiyse sayfalar yalnızca 3 günlük tahminle çıkar.
const HD_ = readJSON('data/hava-detay.json', {});
const HD = HD_.alindi && (Date.now() - new Date(HD_.alindi)) < 14 * 36e5 ? HD_ : null;
const gunEkle = (t, n) => { const d = new Date(t + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const haftaGunu = t => new Date(t + 'T12:00:00Z').getUTCDay();
const gunYaz = (t, o) => new Date(t + 'T12:00:00Z').toLocaleDateString('tr-TR', { ...o, timeZone: 'UTC' });
const HAVA_YARIN = gunEkle(today, 1);
const karli = k => (k >= 71 && k <= 77) || k === 85 || k === 86;
const yagisli = k => k >= 51;
// Bugünden başlayan gün listesi; ilk günlerde yarım saatte bir yenilenen değerler önceliklidir
const havaGunleri = (slug, w) => {
  const m = new Map();
  for (const g of HD?.iller?.[slug]?.gunler || []) m.set(g[0], { tarih: g[0], kod: g[1], max: g[2], min: g[3], yagis: g[4], mm: g[5], kar: g[6], ruzgar: g[7], dogus: g[8], batis: g[9] });
  for (const g of w?.gunler || []) if (typeof g?.max === 'number' && typeof g?.min === 'number') m.set(g.tarih, { ...m.get(g.tarih), ...g });
  return [...m.values()].filter(g => g.tarih >= today).sort((a, c) => a.tarih < c.tarih ? -1 : 1).slice(0, 15);
};
const IKON = {
  gunes: '<circle cx="12" cy="12" r="4.5" fill="#F7B733" stroke="none"/><path stroke="#F7B733" d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>',
  ay: '<path fill="#B9C4F5" stroke="none" d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  parcali: '<circle cx="9" cy="8.5" r="3.6" fill="#F7B733" stroke="none"/><path fill="#AEBBCB" stroke="none" d="M8 19a4 4 0 0 1-.3-8 5.2 5.2 0 0 1 9.9 1.1A3.5 3.5 0 0 1 17.5 19z"/>',
  aybulut: '<path fill="#B9C4F5" stroke="none" d="M12.5 8A5 5 0 0 1 6 3.2 5.2 5.2 0 1 0 12.5 8z"/><path fill="#AEBBCB" stroke="none" d="M8 19a4 4 0 0 1-.3-8 5.2 5.2 0 0 1 9.9 1.100A3.5 3.5 0 0 1 17.5 19z"/>',
  bulut: '<path fill="#AEBBCB" stroke="none" d="M7 18.500a4.5 4.5 0 0 1-.3-9 5.8 5.8 0 0 1 11 1.200A4 4 0 0 1 17.5 18.500z"/>',
  sis: '<path stroke="#AEBBCB" d="M4 8h16M6 12h12M4 16h16"/>',
  yagmur: '<path fill="#AEBBCB" stroke="none" d="M7 14.500a4 4 0 0 1-.2-8 5.2 5.2 0 0 1 9.9 1A3.6 3.6 0 0 1 17 14.500z"/><path stroke="#4F9BF0" d="M8.5 17l-1 3M12.5 17l-1 3M16.5 17l-1 3"/>',
  kar: '<path fill="#AEBBCB" stroke="none" d="M7 14.500a4 4 0 0 1-.2-8 5.2 5.2 0 0 1 9.9 1A3.6 3.6 0 0 1 17 14.500z"/><path stroke="#7CC4F5" stroke-width="2.6" d="M8 17.500h.01M12 19.500h.01M16 17.500h.01M9.5 21.500h.01M14.5 21.500h.01"/>',
  firtina: '<path fill="#8FA0B5" stroke="none" d="M7 14.500a4 4 0 0 1-.2-8 5.2 5.2 0 0 1 9.9 1A3.6 3.6 0 0 1 17 14.500z"/><path fill="#F7B733" stroke="none" d="M12.5 12.500l-3.5 5h2.500l-1 4 4-5.500H12z"/>',
};
const ikon = (k, gunduz = true) => `<svg class="hi" viewBox="0 0 24 24" aria-hidden="true">${IKON[k === 0 ? (gunduz ? 'gunes' : 'ay') : k <= 2 ? (gunduz ? 'parcali' : 'aybulut') : k === 3 ? 'bulut' : k <= 48 ? 'sis' : karli(k) ? 'kar' : k >= 95 ? 'firtina' : k >= 51 ? 'yagmur' : 'bulut']}</svg>`;
const yuzde = y => typeof y === 'number' ? '%' + y : '—';
const gunEtiket = t => t === today ? 'Bugün' : t === HAVA_YARIN ? 'Yarın' : gunYaz(t, { weekday: 'long' });
// Gün satırları: simge, yağış ihtimali ve haftanın sıcaklık aralığındaki yerini gösteren çubuk
const gunListesi = gunler => {
  const lo = Math.min(...gunler.map(g => g.min)), hi = Math.max(...gunler.map(g => g.max)), ar = Math.max(1, hi - lo);
  return `<div class="hgl">${gunler.map(g => `<div class="hg1"><span><b>${gunEtiket(g.tarih)}</b><small>${gunYaz(g.tarih, { day: 'numeric', month: 'long' })}</small></span>${ikon(g.kod)}<span class="hd">${esc(wmo(g.kod, true) || '—')}<small>Yağış ${yuzde(g.yagis)}${g.kar >= 0.5 ? ` · ${String(Math.round(g.kar)||1)} cm kar` : ''}</small></span><span class="hmin">${derece(g.min)}</span><i class="hc"><i style="left:${Math.round((g.min - lo) / ar * 100)}%;right:${Math.round((hi - g.max) / ar * 100)}%"></i></i><b class="hmax">${derece(g.max)}</b></div>`).join('')}</div>`;
};
const SAAT_BETIK = `<script>(function () { try { const s = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Istanbul' }).slice(0, 13).replace(' ', 'T'), l = [...document.querySelectorAll('.hs [data-s]')]; if (l.some(x => x.dataset.s >= s)) l.forEach(x => { if (x.dataset.s < s) x.hidden = true; }); } catch {} })();</script>`;
const kucuk = s => s.toLocaleLowerCase('tr');
const gunCumle = t => t === today ? 'bugün' : t === HAVA_YARIN ? 'yarın' : gunYaz(t, { day: 'numeric', month: 'long', weekday: 'long' });
const karGunleri = gunler => gunler.filter(g => karli(g.kod) && g.kar >= 0.5);
const serpinti = gunler => gunler.find(g => karli(g.kod));
const karYok = gunler => { const g = serpinti(gunler); return g ? `Belirgin kar görünmüyor; ${gunCumle(g.tarih)} hafif kar serpintisi ihtimali var (yağış ihtimali ${yuzde(g.yagis)}).` : `Şehir merkezinde önümüzdeki ${gunler.length} gün için kar görünmüyor.`; };
const haftaSonu = haftaGunu(today) === 0 ? [today] : [gunEkle(today, 6 - haftaGunu(today)), gunEkle(today, 7 - haftaGunu(today))];
const kisMevsimi = [11, 12, 1, 2, 3].includes(+today.slice(5, 7));
const kesin = y => typeof y === 'number' && y >= 60 ? 'bekleniyor' : 'ihtimali var';
const havaSSS = (ad, gunler) => {
  const B = bulunma(ad), ya = gunler.find(g => g.tarih === HAVA_YARIN), hs = gunler.filter(g => haftaSonu.includes(g.tarih)), kar = karGunleri(gunler), yag = gunler.filter(g => yagisli(g.kod) && (g.yagis ?? 0) >= 30), s = [];
  if (ya) s.push([`${B} yarın hava nasıl olacak?`, `${gunYaz(ya.tarih, { day: 'numeric', month: 'long', weekday: 'long' })} günü ${kucuk(wmo(ya.kod, true) || 'değişken')} hava bekleniyor. En yüksek ${derece(ya.max)}, en düşük ${derece(ya.min)}, yağış ihtimali ${yuzde(ya.yagis)}.`]);
  if (hs.length && gunler.length > 3) s.push([`${B} hafta sonu hava nasıl?`, hs.map(g => `${gunYaz(g.tarih, { weekday: 'long' })} ${kucuk(wmo(g.kod, true) || 'değişken')}, ${derece(g.max)} / ${derece(g.min)}, yağış ihtimali ${yuzde(g.yagis)}`).join('. ') + '.']);
  if (gunler.length > 3 && (kisMevsimi || kar.length)) s.push([`${B} kar yağacak mı?`, kar.length ? `Tahmine göre ilk kar ${gunCumle(kar[0].tarih)} görünüyor: yaklaşık ${Math.round(kar[0].kar) || 1} cm, yağış ihtimali ${yuzde(kar[0].yagis)}.${kar.length > 1 ? ` Önümüzdeki ${gunler.length} günde toplam ${kar.length} gün kar görünüyor.` : ''}${kar[0].tarih > gunEkle(today, 6) ? ' Bir haftadan uzak günler değişebilir.' : ''}` : `${karYok(gunler)} Yüksek kesimlerde durum farklı olabilir.`]);
  if (gunler.length > 3) s.push([`${B} ne zaman yağış var?`, yag.length ? `${yag.slice(0, 3).map(g => `${gunCumle(g.tarih)} (${kucuk(wmo(g.kod, true))}, %${g.yagis})`).join(', ')}${yag.length > 3 ? ' ve sonrasında başka günler' : ''}.`.replace(/^./, c => c.toLocaleUpperCase('tr')) : `Önümüzdeki ${gunler.length} günde belirgin bir yağış görünmüyor.`]);
  return s;
};
const sssKarti = (baslik, s) => s.length ? `<section class="card"><h2 class="lbl" style="margin:0">${esc(baslik)}</h2>${s.map(([q, a]) => `<h3 class="hq">${esc(q)}</h3><p class="info">${esc(a)}</p>`).join('')}</section>` : '';
let havaOzel = [];
if (HV) {
  const kaynakH = `<a href="${esc(HV.kaynak?.url || 'https://open-meteo.com/')}" rel="noopener">${esc(HV.kaynak?.ad || 'Open-Meteo')}</a>`;
  const saat = new Date(HV.alindi).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
  const bilgiH = 'Tahminler, Open-Meteo hava modeli verisinden il merkezi için alınır. Anlık değerler gün içinde yarım saatte bir, saatlik ve 15 günlük tahmin üç saatte bir yenilenir. İlk 3 gün en güvenilir bölümdür; bir haftadan sonrası kesin tahmin değil, genel gidiş olarak okunmalıdır. İlçelerde ve yüksek kesimlerde değerler farklı olabilir. Resmî uyarılar için Meteoroloji Genel Müdürlüğü\'nü izleyin.';
  const varIller = iller.filter(il => havaVar(il.slug));
  const G = Object.fromEntries(varIller.map(il => [il.slug, havaGunleri(il.slug, HV.iller[il.slug])]));
  const uzun = varIller.length > 70 && varIller.every(il => G[il.slug].length > 7);
  const karListe = uzun ? varIller.map(il => ({ il, kar: karGunleri(G[il.slug]) })).filter(x => x.kar.length).sort((a, c) => a.kar[0].tarih < c.kar[0].tarih ? -1 : a.kar[0].tarih > c.kar[0].tarih ? 1 : c.kar[0].kar - a.kar[0].kar) : [];
  havaOzel = uzun ? [['yarin', 'Yarın hava nasıl olacak?'], ['hafta-sonu', 'Hafta sonu hava durumu'], ...(karListe.length ? [['kar-yagisi', 'Kar ne zaman yağacak?']] : [])] : [];
  const ozelKart = haric => { const l = [...(haric ? [['', '81 il hava durumu']] : []), ...havaOzel.filter(x => x[0] !== haric)]; return l.length ? `<section class="card"><h2 class="lbl" style="margin:0">Hava durumu sayfaları</h2><div class="ilce">${l.map(([s, a]) => `<a href="/hava-durumu/${s ? s + '/' : ''}">${a}</a>`).join('')}</div></section>` : ''; };
  const simdi = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 13);
  for (const il of varIller) {
    const w = HV.iller[il.slug], gunler = G[il.slug], bu = gunler[0], ya = gunler[1], ad = il.ad, n = gunler.length;
    const durum = wmo(w.kod, w.gunduz) || wmo(bu.kod, true), saatler = (HD?.iller?.[il.slug]?.saatler || []).filter(s => s[0] >= simdi).slice(0, 30);
    const ilk3 = gunler.slice(0, 3), yagis3 = ilk3.filter(g => yagisli(g.kod) && (g.yagis ?? 0) >= 30);
    const ek = [Number.isFinite(w.his) ? `<span>Hissedilen <b>${derece(w.his)}</b></span>` : '', Number.isFinite(w.nem) ? `<span>Nem <b>%${w.nem}</b></span>` : '', Number.isFinite(w.ruzgar) ? `<span>Rüzgâr <b>${w.ruzgar} km/sa</b></span>` : '', bu.dogus && bu.batis ? `<span>Gün doğumu <b>${bu.dogus}</b></span><span>Gün batımı <b>${bu.batis}</b></span>` : ''].join('');
    sayfaYaz(`hava-durumu/${il.slug}/index.html`, {
      baslik: n > 7 ? `${ad} Hava Durumu: 3 Günlük, ${n} Günlük ve Saatlik` : `${ad} Hava Durumu: Bugün, Yarın, ${n} Günlük Tahmin`,
      aciklama: `${ad} hava durumu şu an ${derece(w.t)}${durum ? ', ' + kucuk(durum) : ''}. Bugün ${derece(bu.max)} / ${derece(bu.min)}${ya ? `, yarın ${derece(ya.max)} / ${derece(ya.min)} ${kucuk(wmo(ya.kod, true))}` : ''}. Saatlik, 3 günlük${n > 7 ? ` ve ${n} günlük` : ''} tahmin.`,
      crumb: `<a href="/">Ana sayfa</a> › <a href="/hava-durumu/">Hava durumu</a> › ${esc(ad)}`,
      ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Hava durumu', `${SITE_URL}/hava-durumu/`], [ad, `${SITE_URL}/hava-durumu/${il.slug}/`]])),
      script: PAYLAS_BETIK + (saatler.length ? SAAT_BETIK : ''),
      govde: `<header><h1 class="disp">${esc(ad)} hava durumu</h1>
<div class="sub"><span>${esc(tarihYazi(today))} · saat ${esc(saat)} itibarıyla</span></div></header>
<section class="card hava${w.gunduz ? '' : ' gece'}"><div class="hust">${ikon(w.kod, w.gunduz)}<div><b class="hb1 disp">${derece(w.t)}</b><span>${esc(durum)}</span></div><div class="hyan"><b>${derece(bu.max)} / ${derece(bu.min)}</b><small>bugün en yüksek / en düşük</small><b>${yuzde(bu.yagis)}</b><small>yağış ihtimali</small></div></div>
${ek ? `<div class="hek">${ek}</div>` : ''}
<p class="info">${esc(`${bulunma(ad)} bugün ${kucuk(wmo(bu.kod, true) || 'değişken')} hava var, sıcaklık ${derece(bu.min)} ile ${derece(bu.max)} arasında.${ya ? ` Yarın ${kucuk(wmo(ya.kod, true) || 'değişken')}, en yüksek ${derece(ya.max)}.` : ''} ${yagis3.length ? `3 gün içinde yağış ${kesin(Math.max(...yagis3.map(g => g.yagis)))}: ${yagis3.map(g => gunCumle(g.tarih)).join(', ')}.` : '3 gün içinde belirgin yağış görünmüyor.'}`)}</p></section>
${ilk3.length > 1 ? `<section class="card"><h2>${esc(ad)} için ${ilk3.length} günlük hava durumu</h2><div class="h3g">${ilk3.map(g => `<div><b>${gunEtiket(g.tarih)}</b><small>${gunYaz(g.tarih, { day: 'numeric', month: 'long' })}</small>${ikon(g.kod)}<strong>${derece(g.max)} <em>${derece(g.min)}</em></strong><span>${esc(wmo(g.kod, true) || '—')}</span><small>Yağış ${yuzde(g.yagis)}</small></div>`).join('')}</div></section>` : ''}
${saatler.length > 5 ? `<section class="card"><h2>${esc(ad)} saatlik hava durumu</h2><div class="hs" tabindex="0" aria-label="Saatlik tahmin, yana kaydırın">${saatler.map(s => `<div data-s="${s[0]}"><small>${s[0].slice(11)}:00</small>${ikon(s[3], s[0].slice(11) >= (bu.dogus || '07').slice(0, 2) && s[0].slice(11) <= (bu.batis || '18').slice(0, 2))}<b>${derece(s[1])}</b><small>${yuzde(s[2])}</small></div>`).join('')}</div><div class="src">Alttaki yüzde, o saatteki yağış ihtimalidir.</div></section>` : ''}
${n > 3 ? `<section class="card"><h2>${esc(ad)} ${n} günlük hava durumu</h2>${gunListesi(gunler)}<div class="src">Bir haftadan sonraki günler değişebilir, genel gidiş olarak okuyun. Kaynak: ${kaynakH} · il merkezi</div></section>` : `<div class="src">Kaynak: ${kaynakH} · il merkezi</div>`}
${paylas(`${ad} hava durumu bugün:`, `${SITE_URL}/hava-durumu/${il.slug}/`)}
${sssKarti(`${ad} hava durumu: merak edilenler`, havaSSS(ad, gunler))}
${ilceKarti(il, 'hava')}
${ozelKart('')}
${ilBaglantiKarti(il, 'hava')}
<section class="card"><h2 class="lbl" style="margin:0">Tahminler nereden geliyor?</h2><p class="info">${bilgiH}</p></section>`,
    });
    hvSayfalari.push({ yol: `hava-durumu/${il.slug}/`, tarih: today });
  }
  const alfabe = [...varIller].sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
  const ozelSayfa = (slug, h1, baslik, aciklama, alt, govde) => {
    sayfaYaz(`hava-durumu/${slug}/index.html`, {
      baslik, aciklama, script: PAYLAS_BETIK,
      crumb: `<a href="/">Ana sayfa</a> › <a href="/hava-durumu/">Hava durumu</a> › ${esc(h1)}`,
      ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Hava durumu', `${SITE_URL}/hava-durumu/`], [h1, `${SITE_URL}/hava-durumu/${slug}/`]])),
      govde: `<header><h1 class="disp">${esc(h1)}</h1><div class="sub"><span>${esc(alt)}</span></div></header>
${govde}
${paylas(h1, `${SITE_URL}/hava-durumu/${slug}/`)}
${ozelKart(slug)}
<section class="card"><h2 class="lbl" style="margin:0">Tahminler nereden geliyor?</h2><p class="info">${bilgiH}</p></section>`,
    });
    hvSayfalari.push({ yol: `hava-durumu/${slug}/`, tarih: today });
  };
  const ilAd = Object.fromEntries(varIller.map(il => [il.slug, il]));
  const buyuk = ['istanbul', 'ankara', 'izmir', 'bursa', 'antalya', 'konya'].map(s => ilAd[s]).filter(Boolean);
  const gunTablosu = t => `<table class="tbl ht"><thead><tr><th>İl</th><th>Durum</th><th>Gündüz</th><th>Gece</th><th>Yağış</th></tr></thead><tbody>${alfabe.map(il => { const g = G[il.slug].find(x => x.tarih === t); return g ? `<tr><td><a href="/hava-durumu/${il.slug}/">${esc(il.ad)}</a></td><td>${ikon(g.kod)}<span>${esc(wmo(g.kod, true) || '—')}</span></td><td>${derece(g.max)}</td><td>${derece(g.min)}</td><td>${yuzde(g.yagis)}</td></tr>` : ''; }).join('')}</tbody></table>`;
  const genel = t => { const l = varIller.map(il => ({ il, g: G[il.slug].find(x => x.tarih === t) })).filter(x => x.g), s = [...l].sort((a, c) => c.g.max - a.g.max), so = [...l].sort((a, c) => a.g.min - c.g.min), kr = l.filter(x => karli(x.g.kod)).length, yg = l.filter(x => yagisli(x.g.kod) && !karli(x.g.kod)).length; return `En sıcak il ${s[0].il.ad} (${derece(s[0].g.max)}), en soğuk il ${so[0].il.ad} (${derece(so[0].g.min)}). ${yg || kr ? `${[yg ? `${yg} ilde yağmur` : '', kr ? `${kr} ilde kar` : ''].filter(Boolean).join(', ')} görünüyor.` : 'İl merkezlerinde yağış görünmüyor.'}`; };
  if (uzun) {
    const yz = gunYaz(HAVA_YARIN, { day: 'numeric', month: 'long', weekday: 'long' });
    ozelSayfa('yarin', 'Yarın hava nasıl olacak?', `Yarın Hava Nasıl Olacak? ${yz}, 81 İl`, `Yarın (${yz}) hava durumu: ${genel(HAVA_YARIN)} 81 ilin gündüz ve gece sıcaklığı, yağış ihtimali.`, `${yz} · 81 il merkezi`,
      `<section class="card"><p class="info">${esc(genel(HAVA_YARIN))}</p></section>${sssKarti('Büyük şehirlerde yarın', buyuk.map(il => { const g = G[il.slug][1]; return [`${bulunma(il.ad)} yarın hava nasıl?`, `${wmo(g.kod, true)}, en yüksek ${derece(g.max)}, en düşük ${derece(g.min)}, yağış ihtimali ${yuzde(g.yagis)}.`]; }))}<section class="card"><h2>81 ilde yarınki hava</h2>${gunTablosu(HAVA_YARIN)}</section>`);
    const hsY = haftaSonu.map(t => gunYaz(t, { day: 'numeric', month: 'long' })).join(' ve ');
    ozelSayfa('hafta-sonu', 'Hafta sonu hava durumu', `Hafta Sonu Hava Durumu: ${hsY}, 81 İl`, `Hafta sonu hava nasıl olacak? ${gunYaz(haftaSonu[0], { weekday: 'long' })}: ${genel(haftaSonu[0])} 81 il için tahmin.`, `${hsY} · 81 il merkezi`,
      haftaSonu.map(t => `<section class="card"><h2>${gunYaz(t, { weekday: 'long' })}, ${gunYaz(t, { day: 'numeric', month: 'long' })}</h2><p class="info">${esc(genel(t))}</p>${gunTablosu(t)}</section>`).join(''));
  }
  if (karListe.length) {
    const sinir = gunEkle(today, 6), yakin = karListe.filter(x => x.kar[0].tarih <= sinir), uzak = karListe.filter(x => x.kar[0].tarih > sinir);
    const tablo = l => `<table class="tbl ht"><thead><tr><th>İl</th><th>İlk kar</th><th>Miktar</th><th>İhtimal</th></tr></thead><tbody>${l.map(({ il, kar }) => `<tr><td><a href="/hava-durumu/${il.slug}/">${esc(il.ad)}</a></td><td>${gunYaz(kar[0].tarih, { day: 'numeric', month: 'short', weekday: 'short' })}</td><td>${Math.round(kar[0].kar) || 1} cm</td><td>${yuzde(kar[0].yagis)}</td></tr>`).join('')}</tbody></table>`;
    ozelSayfa('kar-yagisi', 'Kar ne zaman yağacak?', `Kar Ne Zaman Yağacak? İl İl Kar Tahmini (${gunYaz(today, { day: 'numeric', month: 'long' })})`, `${yakin.length ? `Bu hafta ${yakin.length} il merkezinde kar görünüyor: ${yakin.slice(0, 4).map(x => x.il.ad).join(', ')}${yakin.length > 4 ? ' ve diğerleri' : ''}.` : 'Bu hafta il merkezlerinde belirgin kar görünmüyor.'} İstanbul, Ankara ve 81 il için kar tahmini, günü ve miktarı.`, `${tarihYazi(today)} · saat ${saat} itibarıyla · 15 günlük tahmin`,
      `<section class="card"><h2>Önümüzdeki 7 günde kar görünen iller</h2>${yakin.length ? tablo(yakin) : '<p class="info">İl merkezlerinde belirgin kar görünmüyor. Yüksek kesimlerde durum farklı olabilir.</p>'}</section>
${sssKarti('Büyük şehirlerde kar', buyuk.map(il => { const k = karGunleri(G[il.slug]); return [`${bulunma(il.ad)} kar ne zaman yağacak?`, k.length ? `İlk kar ${gunCumle(k[0].tarih)} görünüyor: yaklaşık ${Math.round(k[0].kar) || 1} cm, yağış ihtimali ${yuzde(k[0].yagis)}.${k[0].tarih > sinir ? ' Bir haftadan uzak olduğu için değişebilir.' : ''}` : karYok(G[il.slug])]; }))}
${uzak.length ? `<section class="card"><h2>Sonraki hafta kar ihtimali olan iller</h2><p class="info">Bir haftadan uzak tahminler sık değişir; bu listeyi kesin bilgi olarak almayın.</p>${tablo(uzak)}</section>` : ''}`);
  }
  const sicak = [...varIller].sort((a, b) => HV.iller[b.slug].t - HV.iller[a.slug].t);
  sayfaYaz('hava-durumu/index.html', {
    baslik: uzun ? 'Hava Durumu: 81 İl 3 Günlük, 15 Günlük ve Saatlik Tahmin' : 'Hava Durumu Bugün · 81 İl Sıcaklık ve Tahmin · Bugün Ne Oldu',
    aciklama: `81 ilde bugünün hava durumu (${tarihYazi(today)}): ${genel(today)} Saatlik, yarın, hafta sonu ve 15 günlük tahmin.`,
    crumb: '<a href="/">Ana sayfa</a> › Hava durumu',
    ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Hava durumu', `${SITE_URL}/hava-durumu/`]])),
    govde: `<header><h1 class="disp">Hava durumu</h1><div class="sub"><span>${esc(tarihYazi(today))} · saat ${esc(saat)} itibarıyla · 81 il merkezi</span></div></header>
<section class="card"><h2 class="lbl" style="margin:0">Şu an en sıcak ve en soğuk iller</h2><div class="tiles"><div class="tile"><span>En sıcak</span><b>${derece(HV.iller[sicak[0].slug].t)}</b><small><a href="${sicak[0].slug}/">${esc(sicak[0].ad)}</a></small></div><div class="tile"><span>En soğuk</span><b>${derece(HV.iller[sicak.at(-1).slug].t)}</b><small><a href="${sicak.at(-1).slug}/">${esc(sicak.at(-1).ad)}</a></small></div></div></section>
${ozelKart('').replace('Hava durumu sayfaları', 'Yarın, hafta sonu ve kar')}
<section class="card"><h2>İl il hava durumu</h2><p class="info">İle dokununca saatlik${uzun ? ', 3 günlük ve 15 günlük' : ' ve 3 günlük'} tahmin açılır.</p><table class="tbl ht"><thead><tr><th>İl</th><th>Şu an</th><th>Bugün</th><th>Yağış</th></tr></thead><tbody>
${alfabe.map(il => { const w = HV.iller[il.slug], bu = G[il.slug][0]; return `<tr><td><a href="${il.slug}/">${esc(il.ad)}</a></td><td>${ikon(w.kod, w.gunduz)}${derece(w.t)}</td><td>${derece(bu.max)} / ${derece(bu.min)}</td><td>${yuzde(bu.yagis)}</td></tr>`; }).join('\n')}
</tbody></table><div class="src">Kaynak: ${kaynakH}</div></section>
<section class="card"><h2 class="lbl" style="margin:0">Tahminler nereden geliyor?</h2><p class="info">${bilgiH}</p></section>`,
  });
}


// ---- ilçe sayfaları: /namaz-vakitleri/{il}/{ilce}/ ve /hava-durumu/{il}/{ilce}/ ----
const ilceNmSayfalari = [], ilceHvSayfalari = [];
{
  const AD = ['İmsak', 'Güneş', 'Öğle', 'İkindi', 'Akşam', 'Yatsı'];
  const yarin = new Date(today + 'T12:00:00Z'); yarin.setUTCDate(yarin.getUTCDate() + 1);
  const YARIN = yarin.toISOString().slice(0, 10);
  const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const ayAdi = `${AYLAR[+today.slice(5, 7) - 1]} ${today.slice(0, 4)}`;
  const kisaGun = t => new Date(t + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'UTC' });
  const kaynakN = '<a href="https://aladhan.com/" rel="noopener">Aladhan (Diyanet yöntemi)</a>';
  const kaynakH = '<a href="https://open-meteo.com/" rel="noopener">Open-Meteo</a>';
  const saatH = ILH ? new Date(ILH.alindi).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }) : '';
  const gunAdi = t => t === today ? 'Bugün' : new Date(t + 'T12:00:00Z').toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  for (const il of iller) for (const ilce of il.ilceler) {
    const ad = `${ilce.ad}`, tam = `${ilce.ad} (${il.ad})`;
    const digerLink = (tur) => `<section class="card"><h2 class="lbl" style="margin:0">${esc(ilce.ad)} için diğer sayfalar</h2><div class="ilce">${[
      tur !== 'namaz' && ilceNamazVar(il.slug, ilce.slug) ? `<a href="/namaz-vakitleri/${il.slug}/${ilce.slug}/">${esc(ad)} namaz vakitleri</a>` : '',
      tur !== 'hava' && ilceHavaVar(il.slug, ilce.slug) ? `<a href="/hava-durumu/${il.slug}/${ilce.slug}/">${esc(ad)} hava durumu</a>` : '',
      `<a href="/${tur === 'namaz' ? 'namaz-vakitleri' : 'hava-durumu'}/${il.slug}/">${esc(il.ad)} geneli</a>`,
    ].filter(Boolean).join('')}</div></section>`;
    if (ilceNamazVar(il.slug, ilce.slug)) {
      const g = ILN[il.slug][ilce.slug], bu = g[today], ya = vakitOk(g[YARIN]) ? g[YARIN] : null;
      const ay = Object.keys(g).filter(t => t >= today && t.slice(0, 7) === today.slice(0, 7) && vakitOk(g[t])).sort();
      const yol = `namaz-vakitleri/${il.slug}/${ilce.slug}/`;
      sayfaYaz(yol + 'index.html', {
        baslik: `${ad} Namaz Vakitleri Bugün (${il.ad}): İmsak, Öğle, Akşam · Bugün Ne Oldu`,
        aciklama: `${tam} namaz vakitleri (${tarihYazi(today)}): İmsak ${bu[0]}, Güneş ${bu[1]}, Öğle ${bu[2]}, İkindi ${bu[3]}, Akşam ${bu[4]}, Yatsı ${bu[5]}. ${ayAdi} aylık vakitler.`,
        crumb: `<a href="/">Ana sayfa</a> › <a href="/namaz-vakitleri/">Namaz vakitleri</a> › <a href="/namaz-vakitleri/${il.slug}/">${esc(il.ad)}</a> › ${esc(ad)}`,
        ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Namaz vakitleri', `${SITE_URL}/namaz-vakitleri/`], [il.ad, `${SITE_URL}/namaz-vakitleri/${il.slug}/`], [ad, `${SITE_URL}/${yol}`]])),
        script: PAYLAS_BETIK + namazBetigi({ [today]: bu, ...(ya ? { [YARIN]: ya } : {}) }),
        govde: `<header><h1 class="disp">${esc(ad)} namaz vakitleri</h1>
<div class="sub"><span id="gun">${esc(tarihYazi(today))}</span><span>${esc(il.ad)}</span><span class="badge" id="sonraki"></span></div></header>
<section class="card"><div class="tiles" id="vakit">${bu.map((x, k) => `<div class="tile"><span>${AD[k]}</span><b>${x}</b></div>`).join('')}</div>
<div class="src">Kaynak: ${kaynakN} · ${esc(ad)} ilçe merkezi</div></section>
${ay.length > 1 ? `<section class="card"><h2 class="lbl" style="margin:0">${esc(ad)} ${esc(ayAdi)} namaz vakitleri</h2><table class="tbl"><thead><tr><th>Gün</th>${AD.map(a => `<th>${a}</th>`).join('')}</tr></thead><tbody>
${ay.map(t => `<tr><td>${esc(kisaGun(t))}</td>${g[t].map(x => `<td>${x}</td>`).join('')}</tr>`).join('\n')}
</tbody></table></section>` : ''}
${paylas(`${ad} namaz vakitleri bugün:`, `${SITE_URL}/${yol}`)}
${digerLink('namaz')}
${ilceKarti(il, 'namaz', ilce.slug)}
<section class="card"><h2 class="lbl" style="margin:0">Vakitler nasıl hesaplanıyor?</h2><p class="info">Vakitler, Aladhan servisinde Diyanet İşleri Başkanlığı'nın hesaplama yöntemiyle ${esc(ad)} ilçe merkezinin konumu için hesaplanır. Diyanet'in yayımladığı takvimle arada bir iki dakikalık farklar olabilir.</p></section>`,
      });
      ilceNmSayfalari.push({ yol, tarih: today });
    }
    if (ilceHavaVar(il.slug, ilce.slug)) {
      const w = ILH.iller[il.slug][ilce.slug], i = w.gunler.findIndex(g => g?.tarih === today), bu = w.gunler[i];
      const gunler = w.gunler.slice(i).filter(g => g && /^\d{4}-\d\d-\d\d$/.test(g.tarih) && typeof g.max === 'number' && typeof g.min === 'number');
      const durum = wmo(w.kod, w.gunduz) || wmo(bu.kod, true);
      const yol = `hava-durumu/${il.slug}/${ilce.slug}/`;
      sayfaYaz(yol + 'index.html', {
        noindex: true,
        baslik: `${ad} Hava Durumu Bugün (${il.ad}) ve ${gunler.length} Günlük Tahmin · Bugün Ne Oldu`,
        aciklama: `${tam} hava durumu: ${derece(w.t)}${durum ? ', ' + durum.toLocaleLowerCase('tr') : ''}. Bugün en yüksek ${derece(bu.max)}, en düşük ${derece(bu.min)}${typeof bu.yagis === 'number' ? `, yağış ihtimali %${bu.yagis}` : ''}. ${gunler.length} günlük tahmin.`,
        crumb: `<a href="/">Ana sayfa</a> › <a href="/hava-durumu/">Hava durumu</a> › <a href="/hava-durumu/${il.slug}/">${esc(il.ad)}</a> › ${esc(ad)}`,
        ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Hava durumu', `${SITE_URL}/hava-durumu/`], [il.ad, `${SITE_URL}/hava-durumu/${il.slug}/`], [ad, `${SITE_URL}/${yol}`]])),
        script: PAYLAS_BETIK,
        govde: `<header><h1 class="disp">${esc(ad)} hava durumu</h1>
<div class="sub"><span>${esc(tarihYazi(today))} · saat ${esc(saatH)} itibarıyla</span><span>${esc(il.ad)}</span></div></header>
<section class="card"><div class="tiles"><div class="tile"><span>Şu an</span><b>${derece(w.t)}</b><small>${esc(durum)}</small></div><div class="tile"><span>Bugün</span><b>${derece(bu.max)} / ${derece(bu.min)}</b><small>en yüksek / en düşük</small></div><div class="tile"><span>Yağış ihtimali</span><b>${typeof bu.yagis === 'number' ? '%' + bu.yagis : '—'}</b><small>bugün</small></div></div>
<div class="src">Kaynak: ${kaynakH} · ${esc(ad)} ilçe merkezi</div></section>
${gunler.length > 1 ? `<section class="card"><h2 class="lbl" style="margin:0">${gunler.length} günlük tahmin</h2>${gunListesi(gunler)}</section>` : ''}
${paylas(`${ad} hava durumu bugün:`, `${SITE_URL}/${yol}`)}
${digerLink('hava')}
${ilceKarti(il, 'hava', ilce.slug)}
<section class="card"><h2 class="lbl" style="margin:0">Tahminler nereden geliyor?</h2><p class="info">Tahminler, Open-Meteo hava modeli verisinden ${esc(ad)} ilçe merkezinin konumu için alınır ve günde dört kez yenilenir. Yağış değeri, gün içinde yağış görülme olasılığıdır. Yüksek kesimlerde ve köylerde değerler farklı olabilir.</p></section>`,
      });
      ilceHvSayfalari.push({ yol, tarih: today });
    }
  }
}

// ---- döviz ve altın: /doviz-altin/ ----
let dovizSayfasi = false;
{
  const dv = T.doviz, al = T.altin, btc = T.bitcoin;
  const kurlar = Array.isArray(dv?.kurlar) && /^\d{4}-\d\d-\d\d$/.test(str(dv?.bulten)) && gunFark(today, dv.bulten) <= 4 ? dv.kurlar.filter(k => typeof k?.deger === 'number' && str(k.ad)) : [];
  const altin = Array.isArray(al?.satirlar) && al.alindi && (Date.now() - new Date(al.alindi)) < 36 * 36e5 ? al.satirlar.filter(k => typeof k?.deger === 'number' && str(k.ad)) : [];
  if (kurlar.length) {
    const dg = x => typeof x !== 'number' ? '' : x === 0 ? 'değişmedi' : `${x > 0 ? '+' : '−'}%${nf2(Math.abs(x))}`;
    const nf4 = x => Number(x).toLocaleString('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
    const nf0 = x => Number(x).toLocaleString('tr-TR', { maximumFractionDigits: 0 });
    const usd = kurlar.find(k => k.kod === 'USD'), eur = kurlar.find(k => k.kod === 'EUR');
    const gram = altin.find(k => k.kod === 'gram-altin');
    const btcOk = typeof btc?.try === 'number' && btc.alindi && (Date.now() - new Date(btc.alindi)) < 8 * 36e5;
    sayfaYaz('doviz-altin/index.html', {
      baslik: usd && gram ? `Dolar Kaç TL? ${nf2(usd.deger)} · Gram Altın ${nf0(gram.deger)} TL (${tarihYazi(today)})` : 'Dolar, Euro ve Altın Bugün Kaç TL? Güncel Kurlar',
      aciklama: `Güncel döviz kurları ve altın fiyatları (${tarihYazi(today)}): ${[usd && `dolar ${nf4(usd.deger)} TL`, eur && `euro ${nf4(eur.deger)} TL`, gram && `gram altın ${nf0(gram.deger)} TL`].filter(Boolean).join(', ')}. TCMB ve serbest piyasa verisi.`,
      crumb: '<a href="/">Ana sayfa</a> › Döviz ve altın',
      ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Döviz ve altın', `${SITE_URL}/doviz-altin/`]])),
      script: PAYLAS_BETIK,
      govde: `<header><h1 class="disp">Döviz ve altın</h1><div class="sub"><span>${esc(tarihYazi(today))}</span></div></header>
<section class="card"><h2 class="lbl" style="margin:0">Döviz kurları</h2><div class="tiles">${kurlar.map(k => `<div class="tile"><span>${esc(k.ad)}${k.kod ? ` (${esc(k.kod)})` : ''}</span><b>${nf4(k.deger)} ₺</b><small>${esc(dg(k.degisim))}</small></div>`).join('')}</div>
<div class="src">Kaynak: <a href="https://www.tcmb.gov.tr/" rel="noopener">TCMB</a> döviz satış kuru, ${esc(tarihYazi(dv.bulten))} bülteni (bir önceki bültene göre değişim)</div></section>
${altin.length ? `<section class="card"><h2 class="lbl" style="margin:0">Altın</h2><div class="tiles">${altin.map(k => `<div class="tile"><span>${esc(k.ad)}</span><b>${nf0(k.deger)} ₺</b><small>${esc(dg(k.degisim))}</small></div>`).join('')}</div>
<div class="src">Kaynak: <a href="${esc(al.kaynak?.url || 'https://finans.truncgil.com/')}" rel="noopener">${esc(al.kaynak?.ad || 'Truncgil Finans')}</a> (serbest piyasa satış, günlük değişim)</div></section>` : ''}
${btcOk ? `<section class="card"><h2 class="lbl" style="margin:0">Bitcoin</h2><div class="tiles"><div class="tile"><span>Bitcoin (TL)</span><b>${nf0(btc.try)} ₺</b><small>${esc(dg(btc.degisim))} · 24 saat</small></div>${typeof btc.usd === 'number' ? `<div class="tile"><span>Bitcoin (USD)</span><b>$${nf0(btc.usd)}</b><small>24 saatlik değişim</small></div>` : ''}</div>
<div class="src">Kaynak: <a href="https://www.coingecko.com/" rel="noopener">CoinGecko</a></div></section>` : ''}
${paylas('Bugünün döviz ve altın fiyatları:', `${SITE_URL}/doviz-altin/`)}
<section class="card"><h2 class="lbl" style="margin:0">Bu fiyatlar hakkında</h2><p class="info">Döviz kurları Türkiye Cumhuriyet Merkez Bankası'nın her iş günü yayımladığı gösterge niteliğindeki satış kurlarıdır; hafta sonu ve tatillerde son bülten geçerlidir. Bankalar ve döviz bürolarındaki alış-satış fiyatları farklı olabilir. Altın fiyatları serbest piyasa satış fiyatlarıdır, kuyumcuya göre değişir. Bu sayfa yatırım tavsiyesi değildir.</p></section>`,
    });
    dovizSayfasi = true;
  }
}

// ---- yemek tarifleri: /yemek-tarifleri/{slug}/ ----
const trSayfalari = [];
{
  const MEVSIM = { k: 'Kış', i: 'İlkbahar', y: 'Yaz', s: 'Sonbahar' };
  const mevsimYazi = m => String(m || '').length === 4 ? 'Her mevsim' : [...String(m || '')].map(c => MEVSIM[c]).filter(Boolean).join(', ');
  const tarifler = (readJSON('data/tarifler.json', { tarifler: [] }).tarifler || [])
    .filter(t => isObj(t) && /^[a-z0-9-]+$/.test(str(t.slug)) && str(t.ad) && Array.isArray(t.kisimlar) && t.kisimlar.length);
  const ay = +today.slice(5, 7), ses = ay === 12 || ay <= 2 ? 'k' : ay <= 5 ? 'i' : ay <= 8 ? 'y' : 's';
  const etiket = t => [t.sure && `${t.sure} dk`, str(t.zorluk), t.kisi && `${t.kisi} kişilik`].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('');
  const KUCUK = Object.fromEntries(Object.entries(fs.existsSync(P('data/tarif-foto.json')) ? readJSON('data/tarif-foto.json', {}) : {}).filter(([, f]) => f.kucuk && fs.existsSync(P(f.kucuk))).map(([s, f]) => [s, f.kucuk]));
  // Fotoğrafı olmayan tarifin kartında sade tabak çizimi durur
  const TABAK = '<svg class="tabak" viewBox="0 0 160 120" aria-hidden="true"><circle cx="80" cy="60" r="36"/><circle cx="80" cy="60" r="24"/><path d="M26 30v16a6 6 0 0 0 12 0V30M32 30v60M132 90V30c-8 4-11 14-11 26h11"/></svg>';
  const kart = t => `<a class="tarif" href="/yemek-tarifleri/${t.slug}/" data-m="${esc(t.kisimlar.flatMap(k => k.malzeme || []).map(m => str(m).replace(/[\d.,–]+|\([^)]*\)|\b(su|çay|yemek|tatlı|kaşığı|bardağı|adet|paket|orta|boy|için|üzeri|sosu|yarım|demet|dal|diş)\b/gi, " ").replace(/ +/g, " ").trim()).join(" "))}">${KUCUK[t.slug] ? `<img src="/${KUCUK[t.slug]}" alt="" width="400" height="300" loading="lazy">` : TABAK}<b>${esc(t.ad)}</b><small>${esc([t.sure && t.sure + ' dk', str(t.zorluk)].filter(Boolean).join(' · '))}</small></a>`;
  const STIL = `<style>.tags{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.tags span{background:var(--chip,#EEF1F6);border-radius:999px;padding:4px 12px;font-size:13px;font-weight:600}
.trf h3{font-size:17px;margin:14px 0 4px}.trf ul,.trf ol{margin:6px 0 0;padding-left:22px;line-height:1.6}.trf li{margin:4px 0}.trf ol li::marker{font-weight:700}
.ipucu{background:var(--chip,#EEF1F6);border-radius:12px;padding:12px 14px;margin:0}
.tarifler{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(150px,calc(50% - 5px)),1fr));gap:10px;margin-top:10px}
.tarif{display:flex;flex-direction:column;gap:2px;border:1px solid var(--line,#DDE2EA);border-radius:12px;padding:10px 12px;text-decoration:none;color:inherit}
.tarif img{width:calc(100% + 24px);margin:-10px -12px 6px;height:auto;aspect-ratio:4/3;object-fit:cover;border-radius:11px 11px 0 0}.tabak{width:calc(100% + 24px);margin:-10px -12px 6px;aspect-ratio:4/3;background:var(--chip,#EEF1F6);border-radius:11px 11px 0 0;fill:none;stroke:var(--mute);stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}.foto{margin:0}.foto img{width:100%;height:auto;max-height:520px;object-fit:cover;border-radius:16px;display:block}.foto figcaption{font-size:12px;color:var(--mute);margin-top:6px}
.tarif:hover{border-color:var(--accent,#1F43E0)}.tarif small{color:var(--mute,#5B6675)}</style>`;
  // Türler: yeni tariflerde "tur" alanı yazar, eskilerde addan bulunur. Her türün kendi liste sayfası vardır.
  const TURLER = [
    ['corba-tarifleri', 'Çorba', 'Çorba tarifleri', /corba/, 'Mercimekten tarhanaya, kışın içinizi ısıtacak ev çorbaları. Hepsi kolay bulunan malzemelerle, adım adım.'],
    ['balik-tarifleri', 'Balık', 'Balık tarifleri', /levrek|hamsi|palamut|istavrit/, 'Tava, buğulama, pilaki ve fırın: mevsiminde balığı kurutmadan pişirmenin yolları.'],
    ['makarna-pilav-tarifleri', 'Makarna', 'Makarna ve pilav tarifleri', /makarna|spagetti|manti|pilav/, 'Çabuk hazırlanan makarnalar, tane tane pilavlar ve tek tabakta doyuran öğünler.'],
    ['kahvaltilik-tarifler', 'Kahvaltı', 'Kahvaltılık tarifler', /menemen|cilbir|tost/, 'Hafta sonu sofrası için sıcak kahvaltılıklar: yumurtalılar, peynirliler ve hamur kızartmaları.'],
    ['salata-ve-meze-tarifleri', 'Salata ve meze', 'Salata ve meze tarifleri', /salata|mercimek-koftesi|fellah|saksuka|patlican-begendi/, 'Çay saatine, misafire ve yemeğin yanına: pratik salatalar, yoğurtlu mezeler ve soğuk tabaklar.'],
    ['et-ve-tavuk-yemekleri', 'Et ve tavuk', 'Et ve tavuk yemekleri', /tavuk|kofte|kuzu|tas-kebabi|ali-nazik|hunkar/, 'Köfte, güveç, kapama ve kebap: etin yumuşak kalması için süreler ve püf noktalarıyla.'],
    ['sebze-yemekleri', 'Sebze', 'Sebze ve zeytinyağlı yemekleri', /./, 'Etli, kıymalı ve zeytinyağlı sebze yemekleri; her mevsimin tezgâhına göre.'],
    ['tatli-tarifleri', 'Tatlı', 'Tatlı tarifleri', null, 'Sütlü tatlılardan helvaya, kekten kurabiyeye: şerbeti, kıvamı ve pişme süresi tam verilen tatlılar.'],
    ['hamur-isi-tarifleri', 'Hamur işi', 'Hamur işi tarifleri', null, 'Börek ve poğaça: yufka kurutmadan, hamur sertleştirmeden evde yapmanın yolları.'],
  ];
  const turu = t => str(t.tur) || TURLER.find(x => x[3]?.test(t.slug))[1];
  const turSlug = t => (TURLER.find(x => x[1] === turu(t)) || [])[0];
  const IFTAR = ['mercimek-corbasi', 'ezogelin-corbasi-ve-peynirli-borek', 'yayla-corbasi-ve-kiymali-pide', 'ramazan-pidesi', 'karniyarik', 'hunkar-begendi', 'tas-kebabi', 'izmir-kofte', 'etli-nohut-ve-bulgur-pilavi', 'zeytinyagli-yaprak-sarma', 'sigara-boregi', 'haydari', 'gullac', 'firin-sutlac', 'kabak-tatlisi'];
  // Fotoğraflar: Wikimedia Commons, serbest lisanslı; yazar ve lisans sayfada yazar (data/tarif-foto.json)
  const SSS = readJSON('data/tarif-sss.json', {}); // tarif sayfasındaki soru-cevaplar: aramada sorulan sorulardan seçildi
  const FOTO = fs.existsSync(P('data/tarif-foto.json')) ? readJSON('data/tarif-foto.json', {}) : {};
  for (const t of tarifler) {
    const ft = FOTO[t.slug] && fs.existsSync(P(FOTO[t.slug].dosya)) ? FOTO[t.slug] : null;
    const url = `${SITE_URL}/yemek-tarifleri/${t.slug}/`;
    const cok = t.kisimlar.length > 1;
    const malz = t.kisimlar.flatMap(k => (k.malzeme || []).map(str).filter(Boolean));
    const adim = t.kisimlar.flatMap(k => (k.yapilis || []).map(str).filter(Boolean));
    const ayni = tarifler.filter(x => turu(x) === turu(t)), sonraki = ayni.length > 1 ? ayni[(ayni.indexOf(t) + 1) % ayni.length] : null;
    const sira = tarifler.filter(x => str(x.mevsim).includes(ses)), bi = sira.indexOf(t);
    const yakin = (t.benzer || []).map(s => tarifler.find(x => x.slug === s)).filter(Boolean);
    const benzer = [...sira.slice(bi + 1), ...sira.slice(0, Math.max(bi, 0))].filter(x => x !== t && !yakin.includes(x)).slice(0, 6);
    sayfaYaz(`yemek-tarifleri/${t.slug}/index.html`, {
      gorsel: ft || undefined,
      baslik: `${t.ad.split(' ').map(k => k === 've' ? k : k[0].toLocaleUpperCase('tr') + k.slice(1)).join(' ')} Tarifi, Nasıl Yapılır?${t.sure ? ` ${t.sure} Dakikada` : ''}, Malzemeleri`,
      aciklama: `${t.ad} nasıl yapılır? ${str(t.ozet)} ${[t.sure && t.sure + ' dakika', t.kisi && t.kisi + ' kişilik'].filter(Boolean).join(', ')}; malzemeler ve adım adım yapılışı.`,
      crumb: '<a href="/">Ana sayfa</a> › <a href="/yemek-tarifleri/">Yemek tarifleri</a> › ' + esc(t.ad),
      ld: jsonld({ '@graph': [kirinti([['Ana sayfa', `${SITE_URL}/`], ['Yemek tarifleri', `${SITE_URL}/yemek-tarifleri/`], [t.ad, url]]), {
        '@type': 'Recipe', name: t.ad, description: str(t.ozet), recipeCuisine: 'Türk mutfağı', recipeCategory: turu(t), keywords: `${t.ad} tarifi, ${t.ad} nasıl yapılır, ${turu(t).toLocaleLowerCase('tr')}`,
        ...(t.sure ? { totalTime: `PT${t.sure}M` } : {}), ...(t.kisi ? { recipeYield: `${t.kisi} kişilik` } : {}),
        author: { '@type': 'Organization', name: 'Bugün Ne Oldu' }, ...(ft ? { image: [`${SITE_URL}/${ft.dosya}`] } : {}),
        recipeIngredient: malz, recipeInstructions: adim.map(x => ({ '@type': 'HowToStep', text: x })) }] }),
      script: PAYLAS_BETIK,
      govde: `${STIL}<header><h1 class="disp">${esc(t.ad)} tarifi</h1><div class="sub"><span>${esc(str(t.ozet))}</span></div><div class="tags">${etiket(t)}${mevsimYazi(t.mevsim) ? `<span>${esc(mevsimYazi(t.mevsim))}</span>` : ''}${turSlug(t) ? `<a href="/yemek-tarifleri/${turSlug(t)}/" style="font-size:13px;font-weight:600;padding:4px 4px">${esc(turu(t))} tarifleri →</a>` : ''}</div></header>
${ft ? `<figure class="foto"><img src="/${ft.dosya}" alt="${esc(ft.alt)}" width="${ft.w}" height="${ft.h}" fetchpriority="high"><figcaption>Fotoğraf: <a href="${esc(ft.sayfa)}" rel="noopener">${esc(ft.yazar)}</a>, Wikimedia Commons, ${ft.lisansUrl ? `<a href="${esc(ft.lisansUrl)}" rel="noopener">${esc(ft.lisans)}</a>` : esc(ft.lisans)} (kırpıldı)${ft.not ? ` · ${esc(ft.not)}` : ''}</figcaption></figure>` : ''}
<div class="mutfak"><button type="button" id="ekran" aria-pressed="false" hidden>Ekran kapanmasın</button><a id="alisveris" data-ad="${esc(t.ad)}" href="https://wa.me/?text=${encodeURIComponent(`${t.ad} malzemeleri: ${malz.join(', ')} ${url}`)}" target="_blank" rel="noopener">Alışveriş listesini gönder</a></div>
${t.kisimlar.map(k => `<section class="card trf"><div class="ikili"><div class="mlz"><h2>${esc((cok && str(k.ad)) || t.ad)} malzemeleri</h2><ul>${(k.malzeme || []).map(x => `<li><label><input type="checkbox"><span>${esc(x)}</span></label></li>`).join('')}</ul></div><div class="adm"><h2>${esc((cok && str(k.ad)) || t.ad)} nasıl yapılır?</h2><ol>${(k.yapilis || []).map(x => `<li><span>${esc(x)}</span></li>`).join('')}</ol></div></div></section>`).join('\n')}
${str(t.ipucu) ? `<section class="card"><p class="ipucu"><b>İpucu:</b> ${esc(t.ipucu)}</p></section>` : ''}
${SSS[t.slug]?.length ? `<section class="card trf"><h2 class="lbl" style="margin:0">${esc(t.ad)} hakkında sorulanlar</h2>${SSS[t.slug].map(([s, c]) => `<h3>${esc(s)}</h3><p style="margin:0;line-height:1.6">${esc(c)}</p>`).join('')}</section>` : ''}
${paylas(`${t.ad} tarifi:`, url)}
${sonraki ? `<section class="card"><h2 class="lbl" style="margin:0">Sıradaki tarif</h2><a class="siradaki" href="/yemek-tarifleri/${sonraki.slug}/">${KUCUK[sonraki.slug] ? `<img src="/${KUCUK[sonraki.slug]}" alt="" width="400" height="300" loading="lazy">` : TABAK}<span><b>${esc(sonraki.ad)} →</b><small>${esc(str(sonraki.ozet))}</small></span></a></section>` : ''}
${yakin.length ? `<section class="card"><h2 class="lbl" style="margin:0">Benzer tarifler</h2><div class="tarifler">${yakin.map(kart).join('')}</div></section>` : ''}
${benzer.length ? `<section class="card"><h2 class="lbl" style="margin:0">Bu mevsim başka ne pişirilir?</h2><div class="tarifler">${benzer.map(kart).join('')}</div><a href="/yemek-tarifleri/" style="font-weight:600;text-decoration:none;display:inline-block;margin-top:12px">Tüm tarifler →</a></section>` : ''}`,
    });
    trSayfalari.push({ yol: `yemek-tarifleri/${t.slug}/`, resim: ft?.dosya });
  }
  if (tarifler.length) {
    const turler = [...TURLER.map(([slug, ad, baslik, , giris]) => ({ slug, baslik, giris, l: tarifler.filter(t => turu(t) === ad) })),
      { slug: 'iftar-yemekleri', baslik: 'İftar yemekleri', giris: 'Ramazan sofrası için çorbadan tatlıya iftar önerileri: hafif bir çorbayla başlayın, bir ana yemek ve sütlü bir tatlıyla tamamlayın.', l: IFTAR.map(s => tarifler.find(t => t.slug === s)).filter(Boolean) }].filter(x => x.l.length >= 3);
    const turBaglanti = haric => `<div class="ilce">${turler.filter(x => x.slug !== haric).map(x => `<a href="/yemek-tarifleri/${x.slug}/">${esc(x.baslik)}</a>`).join('')}</div>`;
    for (const x of turler) {
      const url = `${SITE_URL}/yemek-tarifleri/${x.slug}/`, ilk = x.l.find(t => FOTO[t.slug]);
      sayfaYaz(`yemek-tarifleri/${x.slug}/index.html`, {
        gorsel: ilk ? FOTO[ilk.slug] : undefined,
        baslik: `${x.baslik.split(' ').map(k => k === 've' ? k : k[0].toLocaleUpperCase('tr') + k.slice(1)).join(' ')}: ${x.l.length} Kolay Ev Tarifi`,
        aciklama: `${x.l.slice(0, 5).map(t => t.ad).join(', ')} ve daha fazlası. ${x.giris}`,
        crumb: '<a href="/">Ana sayfa</a> › <a href="/yemek-tarifleri/">Yemek tarifleri</a> › ' + esc(x.baslik),
        ld: jsonld({ '@graph': [kirinti([['Ana sayfa', `${SITE_URL}/`], ['Yemek tarifleri', `${SITE_URL}/yemek-tarifleri/`], [x.baslik, url]]), { '@type': 'ItemList', name: x.baslik, itemListElement: x.l.map((t, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE_URL}/yemek-tarifleri/${t.slug}/` })) }] }),
        script: PAYLAS_BETIK,
        govde: `${STIL}<header><h1 class="disp">${esc(x.baslik)}</h1><div class="sub"><span>${esc(x.giris)}</span></div></header>
<section class="card"><h2 class="lbl" style="margin:0">${x.l.length} tarif</h2><div class="tarifler">${x.l.map(kart).join('')}</div></section>
${paylas(x.baslik + ':', url)}
<section class="card"><h2 class="lbl" style="margin:0">Diğer tarif bölümleri</h2>${turBaglanti(x.slug)}</section>`,
      });
      trSayfalari.push({ yol: `yemek-tarifleri/${x.slug}/`, resim: null });
    }
    const simdi = tarifler.filter(t => str(t.mevsim).includes(ses)), diger = tarifler.filter(t => !str(t.mevsim).includes(ses));
    sayfaYaz('yemek-tarifleri/index.html', {
      baslik: 'Bugün Ne Pişirsem? Mevsim Yemekleri ve Ev Tarifleri · Bugün Ne Oldu',
      aciklama: `${tarifler.length} ev yemeği tarifi: malzemeler, adım adım yapılış, pişirme süresi ve zorluk. Bu mevsim için önerilen yemekler.`,
      crumb: '<a href="/">Ana sayfa</a> › Yemek tarifleri',
      ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Yemek tarifleri', `${SITE_URL}/yemek-tarifleri/`]])),
      govde: `${STIL}<header><h1 class="disp">Yemek tarifleri</h1><div class="sub"><span>Bugün ne pişirsem? Mevsimine göre ev yemekleri, malzemeleri ve yapılışıyla.</span></div></header>
<div class="tsuz"><input type="search" id="tarifAra" placeholder="Evdeki malzeme ya da yemek adı: patates, kıyma, sütlaç…" aria-label="Tariflerde ara" autocomplete="off"><button type="button" id="tarifSec">Benim yerime seç</button></div>
<p class="info" id="tarifYok" hidden>Bu aramaya uyan tarif yok. Başka bir malzeme yazmayı deneyin.</p>
<section class="card"><h2 class="lbl" style="margin:0">Bölümler</h2>${turBaglanti()}</section>
${turler.filter(x => x.slug !== 'iftar-yemekleri').map(x => ({ ...x, l: [...x.l].sort((p, q) => str(q.mevsim).includes(ses) - str(p.mevsim).includes(ses)) })).map(x => `<section class="card tkat"><h2 class="disp"><a href="/yemek-tarifleri/${x.slug}/">${esc(x.baslik)}</a></h2><div class="tarifler">${x.l.map(kart).join('')}</div></section>`).join('\n')}`,
    });
  }
}

// ---- takvim sayfaları: /ramazan-imsakiyesi/, /ramazan-imsakiyesi/{il}/, /dini-gunler/, /resmi-tatiller/ ----
// Veri: data/takvim-{yıl}.json (Diyanet + 2429 sayılı Kanun) ve data/imsakiye-{yıl}.json (scripts/make-imsakiye.mjs).
// İçerik güne bağlı değildir; geri sayım ve "bugün" işareti tarayıcıda hesaplanır, böylece sayfalar her gün değişmez.
const takvimSayfalari = [];
const TK = readJSON('data/takvim-2027.json', null), IM = readJSON('data/imsakiye-2027.json', null);
if (TK) {
  const yil = TK.yil, R = TK.ramazan;
  const uzun = t => new Date(t + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const gunAd = t => new Date(t + 'T12:00:00Z').toLocaleDateString('tr-TR', { weekday: 'long', timeZone: 'UTC' });
  const kisa = t => [{ day: 'numeric', month: 'short' }, { weekday: 'short' }].map(o => new Date(t + 'T12:00:00Z').toLocaleDateString('tr-TR', { ...o, timeZone: 'UTC' }));
  const gunKisa = t => new Date(t + 'T12:00:00Z').toLocaleDateString('tr-TR', { weekday: 'short', timeZone: 'UTC' });
  const diyanet = `<a href="${esc(TK.kaynakDini.url)}" rel="noopener">${esc(TK.kaynakDini.ad)}</a>`;
  const takvimLinkleri = haric => `<section class="card"><h2 class="lbl" style="margin:0">${yil} takvimi</h2><div class="ilce">${[['ramazan-imsakiyesi', `${yil} Ramazan imsakiyesi`], ['dini-gunler', `${yil} dini günler ve kandiller`], ['resmi-tatiller', `${yil} resmî tatiller`], [`${yil}-takvimi`, `${yil} takvimi (PDF)`], ['namaz-vakitleri', 'Bugünün namaz vakitleri']].filter(x => x[0] !== haric).map(([y, a]) => `<a href="/${y}/">${a}</a>`).join('')}</div></section>`;
  // Listeyi bugüne göre işaretler: geçen günler soluk, sıradaki satır rozetli (data-t = başlangıç, data-s = bitiş)
  const siradakiBetik = `<script>
(function () {
  const b = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Istanbul'}).format(new Date()), el = document.getElementById('sayac');
  let bulundu = false;
  document.querySelectorAll('[data-t]').forEach(r => {
    if (r.dataset.s < b) { r.style.opacity = .5; return; }
    if (bulundu) return; bulundu = true;
    const g = Math.round((new Date(r.dataset.t) - new Date(b)) / 864e5);
    el.textContent = r.dataset.ad + (g > 0 ? ': ' + g + ' gün kaldı' : ': bugün');
  });
  if (!bulundu) el.hidden = true;
})();
</script>`;
  const basit = (yol, ad, o) => {
    sayfaYaz(`${yol}/index.html`, { ...o, crumb: `<a href="/">Ana sayfa</a> › ${esc(ad)}`,
      ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], [ad, `${SITE_URL}/${yol}/`]])), script: PAYLAS_BETIK + (o.script || '') });
    takvimSayfalari.push({ yol: `${yol}/`, pr: '0.8', resim: [`gorsel/${yol}.jpg`].find(f => fs.existsSync(P(f))) });
  };

  basit('dini-gunler', `${yil} dini günler`, {
    baslik: `${yil} Dini Günler ve Kandiller Takvimi: Ramazan, Bayram Ne Zaman?`,
    aciklama: `${yil} dini günler listesi: Ramazan ${uzun(R.bas)} ${gunAd(R.bas)} başlıyor, Ramazan Bayramı ${uzun(R.bayram)}, Kurban Bayramı 16 Mayıs. Kandiller, arefe ve bayram tarihleri.`,
    script: siradakiBetik,
    govde: `<header><h1 class="disp">${yil} dini günler ve kandiller</h1><div class="sub"><span class="badge" id="sayac"></span></div></header>
<section class="card"><table class="tbl"><thead><tr><th>Dini gün</th><th>Tarih</th><th>Gün</th></tr></thead><tbody>
${TK.dini.map(([t, a]) => `<tr data-t="${t}" data-s="${t}" data-ad="${esc(a)}"><td>${esc(a)}</td><td>${uzun(t)}</td><td>${gunAd(t)}</td></tr>`).join('\n')}
</tbody></table><div class="src">Kaynak: ${diyanet} ${yil} dini günler listesi</div></section>
${paylas(`${yil} dini günler ve kandiller:`, `${SITE_URL}/dini-gunler/`)}
<section class="card"><h2 class="lbl" style="margin:0">Bilmeniz gerekenler</h2><p class="info">Ramazan ${yil} yılında ${uzun(R.bas)} ${gunAd(R.bas)} günü başlar; ilk sahura bir önceki gece kalkılır. Ramazan ayı 29 gün sürer ve bayramın ilk günü ${uzun(R.bayram)} ${gunAd(R.bayram)} günüdür. Kandiller, tabloda yazan günün akşamında idrak edilir. Miraç Kandili hicri takvim kısa olduğu için ${yil} içinde iki kez gelir.</p></section>
${takvimLinkleri('dini-gunler')}`,
  });

  basit('resmi-tatiller', `${yil} resmî tatiller`, {
    baslik: `${yil} Resmî Tatil Günleri: Bayram Tatilleri Hangi Güne Geliyor?`,
    aciklama: `${yil} resmî tatiller listesi: Ramazan Bayramı 8–11 Mart, Kurban Bayramı 15–19 Mayıs, 23 Nisan Cuma, 30 Ağustos Pazartesi, 29 Ekim Cuma. Hafta sonuna bitişen tatiller.`,
    script: siradakiBetik,
    govde: `<header><h1 class="disp">${yil} resmî tatil günleri</h1><div class="sub"><span class="badge" id="sayac"></span></div></header>
<section class="card"><table class="tbl"><thead><tr><th>Tatil</th><th>Tarih</th><th>Gün</th></tr></thead><tbody>
${TK.resmi.map(([b, s, a, sure]) => `<tr data-t="${b}" data-s="${s}" data-ad="${esc(a)}"><td>${esc(a)}<br><small style="color:var(--mute)">${esc(sure)}</small></td><td>${b === s ? uzun(b) : b.slice(0, 7) === s.slice(0, 7) ? `${+b.slice(8)}–${uzun(s)}` : `${uzun(b)} – ${uzun(s)}`}</td><td>${b === s ? gunAd(b) : `${gunKisa(b)} – ${gunKisa(s)}`}</td></tr>`).join('\n')}
</tbody></table><div class="src">Kaynak: <a href="https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=2429&amp;MevzuatTur=1&amp;MevzuatTertip=5" rel="noopener">2429 sayılı Kanun</a> · Bayram tarihleri: ${diyanet}</div></section>
${paylas(`${yil} resmî tatil günleri:`, `${SITE_URL}/resmi-tatiller/`)}
<section class="card"><h2 class="lbl" style="margin:0">Hafta sonuyla birleşen tatiller</h2><p class="info">${yil} yılında yılbaşı (1 Ocak), 23 Nisan ve 29 Ekim Cuma gününe, 30 Ağustos ise Pazartesi gününe geliyor; bunlar hafta sonuyla birleşince üç günlük tatil olur. 29 Ekim'de tatil Perşembe öğleden sonra başlar. 1 Mayıs Cumartesi gününe denk gelir. 19 Mayıs, Kurban Bayramı'nın son günüyle çakışır.</p><p class="info">Ramazan Bayramı tatili Pazartesi 13.00'ten Perşembe akşamına kadardır. Aradaki günlerin kamu çalışanları için idari izin sayılıp sayılmayacağı ayrıca açıklanır; kanundaki tatil süreleri tablodaki gibidir.</p></section>
${takvimLinkleri('resmi-tatiller')}`,
  });

  // ---- /{yıl}-takvimi/: resmî tatilli yıllık takvim; resim ve yazdırılabilir PDF (scripts/make-gorsel.py) ----
  {
    const yol = `${yil}-takvimi`, gg = t => new Date(t + 'T12:00:00Z'), iso = d => d.toISOString().slice(0, 10), tamG = {}, yarim = {};
    for (const [b, s, a, sure] of TK.resmi) {
      for (let d = gg(b); iso(d) <= s; d.setUTCDate(d.getUTCDate() + 1)) (tamG[iso(d)] ??= a);
      if (/itibaren/.test(sure)) { delete tamG[b]; yarim[b] = a; }
    }
    const haftaIci = t => ![0, 6].includes(gg(t).getUTCDay());
    const say = f => (Object.keys(tamG).filter(f).length + Object.keys(yarim).filter(f).length / 2).toLocaleString('tr-TR');
    const aylar = Array.from({ length: 12 }, (_, m) => {
      const ilk = gg(`${yil}-${String(m + 1).padStart(2, '0')}-01`), bos = (ilk.getUTCDay() + 6) % 7; let h = '<s></s>'.repeat(bos);
      for (const d = new Date(ilk); d.getUTCMonth() === m; d.setUTCDate(d.getUTCDate() + 1)) { const t = iso(d), a = tamG[t] || yarim[t]; h += `<span data-g="${t}"${a ? ` title="${esc(a)}"` : ''} class="${tamG[t] ? 'tt' : yarim[t] ? 'ty' : haftaIci(t) ? '' : 'hs'}">${d.getUTCDate()}</span>`; }
      return `<div><h3>${ilk.toLocaleDateString('tr-TR', { month: 'long', timeZone: 'UTC' })}</h3><div class="tg">${['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'].map(x => `<b>${x}</b>`).join('')}${h}</div></div>`;
    }).join('');
    const dosya = `/gorsel/${yil}-takvimi`, varJ = fs.existsSync(P(dosya.slice(1) + '.jpg')), varP = fs.existsSync(P(dosya.slice(1) + '.pdf'));
    basit(yol, `${yil} takvimi`, {
      baslik: `${yil} Takvimi: Resmî Tatiller, Bayramlar ve Yazdırılabilir PDF`,
      aciklama: `${yil} yıllık takvim: 12 ay tek sayfada, resmî tatiller işaretli. Ramazan ${uzun(R.bas)}, Ramazan Bayramı ${uzun(R.bayram)}, Kurban Bayramı 16 Mayıs. Resim ve A4 PDF olarak ücretsiz indirin.`,
      script: `<script>(function () { const b = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Istanbul'}).format(new Date()); document.querySelector('[data-g="' + b + '"]')?.classList.add('bg'); })();</script>` + RESIM_BETIK,
      govde: `<style>.yt{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:22px 26px}.yt h3{margin:0 0 4px;font-size:17px}.tg{display:grid;grid-template-columns:repeat(7,1fr);text-align:center;font-size:15px;row-gap:2px;font-variant-numeric:tabular-nums}.tg b{font-size:11px;color:var(--mute)}.tg s{text-decoration:none}.tg span{line-height:28px;border-radius:7px}.tg .hs{color:#D3312B}.tg .tt{background:#D3312B;color:#fff;font-weight:700}.tg .ty{box-shadow:inset 0 0 0 2px #D3312B;font-weight:700}.tg .bg{outline:2px solid var(--accent)}@media (prefers-color-scheme:dark){.tg .hs{color:#FF8A84}}</style>
<header><h1 class="disp">${yil} takvimi</h1><div class="sub"><span>Resmî tatiller kırmızı, arefe ve yarım günler çerçeveli</span></div></header>
${varJ || varP ? `<div class="share">${varP ? `<a class="wa" href="${dosya}.pdf" download>PDF indir (A4)</a>` : ''}${varJ ? `<a href="${dosya}.jpg" download>Resim indir</a><button type="button" data-resim="${dosya}.jpg" data-metin="${yil} takvimi: buguneoldu.com" hidden>Resmi paylaş</button>` : ''}</div>` : ''}
<section class="card"><div class="yt">${aylar}</div></section>
<section class="card"><h2 class="lbl" style="margin:0">${yil} yılında kaç gün resmî tatil var?</h2><p class="info">${yil} yılında toplam ${say(() => true)} gün resmî tatil var; bunun ${say(haftaIci)} günü hafta içine denk geliyor. Yılbaşı, 23 Nisan, 30 Ağustos ve 29 Ekim hafta sonuyla birleştiği için üç günlük tatil oluyor. Ramazan Bayramı ${uzun(R.bayram)} ${gunAd(R.bayram)}, Kurban Bayramı 16 Mayıs Pazar günü başlıyor.</p>
<table class="tbl"><thead><tr><th>Tatil</th><th>Tarih</th><th>Gün</th></tr></thead><tbody>${TK.resmi.map(([b, s, a]) => `<tr><td>${esc(a)}</td><td>${b === s ? uzun(b) : b.slice(0, 7) === s.slice(0, 7) ? `${+b.slice(8)}–${uzun(s)}` : `${uzun(b)} – ${uzun(s)}`}</td><td>${b === s ? gunAd(b) : `${gunKisa(b)} – ${gunKisa(s)}`}</td></tr>`).join('')}</tbody></table>
<div class="src">Kaynak: 2429 sayılı Kanun · Bayram tarihleri: ${diyanet}</div></section>
${varJ ? `<section class="card"><h2 class="lbl" style="margin:0">Resim olarak ${yil} takvimi</h2><a href="${dosya}.jpg"><img src="${dosya}.jpg" alt="${yil} takvimi: resmî tatiller işaretli 12 aylık takvim" width="1588" height="2244" loading="lazy" style="width:100%;height:auto;border-radius:12px"></a></section>` : ''}
${paylas(`${yil} takvimi ve resmî tatiller:`, `${SITE_URL}/${yol}/`)}
${takvimLinkleri(yol)}`,
    });
  }

  if (IM && IM.gunler.length) {
    const G = IM.gunler, bas = 'ramazan-imsakiyesi', imIller = iller.filter(il => IM.iller[il.slug]?.length === G.length && IM.iller[il.slug].every(vakitOk));
    const baslar = `${uzun(G[0])} ${gunAd(G[0])}`;
    const not = `<section class="card"><h2 class="lbl" style="margin:0">Vakitler nasıl hesaplanıyor?</h2><p class="info">Vakitler, Aladhan servisinde Diyanet İşleri Başkanlığı'nın hesaplama yöntemiyle il merkezi için hesaplanır; Ramazan ve bayram tarihleri ${diyanet} takvimindendir. Resmî imsakiyeyle bir iki dakikalık fark olabilir, ilçelerde fark birkaç dakikayı bulabilir. Oruca başlarken ve iftarda yerel ezanı esas alın.</p></section>`;
    for (const il of imIller) {
      const v = IM.iller[il.slug], yol = `${bas}/${il.slug}/`;
      const sure = t => { const d = x => +x.slice(0, 2) * 60 + +x.slice(3), f = d(t[4]) - d(t[0]); return `${Math.floor(f / 60)} saat ${f % 60} dakika`; };
      const resim = `gorsel/imsakiye/${il.slug}.jpg`, resimVar = fs.existsSync(P(resim));
      sayfaYaz(yol + 'index.html', {
        gorsel: { dosya: `gorsel/og/imsakiye-${il.slug}.jpg`, w: 1200, h: 630 },
        baslik: `${il.ad} İmsakiye ${yil}: Sahur ve İftar Vakitleri`,
        aciklama: `${il.ad} Ramazan imsakiyesi ${yil}: ilk gün ${uzun(G[0])}, imsak ${v[0][0]}, iftar ${v[0][4]}. ${G.length} günün sahur ve iftar saatleri; resim olarak indir, WhatsApp'ta paylaş veya yazdır.`,
        crumb: `<a href="/">Ana sayfa</a> › <a href="/${bas}/">Ramazan imsakiyesi</a> › ${esc(il.ad)}`,
        ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Ramazan imsakiyesi', `${SITE_URL}/${bas}/`], [il.ad, `${SITE_URL}/${yol}`]])),
        script: PAYLAS_BETIK + RESIM_BETIK + `<script>
(function () {
  const V = ${JSON.stringify(Object.fromEntries(G.map((g, i) => [g, [v[i][0], v[i][4]]])))}, BAS = '${G[0]}', SON = '${G.at(-1)}';
  const dk = s => +s.slice(0, 2) * 60 + +s.slice(3), yaz = f => (f >= 60 ? Math.floor(f / 60) + ' sa ' : '') + f % 60 + ' dk';
  const ciz = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date()).map(x => [x.type, x.value]));
    const b = p.year + '-' + p.month + '-' + p.day, n = +p.hour * 60 + +p.minute, el = document.getElementById('sayac');
    document.querySelectorAll('[data-g]').forEach(r => r.classList.toggle('bugun', r.dataset.g === b));
    const y = new Date(b + 'T12:00:00Z'); y.setUTCDate(y.getUTCDate() + 1); const yarin = V[y.toISOString().slice(0, 10)], t = V[b];
    if (t && n < dk(t[0])) el.textContent = 'Sahurun bitmesine ' + yaz(dk(t[0]) - n);
    else if (t && n < dk(t[1])) el.textContent = 'İftara ' + yaz(dk(t[1]) - n) + ' kaldı';
    else if (yarin) el.textContent = b < BAS ? 'Ramazan yarın başlıyor · imsak ' + yarin[0] : 'Yarın imsak ' + yarin[0];
    else if (b < BAS) el.textContent = 'Ramazana ' + Math.round((new Date(BAS) - new Date(b)) / 864e5) + ' gün kaldı';
    else el.textContent = '${yil} Ramazanı tamamlandı';
  };
  ciz(); setInterval(ciz, 30000);
  document.getElementById('yazdir').onclick = () => window.print();
})();
</script>`,
        govde: `<style>@media (max-width:420px){.tbl th,.tbl td{padding:8px 2px;font-size:13px}.tbl th{font-size:10px;letter-spacing:0}}.bugun td{background:var(--okBg);font-weight:700}@media print{body{background:#fff;color:#000}.crumb,.share,.ekran,footer,.badge{display:none!important}.wrap{padding:0;gap:6px}.card{border:0;padding:0}.tbl th,.tbl td{padding:3px 4px;font-size:12px;color:#000}}</style>
<header><h1 class="disp">${esc(il.ad)} imsakiye ${yil}</h1><div class="sub"><span>${uzun(G[0])} – ${uzun(G.at(-1))}</span><span class="badge" id="sayac"></span></div></header>
<section class="card ekran"><div class="tiles"><div class="tile"><span>İlk imsak</span><b>${v[0][0]}</b><small>${uzun(G[0])}</small></div><div class="tile"><span>İlk iftar</span><b>${v[0][4]}</b><small>${uzun(G[0])}</small></div><div class="tile"><span>Son iftar</span><b>${v.at(-1)[4]}</b><small>${uzun(G.at(-1))}</small></div></div></section>
<div class="share">${resimVar ? `<button type="button" class="wa" data-resim="/${resim}" data-metin="${esc(il.ad)} imsakiye ${yil}: ${SITE_URL}/${yol}" hidden>Resim olarak paylaş</button><a href="/${resim}" download>Resmi indir</a>` : ''}<button type="button" id="yazdir">Yazdır</button></div>
<section class="card"><h2 class="lbl" style="margin:0">${esc(il.ad)} sahur ve iftar vakitleri</h2><table class="tbl"><thead><tr><th>Gün</th><th>İmsak</th><th>Güneş</th><th>Öğle</th><th>İkindi</th><th>İftar</th><th>Yatsı</th></tr></thead><tbody>
${G.map((g, i) => `<tr data-g="${g}"><td style="white-space:nowrap">${esc(kisa(g)[0])}<br><small>${esc(kisa(g)[1])}${g === R.kadir ? '<br>Kadir' : ''}</small></td>${v[i].map(x => `<td>${x}</td>`).join('')}</tr>`).join('\n')}
</tbody></table><div class="src">Kaynak: <a href="https://aladhan.com/" rel="noopener">Aladhan (Diyanet yöntemi)</a> · buguneoldu.com</div></section>
${paylas(`${il.ad} imsakiye ${yil}:`, `${SITE_URL}/${yol}`)}
<section class="card ekran"><h2 class="lbl" style="margin:0">${esc(il.ad)} için Ramazan bilgileri</h2><p class="info">${esc(bulunma(il.ad))} Ramazan'ın ilk günü imsak ${v[0][0]}, iftar ${v[0][4]}; oruç ${sure(v[0])} sürer. Son gün imsak ${v.at(-1)[0]}, iftar ${v.at(-1)[4]}; süre ${sure(v.at(-1))} olur. Kadir Gecesi ${uzun(R.kadir)} ${gunAd(R.kadir)} akşamı, Ramazan Bayramı'nın ilk günü ${uzun(R.bayram)} ${gunAd(R.bayram)}.</p></section>
${resimVar ? `<section class="card ekran"><h2 class="lbl" style="margin:0">Resim olarak ${esc(il.ad)} imsakiyesi</h2><a href="/${resim}"><img src="/${resim}" alt="${esc(il.ad)} ${yil} Ramazan imsakiyesi: sahur ve iftar vakitleri tablosu" width="1080" height="1620" loading="lazy" style="width:100%;max-width:520px;height:auto;border-radius:12px;display:block;margin:0 auto"></a></section>` : ''}
<div class="ekran">${ilBaglantiKarti(il, '')}</div>
<div class="ekran">${takvimLinkleri('')}</div>
<div class="ekran">${not}</div>`,
      });
      takvimSayfalari.push({ yol, pr: '0.7', resim: resimVar ? resim : null });
    }
    const buyuk = ['istanbul', 'ankara', 'izmir', 'bursa', 'antalya', 'konya', 'adana', 'sanliurfa', 'gaziantep', 'kocaeli'].map(s => imIller.find(x => x.slug === s)).filter(Boolean);
    basit(bas, 'Ramazan imsakiyesi', {
      baslik: `Ramazan İmsakiyesi ${yil}: 81 İl Sahur ve İftar Saatleri`,
      aciklama: `${yil} Ramazan ne zaman? ${baslar} günü başlıyor, bayram ${uzun(R.bayram)} ${gunAd(R.bayram)}. 81 ilin imsakiyesi: sahur ve iftar saatleri, yazdırılabilir tablo.`,
      script: siradakiBetik,
      govde: `<header><h1 class="disp">Ramazan imsakiyesi ${yil}</h1><div class="sub"><span>${baslar} başlıyor</span><span class="badge" id="sayac"></span></div></header>
<section class="card"><table class="tbl"><tbody>${[[R.bas, 'Ramazan başlangıcı'], [R.kadir, 'Kadir Gecesi'], [R.son, 'Arefe, son oruç'], [R.bayram, 'Ramazan Bayramı']].map(([t, a]) => `<tr data-t="${t}" data-s="${t}" data-ad="${a}"><td>${a}</td><td>${uzun(t)}</td><td>${gunAd(t)}</td></tr>`).join('')}</tbody></table><div class="src">Kaynak: ${diyanet}</div></section>
<section class="card"><h2 class="lbl" style="margin:0">Büyük şehirlerde ilk gün</h2><table class="tbl"><thead><tr><th>İl</th><th>İmsak</th><th>İftar</th></tr></thead><tbody>${buyuk.map(il => `<tr><td><a href="${il.slug}/">${esc(il.ad)}</a></td><td>${IM.iller[il.slug][0][0]}</td><td>${IM.iller[il.slug][0][4]}</td></tr>`).join('')}</tbody></table></section>
<section class="card"><h2 class="lbl" style="margin:0">İl il imsakiye</h2><div class="ilce">${imIller.map(il => `<a href="${il.slug}/">${esc(il.ad)} imsakiye</a>`).join('')}</div></section>
${paylas(`${yil} Ramazan imsakiyesi:`, `${SITE_URL}/${bas}/`)}
${takvimLinkleri(bas)}
${not}`,
    });
  }
}

// ---- /bugun-ne-gunu/: "bugün günlerden ne, bugün ayın kaçı" ----
let bugunSayfasi = false;
if (TK) {
  const D = t => new Date(t + 'T12:00:00Z'), bicim = (t, o) => D(t).toLocaleDateString('tr-TR', { ...o, timeZone: 'UTC' });
  const tam = t => bicim(t, { day: 'numeric', month: 'long', year: 'numeric' }), gunAd = t => bicim(t, { weekday: 'long' });
  const ekle = (t, n) => { const d = D(t); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const hicri = t => new Intl.DateTimeFormat('tr-TR-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(D(t)).replace(/ ?\b(Hicri|AH)\b ?/i, '').trim().replace(/^0/, '');
  const yil = +today.slice(0, 4), gunNo = Math.round((D(today) - D(`${yil}-01-01`)) / 864e5) + 1, toplam = Math.round((D(`${yil + 1}-01-01`) - D(`${yil}-01-01`)) / 864e5);
  // ISO hafta numarası
  const per = D(today); per.setUTCDate(per.getUTCDate() + 4 - (per.getUTCDay() || 7)); const hafta = Math.ceil(((per - Date.UTC(per.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
  const gelen = [...TK.dini, ...TK.resmi.filter(x => !/Ramazan|Kurban/.test(x[2])).map(x => [x[0], x[2]])].filter(x => x[0] >= today && !/[234]\. gün/.test(x[1])).sort((a, b) => a[0].localeCompare(b[0])).slice(0, 8);
  const kalan = t => { const n = Math.round((D(t) - D(today)) / 864e5); return n ? `${n} gün` : 'bugün'; };
  const th = T.tarihte?.tarih === today ? T.tarihte : null;
  sayfaYaz('bugun-ne-gunu/index.html', {
    baslik: `Bugün Günlerden Ne? ${tam(today)} ${gunAd(today)}`,
    aciklama: `Bugün günlerden ${gunAd(today)}, ayın ${+today.slice(8)}'${{ 1: 'i', 2: 'si', 3: 'ü', 4: 'ü', 5: 'i', 6: 'sı', 7: 'si', 8: 'i', 9: 'u' }[+today.slice(8) % 10] || { 10: 'u', 20: 'si', 30: 'u' }[+today.slice(8)]}. Hicri ${hicri(today)}. Yılın ${gunNo}. günü, ${hafta}. hafta. Sıradaki özel gün: ${gelen[0] ? `${gelen[0][1]}, ${kalan(gelen[0][0])}` : ''}.`,
    crumb: '<a href="/">Ana sayfa</a> › Bugün günlerden ne?',
    ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Bugün günlerden ne?', `${SITE_URL}/bugun-ne-gunu/`]])),
    script: PAYLAS_BETIK + `<script>
// Gece yarısından sonra yeni sayfa gelene kadar tarih tarayıcıda düzeltilir
(function () { const o = {timeZone: 'Europe/Istanbul'}, n = new Date(); if (new Intl.DateTimeFormat('en-CA', o).format(n) === '${today}') return;
  document.getElementById('bg').textContent = 'Bugün ' + n.toLocaleDateString('tr-TR', {...o, weekday: 'long'}); document.getElementById('bt').textContent = n.toLocaleDateString('tr-TR', {...o, day: 'numeric', month: 'long', year: 'numeric'});
  document.querySelectorAll('.gunluk').forEach(x => x.hidden = true); })();
</script>`,
    govde: `<header><h1 class="disp" id="bg">Bugün ${gunAd(today)}</h1><div class="sub"><span id="bt">${tam(today)}</span></div></header>
<section class="card gunluk"><div class="tiles"><div class="tile"><span>Yılın günü</span><b>${gunNo}</b><small>yıl sonuna ${toplam - gunNo} gün</small></div><div class="tile"><span>Hafta</span><b>${hafta}</b><small>yılın haftası</small></div><div class="tile"><span>Ay</span><b>${+today.slice(5, 7)}</b><small>${bicim(today, { month: 'long' })}</small></div></div><p class="info">Hicri takvime göre bugün <b>${hicri(today)}</b>. Dün ${tam(ekle(today, -1))} ${gunAd(ekle(today, -1))}, yarın ${tam(ekle(today, 1))} ${gunAd(ekle(today, 1))}.</p></section>
${gelen.length ? `<section class="card gunluk"><h2 class="lbl" style="margin:0">Hangi özel güne kaç gün var?</h2><table class="tbl"><thead><tr><th>Özel gün</th><th>Tarih</th><th>Kalan</th></tr></thead><tbody>${gelen.map(([t, a]) => `<tr><td>${esc(a)}</td><td>${bicim(t, { day: 'numeric', month: 'short', weekday: 'short' })}</td><td>${kalan(t)}</td></tr>`).join('')}</tbody></table><div class="src">Dini günler: <a href="${esc(TK.kaynakDini.url)}" rel="noopener">${esc(TK.kaynakDini.ad)}</a></div></section>` : ''}
${th ? `<section class="card gunluk"><h2 class="lbl" style="margin:0">Tarihte bugün: ${esc(str(th.yil))}</h2><p class="info">${esc(th.metin)}</p><div class="src">Kaynak: <a href="${esc(th.kaynak.url)}" rel="noopener">${esc(th.kaynak.ad)}</a> (${esc(th.kaynak.not)})</div></section>` : ''}
${paylas('Bugün günlerden ne?', `${SITE_URL}/bugun-ne-gunu/`)}
<section class="card"><h2 class="lbl" style="margin:0">Bugün başka ne var?</h2><div class="ilce"><a href="/">Bugün ne oldu?</a><a href="/nobetci-eczane/">Nöbetçi eczaneler</a><a href="/namaz-vakitleri/">Namaz vakitleri</a><a href="/doviz-altin/">Döviz ve altın</a><a href="/dini-gunler/">2027 dini günler</a><a href="/resmi-tatiller/">2027 resmî tatiller</a><a href="/ramazana-kac-gun-kaldi/">Ramazana kaç gün kaldı?</a><a href="/${TK.yil}-takvimi/">${TK.yil} takvimi</a></div></section>`,
  });
  bugunSayfasi = true;
}

// ---- /kac-gun-kaldi/: Ramazan, bayram, yılbaşı ve tatillere geri sayım (tek sayfa) ----
let sayacSayfasi = false;
const sayacSayfalari = []; // tek güne ait sayfalar: /ramazana-kac-gun-kaldi/ …
if (TK) {
  const D = t => new Date(t + 'T12:00:00Z'), fark = t => Math.round((D(t) - D(today)) / 864e5);
  const uzun = t => D(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), gunAd = t => D(t).toLocaleDateString('tr-TR', { weekday: 'long', timeZone: 'UTC' });
  const yb = `${+today.slice(0, 4) + 1}-01-01`;
  const bul = re => TK.dini.find(x => re.test(x[1]) && x[0] >= today)?.[0];
  const buyuk = [['Ramazana', 'Ramazan başlangıcı', bul(/^Ramazan başlangıcı/)], ['Ramazan Bayramına', 'Ramazan Bayramı', bul(/^Ramazan Bayramı 1/)], ['Kurban Bayramına', 'Kurban Bayramı', bul(/^Kurban Bayramı 1/)], ['Yılbaşına', 'Yılbaşı', yb]].filter(x => x[2]);
  const yazi = n => n ? `${n} gün` : 'bugün';
  const hepsi = [...TK.dini.filter(x => !/arefesi|[234]\. gün/.test(x[1])), ...TK.resmi.filter(x => !/Ramazan|Kurban/.test(x[2])).map(x => [/Cumhuriyet/.test(x[2]) ? x[1] : x[0], x[2]]), [yb, 'Yılbaşı']]
    .filter((x, i, l) => x[0] >= today && l.findIndex(y => y[0] === x[0] && y[1] === x[1]) === i).sort((a, b) => a[0].localeCompare(b[0]));
  const SAYAC = { 'ramazana-kac-gun-kaldi': 'Ramazana kaç gün kaldı?', 'ramazan-bayramina-kac-gun-kaldi': 'Ramazan Bayramına kaç gün kaldı?', 'kurban-bayramina-kac-gun-kaldi': 'Kurban Bayramına kaç gün kaldı?', 'yilbasina-kac-gun-kaldi': 'Yılbaşına kaç gün kaldı?' };
  const SAYAC_BAGLANTI = haric => Object.entries(SAYAC).filter(([s]) => s !== haric).map(([s, a]) => `<a href="/${s}/">${a}</a>`).join('');
  // Sıradaki tarih takvimde yoksa (o yılki geçtiyse) son tarih gösterilir; gelecek yılın günü tahmin edilmez.
  const son = re => TK.dini.filter(x => re.test(x[1])).at(-1)?.[0];
  const gunluk = t => `${uzun(t)} ${gunAd(t)}`, ekleGun = (t, n) => { const d = D(t); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const R = TK.ramazan, resmiSure = re => TK.resmi.find(x => re.test(x[2]))?.[3];
  const kurban = son(/^Kurban Bayramı 1/), kArife = son(/^Kurban Bayramı arefesi/), bArife = son(/^Ramazan Bayramı arefesi/);
  const orucGun = fark(R.son) - fark(R.bas) + 1;
  const ybGun = gunAd(yb), ybEk = /Cuma$|Pazartesi/.test(ybGun) ? ` ${ybGun} gününe denk geldiği için hafta sonuyla birleşip 3 gün olur.` : ` ${ybGun} gününe denk gelir.`;
  const tekler = [
    { slug: 'ramazana-kac-gun-kaldi', kime: 'Ramazana', ad: 'Ramazan', t: R.bas,
      satir: [['İlk teravih', ekleGun(R.bas, -1)], ['Ramazanın ilk günü', R.bas], ['Kadir Gecesi', R.kadir], ['Ramazanın son günü (arife)', R.son], ['Ramazan Bayramı 1. gün', R.bayram]],
      sss: [[`${TK.yil} Ramazan ne zaman başlıyor?`, `${gunluk(R.bas)} günü başlıyor. İlk sahura ${uzun(ekleGun(R.bas, -1)).replace(/ \d{4}$/, '')} gününü ${uzun(R.bas).replace(/ \d{4}$/, '')} gününe bağlayan gece kalkılır.`],
        [`${TK.yil} Ramazan ne zaman bitiyor?`, `Son oruç ${gunluk(R.son)} günü tutulur. ${gunluk(R.bayram)} günü bayramın birinci günüdür.`],
        [`${TK.yil}'de Ramazan kaç gün sürüyor?`, `${orucGun} gün oruç tutulacak.`],
        ['Ramazan neden her yıl farklı tarihte?', 'Hicri takvim ayın hareketine göre işler ve miladi yıldan yaklaşık 11 gün kısadır. Bu yüzden Ramazan her yıl yaklaşık 11 gün erken başlar.']],
      ek: '<a href="/ramazan-imsakiyesi/">İl il Ramazan imsakiyesi</a>' },
    { slug: 'ramazan-bayramina-kac-gun-kaldi', kime: 'Ramazan Bayramına', ad: 'Ramazan Bayramı', t: R.bayram,
      satir: [['Arife', bArife], ...[1, 2, 3].map(n => [`Bayramın ${n}. günü`, ekleGun(R.bayram, n - 1)])],
      sss: [[`${TK.yil} Ramazan Bayramı ne zaman?`, `${gunluk(R.bayram)} günü başlıyor, ${gunluk(ekleGun(R.bayram, 2))} günü bitiyor. Arife ${gunluk(bArife)}.`],
        [`Ramazan Bayramı tatili kaç gün?`, `Resmî tatil ${resmiSure(/^Ramazan/)}. Kamu çalışanları için ek idari izin verilirse bu ayrıca duyurulur.`],
        ['Ramazan Bayramı ile Şeker Bayramı aynı mı?', 'Evet, ikisi de Ramazan ayının bitişinde kutlanan 3 günlük bayramın adıdır.']],
      ek: '<a href="/resmi-tatiller/">Resmî tatiller</a>' },
    { slug: 'kurban-bayramina-kac-gun-kaldi', kime: 'Kurban Bayramına', ad: 'Kurban Bayramı', t: kurban,
      satir: [['Arife', kArife], ...[1, 2, 3, 4].map(n => [`Bayramın ${n}. günü`, ekleGun(kurban, n - 1)])],
      sss: [[`${TK.yil} Kurban Bayramı ne zaman?`, `${gunluk(kurban)} günü başlıyor, ${gunluk(ekleGun(kurban, 3))} günü bitiyor. Arife ${gunluk(kArife)}.`],
        ['Kurban Bayramı tatili kaç gün?', `Resmî tatil ${resmiSure(/^Kurban/)}. Kamu çalışanları için ek idari izin verilirse bu ayrıca duyurulur.`],
        ['Ramazan Bayramı ile Kurban Bayramı arasında kaç gün var?', `${TK.yil} yılında iki bayramın birinci günleri arasında ${fark(kurban) - fark(R.bayram)} gün var.`]],
      ek: '<a href="/resmi-tatiller/">Resmî tatiller</a>' },
    { slug: 'yilbasina-kac-gun-kaldi', kime: 'Yılbaşına', ad: 'Yılbaşı', t: yb,
      satir: [['Yılbaşı gecesi', ekleGun(yb, -1)], ['Yeni yılın ilk günü', yb]],
      sss: [[`${yb.slice(0, 4)} yılbaşı hangi güne denk geliyor?`, `1 Ocak ${yb.slice(0, 4)}, ${ybGun} günü. Yılbaşı gecesi ${gunluk(ekleGun(yb, -1))}.`],
        ['Yılbaşı resmî tatil mi?', `Evet, 1 Ocak resmî tatildir.${ybEk}`],
        ['31 Aralık tatil mi?', 'Hayır. 31 Aralık resmî tatil değildir; yalnızca 1 Ocak tatildir.']],
      ek: '<a href="/yilbasi-mesajlari/">Yılbaşı mesajları</a>',
      bugun: today.endsWith('-01-01') ? `Bugün yılbaşı, ${gunluk(today)}. Mutlu yıllar! Bir sonraki ` : '' },
  ];
  for (const x of tekler) {
    if (!x.t) continue;
    const n = fark(x.t), gecti = n < 0, url = `${SITE_URL}/${x.slug}/`, yilX = x.t.slice(0, 4);
    const hafta = n >= 14 ? ` Yani ${Math.floor(n / 7)} hafta${n % 7 ? ` ${n % 7} gün` : ''}.` : '';
    sayfaYaz(`${x.slug}/index.html`, {
      baslik: gecti ? `${x.kime} Kaç Gün Kaldı? ${yilX} Tarihleri` : `${x.kime} Kaç Gün Kaldı? ${n ? `${n} Gün` : 'Bugün'} (${uzun(x.t)})`,
      aciklama: gecti ? `${yilX} ${x.ad} ${gunluk(x.t)} günü başladı.` : `${x.kime} ${n ? `${n} gün kaldı` : 'bugün kavuştuk'}: ${gunluk(x.t)}. ${x.sss[0][1]}`,
      crumb: `<a href="/">Ana sayfa</a> › <a href="/kac-gun-kaldi/">Kaç gün kaldı?</a> › ${esc(x.ad)}`,
      ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Kaç gün kaldı?', `${SITE_URL}/kac-gun-kaldi/`], [x.ad, url]])),
      script: PAYLAS_BETIK + `<script>
// Gece yarısından sonra yeni sayfa gelene kadar sayılar tarayıcıda düzeltilir
(function () { const b = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Istanbul'}).format(new Date());
  document.querySelectorAll('[data-kalan]').forEach(e => { const n = Math.round((new Date(e.dataset.kalan) - new Date(b)) / 864e5); e.textContent = n > 0 ? n + ' gün' : n === 0 ? 'bugün' : 'geçti'; });
  if (b !== '${today}') document.querySelectorAll('.gunluk').forEach(e => e.hidden = true); })();
</script>`,
      govde: `<header><h1 class="disp">${x.kime} kaç gün kaldı?</h1></header>
<section class="card"><div class="tiles"><div class="tile"><span>${esc(x.ad)}</span><b data-kalan="${x.t}">${gecti ? 'geçti' : yazi(n)}</b><small>${gunluk(x.t)}</small></div></div>
<p class="info">${gecti ? `${yilX} ${esc(x.ad)} ${gunluk(x.t)} günü başladı. Gelecek yılın tarihi resmî takvimden eklenecek.` : n ? `<span class="gunluk">${x.bugun ? x.bugun + 'yılbaşına' : x.kime} <b>${n} gün</b> kaldı.${hafta}</span> ${esc(x.ad)} ${gunluk(x.t)} günü.` : `${esc(x.ad)} bugün başlıyor.`}</p></section>
<section class="card"><h2 class="lbl" style="margin:0">${yilX} ${esc(x.ad)} tarihleri</h2><table class="tbl"><thead><tr><th>Gün</th><th>Tarih</th><th>Kalan</th></tr></thead><tbody>${x.satir.map(([a, t]) => `<tr><td>${esc(a)}</td><td>${D(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'short', timeZone: 'UTC' })}</td><td data-kalan="${t}">${fark(t) < 0 ? 'geçti' : yazi(fark(t))}</td></tr>`).join('')}</tbody></table>
<div class="src">Kaynak: ${x.ad === 'Yılbaşı' ? '2429 sayılı Kanun (resmî tatiller)' : `<a href="${esc(TK.kaynakDini.url)}" rel="noopener">${esc(TK.kaynakDini.ad)}</a>, resmî tatiller 2429 sayılı Kanun`}</div></section>
<section class="card"><h2 class="lbl" style="margin:0">Sık sorulanlar</h2>${x.sss.map(([s, c]) => `<div><h3 style="margin:0 0 4px;font-size:17px">${esc(s)}</h3><p class="info">${esc(c)}</p></div>`).join('')}</section>
${paylas(`${x.kime} kaç gün kaldı?`, url)}
<section class="card"><h2 class="lbl" style="margin:0">Diğer geri sayımlar</h2><div class="ilce">${x.ek}${SAYAC_BAGLANTI(x.slug)}<a href="/kac-gun-kaldi/">Bütün özel günler</a></div></section>`,
    });
    sayacSayfalari.push(`${x.slug}/`);
  }
  sayfaYaz('kac-gun-kaldi/index.html', {
    baslik: 'Kaç Gün Kaldı? Bayramlar, Kandiller ve Tatillere Geri Sayım',
    aciklama: `${buyuk.map(([k, , t]) => `${k} ${yazi(fark(t))}`).join(', ')}. Kandiller, bayramlar ve resmî tatiller için her gün yenilenen geri sayım.`,
    crumb: '<a href="/">Ana sayfa</a> › Kaç gün kaldı?',
    ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], ['Kaç gün kaldı?', `${SITE_URL}/kac-gun-kaldi/`]])),
    script: PAYLAS_BETIK + `<script>
// Gece yarısından sonra yeni sayfa gelene kadar sayılar tarayıcıda düzeltilir
(function () { const b = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Istanbul'}).format(new Date());
  document.querySelectorAll('[data-kalan]').forEach(e => { const n = Math.round((new Date(e.dataset.kalan) - new Date(b)) / 864e5); e.textContent = n > 0 ? n + ' gün' : n === 0 ? 'bugün' : 'geçti'; }); })();
</script>`,
    govde: `<header><h1 class="disp">Kaç gün kaldı?</h1><div class="sub"><span>Sıradaki: ${esc(hepsi[0][1])}, ${uzun(hepsi[0][0])} ${gunAd(hepsi[0][0])}</span><span class="badge" data-kalan="${hepsi[0][0]}">${yazi(fark(hepsi[0][0]))}</span></div></header>
<section class="card"><div class="tiles">${buyuk.map(([, a, t]) => `<div class="tile"><span>${esc(a)}</span><b data-kalan="${t}">${yazi(fark(t))}</b><small>${uzun(t)}</small></div>`).join('')}</div></section>
<section class="card"><h2 class="lbl" style="margin:0">Bütün özel günlere geri sayım</h2><table class="tbl"><thead><tr><th>Özel gün</th><th>Tarih</th><th>Kalan</th></tr></thead><tbody>${hepsi.map(([t, a]) => `<tr><td>${esc(a)}</td><td>${D(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'UTC' })}</td><td data-kalan="${t}">${yazi(fark(t))}</td></tr>`).join('')}</tbody></table>
<div class="src">Kaynak: dini günler <a href="${esc(TK.kaynakDini.url)}" rel="noopener">${esc(TK.kaynakDini.ad)}</a>, resmî tatiller 2429 sayılı Kanun</div></section>
${paylas('Bayrama, Ramazana, yılbaşına kaç gün kaldı?', `${SITE_URL}/kac-gun-kaldi/`)}
<section class="card"><h2 class="lbl" style="margin:0">İlgili sayfalar</h2><div class="ilce">${SAYAC_BAGLANTI()}<a href="/ramazan-imsakiyesi/">Ramazan imsakiyesi</a><a href="/dini-gunler/">Dini günler</a><a href="/resmi-tatiller/">Resmî tatiller</a><a href="/bugun-ne-gunu/">Bugün günlerden ne?</a></div></section>`,
  });
  sayacSayfasi = true;
}

// ---- kutlama mesajları: /yilbasi-mesajlari/, /kandil-mesajlari/, /cuma-mesajlari/ ----
// Metinler data/mesajlar.json, resimli kartlar scripts/make-mesaj.py. Yıl ve sıradaki kandil tarihten hesaplanır.
const mesajSayfalari = [];
{
  const MS = readJSON('data/mesajlar.json', {}), D = t => new Date(t + 'T12:00:00Z');
  const uzun = t => D(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long', timeZone: 'UTC' });
  // Ocak'ın ilk haftası hâlâ kutlanan yıl, sonrasında gelecek yıl
  const yil = +today.slice(0, 4) + (today.slice(5) <= '01-07' ? 0 : 1);
  const kn = TK?.dini.find(x => /Kandili|Kadir Gecesi/.test(x[1]) && x[0] >= today), kandil = kn ? (/Kadir/.test(kn[1]) ? 'Kadir Geceniz' : `${kn[1]}niz`) : 'Kandiliniz';
  const bilgi = {
    'yilbasi-mesajlari': { baslik: `${yil} Yılbaşı Mesajları: Kısa, Resimli, Sevgiliye ve Aileye`, h1: `${yil} yılbaşı mesajları`, alt: 'Beğendiğini seç, tek dokunuşla WhatsApp\'tan gönder.', aciklama: `${yil} yeni yıl mesajları: kısa, resimli, komik ve kurumsal kutlamalar. Aileye, sevgiliye, arkadaşa ve iş arkadaşlarına; tek dokunuşla WhatsApp'tan gönder.` },
    'kandil-mesajlari': { baslik: kn ? `${kn[1]} Mesajları ${kn[0].slice(0, 4)}: Kısa ve Resimli (${uzun(kn[0]).replace(/ \d{4}/, '')})` : 'Kandil Mesajları: Kısa ve Resimli', h1: kn ? `${kn[1]} mesajları` : 'Kandil mesajları', alt: kn ? `${kn[1]}: ${uzun(kn[0])} akşamı` : 'Kısa ve resimli kandil kutlamaları', aciklama: `${kn ? `${kn[1]} ${uzun(kn[0])} akşamı. ` : ''}Kısa, resimli ve anlamlı kandil mesajları: aileye, dostlara ve kurumlar için. Tek dokunuşla WhatsApp'tan gönder.` },
    'cuma-mesajlari': { baslik: 'Cuma Mesajları: Kısa, Resimli ve Anlamlı Hayırlı Cumalar Sözleri', h1: 'Cuma mesajları', alt: 'Kısa ve resimli "hayırlı cumalar" mesajları', aciklama: 'Kısa, resimli ve anlamlı cuma mesajları: aileye, dostlara ve iş arkadaşlarına. Beğendiğini kopyala ya da tek dokunuşla WhatsApp\'tan gönder.' },
  };
  for (const [slug, m] of Object.entries(MS)) {
    const b = bilgi[slug]; if (!b) continue;
    const url = `${SITE_URL}/${slug}/`, doldur = s => s.replaceAll('{yil}', yil).replaceAll('{kandil}', kandil);
    const kartlar = m.kartlar.map((t, i) => ({ f: `gorsel/mesaj/${slug}-${i + 1}.jpg`, t: t.replaceAll('\n', ' ') })).filter(k => fs.existsSync(P(k.f)));
    sayfaYaz(`${slug}/index.html`, {
      baslik: b.baslik, aciklama: b.aciklama, crumb: `<a href="/">Ana sayfa</a> › ${esc(m.ad)}`,
      gorsel: { dosya: `gorsel/og/${slug}.jpg`, w: 1200, h: 630 },
      ld: jsonld(kirinti([['Ana sayfa', `${SITE_URL}/`], [m.ad, url]])),
      script: PAYLAS_BETIK + RESIM_BETIK + `<script>
document.querySelectorAll('[data-kop]').forEach(b => b.onclick = () => navigator.clipboard?.writeText(b.closest('.msj').querySelector('p').textContent).then(() => { b.textContent = 'Kopyalandı'; setTimeout(() => b.textContent = 'Kopyala', 1500); }));
</script>`,
      govde: `<style>.krt{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(230px,calc(50% - 6px)),1fr));gap:12px;margin-top:12px}.krt div{display:flex;flex-direction:column;gap:8px}.krt img{width:100%;height:auto;border-radius:14px;display:block}
.krt button,.krt .in,.msj a,.msj button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:600 14px 'Hanken Grotesk',sans-serif;text-decoration:none;cursor:pointer}.krt [hidden]{display:none}.krt button,.msj .wa{background:#1F8F4E;border-color:#1F8F4E;color:#fff}
.msj{padding:14px 0;border-top:1px solid var(--line)}.msj:first-of-type{border-top:0}.msj p{margin:0 0 10px;font-size:17px;line-height:1.5}.msj span{display:flex;gap:8px}</style>
<header><h1 class="disp">${esc(b.h1)}</h1><div class="sub"><span>${esc(b.alt)}</span></div></header>
${kartlar.length ? `<section class="card"><h2 class="lbl" style="margin:0">Resimli mesajlar</h2><div class="krt">${kartlar.map((k, i) => `<div><a href="/${k.f}"><img src="/${k.f}" alt="${esc(k.t)}" width="1080" height="1080"${i > 1 ? ' loading="lazy"' : ''}></a><button type="button" data-resim="/${k.f}" data-metin="" hidden>Resmi gönder</button><a class="in" href="/${k.f}" download>İndir</a></div>`).join('')}</div></section>` : ''}
${m.gruplar.map(([ad, l]) => `<section class="card"><h2 class="lbl" style="margin:0">${esc(ad)}</h2>${l.map(doldur).map(t => `<div class="msj"><p>${esc(t)}</p><span><a class="wa" href="https://wa.me/?text=${encodeURIComponent(t)}" target="_blank" rel="noopener">WhatsApp</a><button type="button" data-kop>Kopyala</button></span></div>`).join('')}</section>`).join('\n')}
${paylas(`${b.h1}:`, url)}
<section class="card"><h2 class="lbl" style="margin:0">İlgili sayfalar</h2><div class="ilce">${Object.entries(MS).filter(([s]) => s !== slug && bilgi[s]).map(([s, x]) => `<a href="/${s}/">${esc(x.ad)}</a>`).join('')}<a href="/kac-gun-kaldi/">Kaç gün kaldı?</a>${TK ? `<a href="/${TK.yil}-takvimi/">${TK.yil} takvimi</a>` : ''}<a href="/dini-gunler/">Dini günler</a></div></section>`,
    });
    mesajSayfalari.push({ yol: `${slug}/`, resim: kartlar.map(k => k.f) });
  }
}

// ---- sitemap.xml (dizin) ve sitemap-{bölüm}.xml ----
// Bölümlere ayrılır: Search Console hangi bölümün dizine alındığını ayrı ayrı gösterir.
// Site içi arama dizini (gorsel/site.js okur): sayfalar, iller ve eczane sayfası olan ilçeler
{
  const tr = readJSON('data/tarifler.json', { tarifler: [] }).tarifler || [];
  const sayfa = [...MENU.filter(x => x[0] !== 'cuma-mesajlari').map(([s, a]) => [a, `/${s}/`, 'Bölüm', { 'doviz-altin': 'dolar euro sterlin gram çeyrek altın bitcoin kur' }[s] || '']),
    ['Cuma mesajları', '/cuma-mesajlari/', 'Mesaj', 'hayırlı cumalar resimli'], ['Kandil mesajları', '/kandil-mesajlari/', 'Mesaj', 'miraç berat mevlid regaib kandili resimli'], ['Yılbaşı mesajları', '/yilbasi-mesajlari/', 'Mesaj', 'yeni yıl resimli mutlu yıllar'],
    ['Bugün günlerden ne?', '/bugun-ne-gunu/', 'Takvim', 'tarih hicri'], ['Ramazana kaç gün kaldı?', '/ramazana-kac-gun-kaldi/', 'Takvim', 'oruç'], ['Ramazan Bayramına kaç gün kaldı?', '/ramazan-bayramina-kac-gun-kaldi/', 'Takvim', 'tatil'], ['Kurban Bayramına kaç gün kaldı?', '/kurban-bayramina-kac-gun-kaldi/', 'Takvim', 'tatil'], ['Yılbaşına kaç gün kaldı?', '/yilbasina-kac-gun-kaldi/', 'Takvim', ''], ['Dini günler ve kandiller', '/dini-gunler/', 'Takvim', 'ramazan bayram'], ['Resmî tatiller', '/resmi-tatiller/', 'Takvim', 'bayram tatili'], ['Ramazan imsakiyesi', '/ramazan-imsakiyesi/', 'Takvim', 'iftar sahur'],
    ...havaOzel.map(([s, a]) => [a, `/hava-durumu/${s}/`, 'Hava', 'hava durumu tahmin kar yağmur 15 günlük']),
    ...tr.map(t => [`${t.ad} tarifi`, `/yemek-tarifleri/${t.slug}/`, 'Tarif', 'yemek nasıl yapılır'])];
  const no = Object.fromEntries(iller.map((x, i) => [x.slug, i]));
  const ilceler = Object.keys(gorulen).map(k => k.split('/')).map(([i, c]) => [iller[no[i]]?.ilceler.find(x => x.slug === c)?.ad, c, no[i]]).filter(x => x[0]);
  fs.writeFileSync(P('gorsel/arama.json'), JSON.stringify({ sayfalar: sayfa, iller: iller.map(x => [x.ad, x.slug]), ilceler }) + '\n');
}
const urls = [
  { loc: `${SITE_URL}/`, lastmod: today, freq: 'hourly', pr: '1.0' },
  { loc: `${SITE_URL}/hakkinda.html`, lastmod: null, freq: 'monthly', pr: '0.3' },
  { loc: `${SITE_URL}/nobetci-eczane/`, lastmod: today, freq: 'daily', pr: '0.8' },
  ...ilSayfalari.map(s => ({ loc: `${SITE_URL}/${s.yol}`, lastmod: s.tarih, freq: 'daily', pr: '0.7' })),
  ...(AK ? [{ loc: `${SITE_URL}/akaryakit/`, lastmod: AK.tarih, freq: 'daily', pr: '0.7' }] : []),
  ...akSayfalari.map(s => ({ loc: `${SITE_URL}/${s.yol}`, lastmod: s.tarih, freq: 'daily', pr: '0.6' })),
  ...(NM ? [{ loc: `${SITE_URL}/namaz-vakitleri/`, lastmod: today, freq: 'daily', pr: '0.7' }] : []),
  ...(HV ? [{ loc: `${SITE_URL}/hava-durumu/`, lastmod: today, freq: 'hourly', pr: '0.7' }] : []),
  ...hvSayfalari.map(s => ({ loc: `${SITE_URL}/${s.yol}`, lastmod: s.tarih, freq: 'hourly', pr: '0.6' })),
  ...(dovizSayfasi ? [{ loc: `${SITE_URL}/doviz-altin/`, lastmod: today, freq: 'hourly', pr: '0.7' }] : []),
  ...(trSayfalari.length ? [{ loc: `${SITE_URL}/yemek-tarifleri/`, lastmod: null, freq: 'monthly', pr: '0.6' }] : []),
  ...trSayfalari.map(s => ({ loc: `${SITE_URL}/${s.yol}`, resim: s.resim, lastmod: null, freq: 'monthly', pr: '0.5' })),
  ...nmSayfalari.map(s => ({ loc: `${SITE_URL}/${s.yol}`, lastmod: s.tarih, freq: 'daily', pr: '0.6' })),
  ...takvimSayfalari.map(s => ({ loc: `${SITE_URL}/${s.yol}`, resim: s.resim, lastmod: null, freq: 'weekly', pr: s.pr })),
  ...ilceNmSayfalari.map(s => ({ loc: `${SITE_URL}/${s.yol}`, lastmod: s.tarih, freq: 'daily', pr: '0.5' })),
  // İlçe hava sayfaları bilerek yok (noindex): yeni sitede Google'ın tarama payı eczane, namaz ve imsakiyeye kalsın (18.12.2026)
  ...(bugunSayfasi ? [{ loc: `${SITE_URL}/bugun-ne-gunu/`, lastmod: today, freq: 'daily', pr: '0.9' }] : []),
  ...(sayacSayfasi ? [{ loc: `${SITE_URL}/kac-gun-kaldi/`, lastmod: today, freq: 'daily', pr: '0.9' }] : []),
  ...sayacSayfalari.map(s => ({ loc: `${SITE_URL}/${s}`, lastmod: today, freq: 'daily', pr: '0.8' })),
  ...mesajSayfalari.map(s => ({ loc: `${SITE_URL}/${s.yol}`, resim: s.resim, lastmod: null, freq: 'weekly', pr: '0.8' })),
  ...sayfalar.map(s => ({ loc: `${SITE_URL}/${s.yol}`, lastmod: s.tarih, freq: 'daily', pr: '0.6' })),
];
const bolum = u => {
  const [a, , c] = u.slice(SITE_URL.length + 1).split('/');
  if (a === 'nobetci-eczane') return c ? 'eczane-ilce' : 'eczane';
  if (a === 'namaz-vakitleri') return c ? 'namaz-ilce' : 'namaz';
  return { akaryakit: 'akaryakit', 'hava-durumu': 'hava', 'yemek-tarifleri': 'tarif', 'ramazan-imsakiyesi': 'imsakiye' }[a] || 'genel';
};
const bolumler = {};
for (const u of urls) (bolumler[bolum(u.loc)] ??= []).push(u);
// İçerik aynıysa dosyaya dokunma (gereksiz commit olmasın)
const yazFarkliysa = (f, s) => { if (!fs.existsSync(P(f)) || fs.readFileSync(P(f), 'utf8') !== s) fs.writeFileSync(P(f), s); };
for (const f of fs.readdirSync(ROOT).filter(f => /^sitemap-[a-z-]+\.xml$/.test(f) && !bolumler[f.slice(8, -4)])) fs.rmSync(P(f));
for (const [b, l] of Object.entries(bolumler)) yazFarkliysa(`sitemap-${b}.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${l.map(u => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<changefreq>${u.freq}</changefreq><priority>${u.pr}</priority>${[u.resim || []].flat().map(r => `<image:image><image:loc>${SITE_URL}/${r}</image:loc></image:image>`).join('')}</url>`).join('\n')}
</urlset>
`);
yazFarkliysa('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${Object.entries(bolumler).map(([b, l]) => { const son = l.map(u => u.lastmod).filter(Boolean).sort().at(-1); return `  <sitemap><loc>${SITE_URL}/sitemap-${b}.xml</loc>${son ? `<lastmod>${son}</lastmod>` : ''}</sitemap>`; }).join('\n')}
</sitemapindex>
`);

uyari.forEach(u => console.warn('Uyarı: ' + u));
console.log(`${sayfalar.length} ilçe + ${ilSayfalari.length} il eczane, ${akSayfalari.length} akaryakıt, ${nmSayfalari.length} namaz, ${hvSayfalari.length} hava, ${ilceNmSayfalari.length} ilçe namaz, ${ilceHvSayfalari.length} ilçe hava, ${trSayfalari.length} tarif, ${takvimSayfalari.length} takvim/imsakiye sayfası${dovizSayfasi ? ' + döviz' : ''} üretildi; sitemap'te ${urls.length} adres var.`);
