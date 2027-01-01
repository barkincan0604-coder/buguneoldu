// Bugün Ne Oldu — otomatik veri toplayıcı. Node 20+; dış bağımlılık yok.
//
//   node scripts/fetch.mjs --full    tüm bölümler (her sabah 05:30)
//   node scripts/fetch.mjs --quick   döviz, bitcoin, altın, hava, gündem (gün içinde 30 dakikada bir);
//                                    akaryakıt son alımdan 10,5 saat geçtiyse (günde ikinci kez, ~16:30)
// Bölüm kaynakları ayrı dosyalarda: scripts/sources/<bolum>.mjs
//
// Her kaynak kendi try/catch'i içinde çalışır. Bir kaynak hata verirse data/today.json'daki o bölüm
// olduğu gibi kalır (son iyi veri), diğer bölümler yine güncellenir. Herhangi bir kaynak hata verdiyse
// betik 1 koduyla çıkar (GitHub Actions'ta iş kırmızı görünür), ama dosyalar yine yazılır.
// Veride (zaman damgaları hariç) değişiklik yoksa dosyalara dokunulmaz, böylece boş commit oluşmaz.

import fs from 'node:fs';
import { havaDetay } from './hava-detay.mjs';
import { ALTIN_KAYNAGI, BIST_KAYNAGI, USER_AGENT } from './config.mjs';
import { akaryakit as akaryakitKaynagi } from './sources/akaryakit.mjs';
import { eczane as eczaneKaynagi } from './sources/eczane.mjs';
import { eczaneOda, ODA_ILLERI } from './sources/eczane-oda.mjs';
import { avrupa as avrupaKaynagi } from './sources/avrupa.mjs';
import { superlig as superligKaynagi } from './sources/superlig.mjs';
import { tv as tvKaynagi } from './sources/tv.mjs';
import { market as marketKaynagi } from './sources/market.mjs';

const ROOT = new URL('../', import.meta.url);
const P = f => new URL(f, ROOT);
const MODE = process.argv.includes('--quick') ? 'quick' : 'full';

const readJSON = (f, fallback) => {
  try { return JSON.parse(fs.readFileSync(P(f), 'utf8')); } catch { return fallback; }
};
const iller = readJSON('data/iller.json', null)?.iller;
if (!Array.isArray(iller) || iller.length !== 81) { console.error('data/iller.json okunamadı'); process.exit(2); }

const prev = readJSON('data/today.json', {});
const hist = readJSON('data/history.json', {});
const out = structuredClone(prev);
const history = structuredClone(hist);
const errors = [];
const now = new Date();

// ---------- yardımcılar ----------
const isoTR = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d); // YYYY-AA-GG
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const TODAY = isoTR(now);
const TOMORROW = addDays(TODAY, 1);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;

async function get(url, { type = 'text', retries = 3, timeout = 20000 } = {}) {
  let last;
  for (let i = 0; i <= retries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: '*/*' }, signal: AbortSignal.timeout(timeout) });
      if (r.status === 404) { const e = new Error('HTTP 404'); e.status = 404; throw e; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return type === 'json' ? await r.json() : await r.text();
    } catch (e) {
      last = e;
      if (e.status === 404) throw e;
      if (i < retries) await sleep(1500 * (i + 1) * (String(e.message).includes('429') ? 4 : 1));
    }
  }
  throw new Error(`${url.split('?')[0]} → ${last?.message || last}${last?.cause?.code ? ` (${last.cause.code})` : ''}`);
}

async function pool(items, n, fn) {
  const res = new Array(items.length);
  let k = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (k < items.length) { const i = k++; try { res[i] = { ok: true, v: await fn(items[i], i) }; } catch (e) { res[i] = { ok: false, e }; } }
  }));
  return res;
}

// Yarım saatte bir okunan kaynaklar: bu süreden taze veri varken tek seferlik kesinti hata sayılmaz.
// 7 saat, gece 00:00–05:30 arasındaki güncellemesiz aralığı da kapsar.
const TOLERANS_SAAT = { doviz: 7, altin: 7, bitcoin: 7, hava: 7 };
const sonra = []; // ilk denemede okunamayanlar; diğer kaynaklar bittikten sonra bir kez daha denenir
async function section(name, fn, ikinci = !(name in TOLERANS_SAAT)) {
  try {
    const v = await fn();
    if (v === undefined) return;
    if (v === null) { delete out[name]; return; }
    out[name] = { ...v, alindi: now.toISOString() };
    console.log(`✓ ${name}`);
  } catch (e) {
    if (sonra && !ikinci) { sonra.push([name, fn]); console.warn(`  ${name}: ${e.message} — çalışmanın sonunda yeniden denenecek`); return; }
    // Sık yenilenen kaynakta kısa kesinti: eldeki veri tazeyse uyarı yeter, eskidiyse iş kırmızı olur.
    const yas = prev[name]?.alindi ? (now - new Date(prev[name].alindi)) / 36e5 : Infinity;
    if (yas < (TOLERANS_SAAT[name] ?? 0)) { console.log(`::warning::${name}: ${e.message} — ${yas.toFixed(1)} saatlik veri gösteriliyor`); return; }
    errors.push(`${name}: ${e.message}`);
    console.error(`✗ ${name}: ${e.message} (önceki veri korunuyor)`);
  }
}

const decode = s => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const trNum = s => parseFloat(String(s).replace(/[%\s]/g, '').replace(/\./g, '').replace(',', '.'));

// ---------- Döviz: TCMB ----------
const KURLAR = [['USD', 'Dolar'], ['EUR', 'Euro'], ['GBP', 'Sterlin']];
function parseTCMB(xml) {
  const m = xml.match(/<Tarih_Date[^>]*Tarih="(\d\d)\.(\d\d)\.(\d{4})"/);
  if (!m) throw new Error('TCMB: tarih bulunamadı');
  const tarih = `${m[3]}-${m[2]}-${m[1]}`;
  const kur = {};
  for (const [kod] of KURLAR) {
    const b = xml.match(new RegExp(`<Currency[^>]*Kod="${kod}"[\\s\\S]*?</Currency>`));
    const unit = +(b?.[0].match(/<Unit>(\d+)<\/Unit>/)?.[1] || 1);
    const v = parseFloat(b?.[0].match(/<ForexSelling>([\d.]+)<\/ForexSelling>/)?.[1]);
    if (!(v > 0)) throw new Error('TCMB: ' + kod + ' satış kuru yok');
    kur[kod] = round(v / unit, 4);
  }
  return { tarih, kur };
}

async function doviz() {
  const { tarih, kur } = parseTCMB(await get('https://www.tcmb.gov.tr/kurlar/today.xml'));
  history.tcmb ??= {};
  history.tcmb[tarih] = kur;
  // Bir önceki bülten: history.json'da yoksa TCMB arşivinden (hafta sonu/tatil atlanarak) bul.
  let onceki = Object.keys(history.tcmb).filter(d => d < tarih).sort().pop();
  if (!onceki || onceki < addDays(tarih, -10)) {
    for (let i = 1; i <= 10; i++) {
      const d = addDays(tarih, -i), [y, mo, g] = d.split('-');
      try {
        const r = parseTCMB(await get(`https://www.tcmb.gov.tr/kurlar/${y}${mo}/${g}${mo}${y}.xml`, { retries: 1 }));
        history.tcmb[r.tarih] = r.kur; onceki = r.tarih; break;
      } catch (e) { if (e.status !== 404 && !String(e.message).includes('404')) throw e; }
    }
  }
  // history.json'da son 30 bülten kalsın
  history.tcmb = Object.fromEntries(Object.entries(history.tcmb).sort().slice(-30));
  const ok = onceki ? history.tcmb[onceki] : null;
  return {
    kaynak: { ad: 'TCMB', url: 'https://www.tcmb.gov.tr/kurlar/today.xml', not: 'döviz satış kuru' },
    bulten: tarih,
    onceki_bulten: onceki || null,
    kurlar: KURLAR.map(([kod, ad]) => ({
      kod, ad, deger: kur[kod],
      degisim: ok?.[kod] ? round((kur[kod] - ok[kod]) / ok[kod] * 100, 2) : null,
    })),
  };
}

// ---------- Bitcoin: CoinGecko ----------
async function bitcoin() {
  const j = await get('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd,try&include_24hr_change=true', { type: 'json' });
  const b = j.bitcoin;
  if (!(b?.usd > 0) || !(b?.try > 0)) throw new Error('CoinGecko: beklenmeyen yanıt');
  return {
    kaynak: { ad: 'CoinGecko', url: 'https://www.coingecko.com/tr/coins/bitcoin', not: '24 saatlik değişim' },
    usd: b.usd, try: b.try, degisim: round(b.usd_24h_change ?? 0, 2),
  };
}

// ---------- Altın (yalnızca onaylanırsa) ----------
async function altin() {
  if (ALTIN_KAYNAGI !== 'truncgil') return null; // kapalı → bölüm today.json'dan kaldırılır, sitede gizlenir
  // Kaynak zaman zaman dosyayı yarıda kesiyor. Aranan kayıtlar tam geldiyse (kapanış ayracıyla) yalnızca onlar okunur.
  const metin = await get('https://finans.truncgil.com/today.json');
  let j;
  try { j = JSON.parse(metin); }
  catch {
    j = { Update_Date: metin.match(/"Update_Date":"([^"]+)"/)?.[1] };
    for (const k of ['gram-altin', 'ceyrek-altin']) { const m = metin.match(new RegExp(`"${k}":(\\{[^{}]*\\})`)); if (m) try { j[k] = JSON.parse(m[1]); } catch { /* eksik kayıt: aşağıda hata verir */ } }
  }
  const satir = (key, ad) => {
    const x = j[key];
    const v = trNum(x?.['Satış']);
    if (!(v > 0)) throw new Error('Truncgil: ' + key + ' yok');
    return { kod: key, ad, deger: v, degisim: x['Değişim'] != null ? round(trNum(x['Değişim']), 2) : null };
  };
  return {
    kaynak: { ad: 'Truncgil Finans', url: 'https://finans.truncgil.com/', not: 'serbest piyasa satış, günlük değişim' },
    zaman: j.Update_Date || null,
    satirlar: [satir('gram-altin', 'Gram altın'), satir('ceyrek-altin', 'Çeyrek altın')],
  };
}

// ---------- Hava durumu: Open-Meteo ----------
async function hava() {
  const byIl = {};
  for (let i = 0; i < iller.length; i += 27) {
    const grp = iller.slice(i, i + 27);
    const url = 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
      latitude: grp.map(x => x.lat).join(','),
      longitude: grp.map(x => x.lon).join(','),
      current: 'temperature_2m,weather_code,is_day,apparent_temperature,relative_humidity_2m,wind_speed_10m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      timezone: 'Europe/Istanbul',
      forecast_days: '3',
    });
    const j = await get(url, { type: 'json' });
    const arr = Array.isArray(j) ? j : [j];
    if (arr.length !== grp.length) throw new Error('Open-Meteo: eksik yanıt');
    arr.forEach((w, k) => {
      const c = w.current, d = w.daily;
      if (typeof c?.temperature_2m !== 'number') throw new Error('Open-Meteo: ' + grp[k].slug + ' için veri yok');
      byIl[grp[k].slug] = {
        t: Math.round(c.temperature_2m), kod: c.weather_code, gunduz: c.is_day === 1, zaman: c.time,
        his: Math.round(c.apparent_temperature ?? NaN), nem: Math.round(c.relative_humidity_2m ?? NaN), ruzgar: Math.round(c.wind_speed_10m ?? NaN),
        gunler: d.time.map((t, n) => ({
          tarih: t, kod: d.weather_code[n],
          max: Math.round(d.temperature_2m_max[n]), min: Math.round(d.temperature_2m_min[n]),
          yagis: d.precipitation_probability_max[n] ?? null,
        })),
      };
    });
  }
  return { kaynak: { ad: 'Open-Meteo', url: 'https://open-meteo.com/' }, iller: byIl };
}

// ---------- Namaz vakitleri: Aladhan (method=13, Diyanet) ----------
// Not: Diyanet'in "İmsak" vakti Aladhan'daki "Fajr" alanına karşılık gelir (Aladhan'ın "Imsak" alanı 10 dk erkendir).
async function namaz() {
  const gunler = [TODAY, TOMORROW];
  const isler = iller.flatMap(il => gunler.map(g => ({ il, g })));
  const sonuc = await pool(isler, 4, async ({ il, g }) => {
    const [y, m, d] = g.split('-');
    const j = await get(`https://api.aladhan.com/v1/timings/${d}-${m}-${y}?latitude=${il.lat}&longitude=${il.lon}&method=13&timezonestring=Europe/Istanbul`, { type: 'json', retries: 3 });
    const t = j?.data?.timings;
    const v = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map(k => String(t?.[k] || '').slice(0, 5));
    if (!v.every(x => /^\d\d:\d\d$/.test(x))) throw new Error('Aladhan: ' + il.slug + ' ' + g + ' biçim hatası');
    return v;
  });
  const onceki = prev.namaz?.iller || {};
  const byIl = {};
  let hata = 0;
  isler.forEach(({ il, g }, i) => {
    byIl[il.slug] ??= {};
    if (sonuc[i].ok) byIl[il.slug][g] = sonuc[i].v;
    else { hata++; if (onceki[il.slug]?.[g]) byIl[il.slug][g] = onceki[il.slug][g]; }
  });
  if (hata === isler.length) throw new Error('Aladhan: hiçbir istek başarılı olmadı — ' + sonuc[0].e?.message);
  if (hata) errors.push(`namaz: ${hata}/${isler.length} istek başarısız (eksikler önceki veriden)`);
  return { kaynak: { ad: 'Aladhan (Diyanet yöntemi)', url: 'https://aladhan.com/' }, iller: byIl };
}

// ---------- Tarihte bugün: Vikipedi ----------
// Metin önce Türkçe kurallarıyla küçültülür (İ→i, I→ı), sonra aranır.
const KACIN = /savaş|harp|muharebe|katliam|soykırım|terör|bomba|saldırı|suikast|idam|öldür|darbe|seçim|parti|ermeni|kürt|pkk|israil|filistin|cinsel|tecavüz|kilise|cami|dini|nazi|holokost|işgal|isyan|ayaklanma|intihar|deprem|kazası|kazada|yangın|cinayet|ölü|yaralı|gözaltı|tutuklan|hükümet|başbakan|cumhurbaşkan/;
const TR = /türk|osmanlı|istanbul|ankara|izmir|anadolu|atatürk/;
const ILGI = /ilk |keşf|icat|uzay|bilim|açıldı|kuruldu|yayımlandı|rekor|uçuş|tren|demiryolu|radyo|televizyon|bilgisayar|internet|müze|kütüphane|olimpiyat|nobel|film|roman|patent|telefon|aşı|teleskop|köprü/;
async function tarihte() {
  const [, m, d] = TODAY.split('-');
  const j = await get(`https://tr.wikipedia.org/api/rest_v1/feed/onthisday/events/${m}/${d}`, { type: 'json' });
  const low = e => e.text.toLocaleLowerCase('tr');
  const ev = (j.events || []).filter(e => e.text && e.year && e.text.length < 220 && !KACIN.test(low(e)));
  if (!ev.length) throw new Error('Vikipedi: uygun olay yok');
  const puan = e => (TR.test(low(e)) ? 3 : 0) + (ILGI.test(low(e)) ? 2 : 0) + (e.pages?.length ? 1 : 0) + (e.year < 2000 ? 1 : 0);
  ev.sort((a, b) => puan(b) - puan(a) || a.year - b.year);
  const e = ev[0];
  return {
    kaynak: { ad: 'Vikipedi', url: `https://tr.wikipedia.org/wiki/${encodeURIComponent(new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(TODAY + 'T12:00:00Z')).replace(' ', '_'))}`, not: 'CC BY-SA 4.0' },
    tarih: TODAY, yil: e.year, metin: e.text.trim(),
    link: e.pages?.[0]?.content_urls?.desktop?.page || null,
  };
}

// ---------- Günün gündemi: ajans RSS (yalnızca başlık + link) ----------
const RSS = [
  { ad: 'TRT Haber', url: 'https://www.trthaber.com/manset_articles.rss' },
  { ad: 'Anadolu Ajansı', url: 'https://www.aa.com.tr/tr/rss/default?cat=guncel' },
];
async function gundem() {
  // İki ajansın akışından en yeni başlıklar (yalnızca başlık + link; metin kopyalanmaz)
  const tum = [], hatalar = [];
  for (const k of RSS) {
    try {
      const xml = await get(k.url);
      const items = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/g)].map(x => x[0]).map(it => ({
        baslik: decode(it.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').trim(),
        link: decode(it.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '').trim(),
        zaman: it.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]?.trim(),
        kaynak: k.ad,
      })).filter(x => x.baslik.length > 10 && /^https:\/\//.test(x.link));
      if (!items.length) throw new Error('başlık bulunamadı');
      tum.push(...items);
    } catch (e) { hatalar.push(`${k.ad}: ${e.message}`); console.error(`  ${k.ad} RSS: ${e.message}`); }
  }
  if (!tum.length) throw new Error(hatalar.join('; '));
  const zt = x => { const t = new Date(x.zaman).getTime(); return isNaN(t) ? 0 : t; };
  const gun = Date.now() - 24 * 36e5, gor = new Set(), say = {};
  const anahtar = t => t.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N} ]/gu, '').slice(0, 45);
  const liste = tum.sort((a, b) => zt(b) - zt(a))
    .filter(x => zt(x) >= gun || !zt(x))
    .filter(x => { const k = anahtar(x.baslik); if (gor.has(k)) return false; gor.add(k); return true; })
    .filter(x => (say[x.kaynak] = (say[x.kaynak] || 0) + 1) <= 4)   // tek kaynak listeyi doldurmasın
    .slice(0, 7)
    .map(x => ({ baslik: x.baslik, link: x.link, zaman: zt(x) ? new Date(zt(x)).toISOString() : null, kaynak: x.kaynak }));
  if (!liste.length) throw new Error('son 24 saatte haber yok');
  const ilk = liste[0], k = RSS.find(r => r.ad === ilk.kaynak);
  return { kaynak: { ad: k.ad, url: k.url }, baslik: ilk.baslik, link: ilk.link, zaman: ilk.zaman, liste };
}

// ---------- Akaryakıt: EPDK (scripts/sources/akaryakit.mjs) ----------
// Günde iki kez: 05:30 tam güncellemede ve son alımdan 10,5 saat geçmişse ilk hızlı güncellemede (~16:30).
async function akaryakitBolumu() {
  const { veri, hatalar } = await akaryakitKaynagi({ iller, bugun: TODAY, dun: addDays(TODAY, -1), onceki: prev.akaryakit, userAgent: USER_AGENT });
  if (hatalar.length) errors.push(`akaryakit: ${hatalar.length}/81 il alınamadı (önceki veri korundu) — ${hatalar[0]}`);
  return veri;
}
// ---------- Nöbetçi eczane: il eczacı odaları (scripts/sources/eczane.mjs) → data/eczane.json ----------
// 05:30 tam güncellemede, sonra 08:30 ve 18:30'dan sonraki ilk hızlı güncellemede yenilenir.
// Dosyada bugünün ve dünün listesi durur (dünkü liste gece 00:00–09:00 arası hâlâ geçerli nöbettir).
const eczPrev = readJSON('data/eczane.json', {});
const eczOut = structuredClone(eczPrev);
function eczaneZamani() {
  if (MODE === 'full' || !eczPrev.gunler?.[TODAY]) return true;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value]));
  const dk = +p.hour * 60 + +p.minute;
  const nokta = [18 * 60 + 30, 8 * 60 + 30].find(n => dk >= n); // bugün geçilen en son yenileme noktası
  if (nokta === undefined) return false;
  const son = eczPrev.alindi ? new Date(eczPrev.alindi) : null;
  if (!son || isoTR(son) !== TODAY) return true;
  const sp = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(son).map(x => [x.type, x.value]));
  return +sp.hour * 60 + +sp.minute < nokta;
}
// Bazı odalar yeni günün listesini sabah geç yayımlıyor (Artvin, Eskişehir): bugünü eksik iller 07:00'den sonra
// saatte bir, yalnızca o iller için yeniden sorulur.
// İsteğimizi reddeden (HTTP 403) odaya o gün saatlik soru gitmez; yalnızca günlük üç ana yenilemede bir kez denenir.
const reddeden = () => (eczOut.red?.gun === TODAY ? eczOut.red.iller : []);
const redYaz = hatalar => {
  const y = iller.filter(x => hatalar.some(h => h.startsWith(`${x.ad} (oda): HTTP 403`))).map(x => x.slug);
  if (y.length) eczOut.red = { gun: TODAY, iller: [...new Set([...reddeden(), ...y])] };
};
const eksikIller = () => iller.map(x => x.slug).filter(s => !eczPrev.gunler?.[TODAY]?.[s] && !reddeden().includes(s));
const saatTR = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hourCycle: 'h23' }).format(now);
const eksikDene = () => saatTR >= 7 && eksikIller().length > 0
  && (now - new Date(eczPrev.eksikDeneme || eczPrev.alindi || 0)) / 6e4 >= 55;
// Yeni liste 10:00'a kadar çıkmayabilir; o saate kadar "bulunamadı" beklenen durumdur.
// Aynı saatlerde odaya bağlanamamak da uyarıdır: 09:00'a kadar dünkü liste geçerlidir, sonra yeniden sorulur.
const odaHatasi = h => { if (saatTR < 10 && /eczane bulunamadı|bugünün|fetch failed|timeout|HTTP 5/.test(h)) console.warn(`  ${h} — oda bugünün listesini henüz yayımlamamış olabilir`); else errors.push('eczane: ' + h); };
async function eksikEczaneler() {
  const eksik = eksikIller(), yeni = {};
  const devlet = iller.filter(x => eksik.includes(x.slug) && !ODA_ILLERI.includes(x.slug));
  if (devlet.length) try {
    const { veri, hatalar } = await eczaneKaynagi({ iller: devlet, gun: TODAY, userAgent: USER_AGENT });
    hatalar.forEach(odaHatasi);
    Object.assign(yeni, veri);
  } catch (e) {
    // Gerekçesiz "hiçbir ilin listesi alınamadı —": bağlantı sağlam, e-Devlet'te bu illerin kaydı yok (ör. Gaziantep).
    // Sayfa bunu zaten açıklıyor; saatte bir iş kırmızı olmasın.
    if (/alınamadı — *$/.test(e.message)) console.log(`::warning::eczane: e-Devlet'te bugün kayıt yok: ${devlet.map(x => x.ad).join(', ')}`);
    else odaHatasi(e.message);
  }
  try {
    const oda = await eczaneOda({ iller, gun: TODAY, userAgent: USER_AGENT, sadece: ODA_ILLERI.filter(s => eksik.includes(s)) });
    oda.hatalar.forEach(odaHatasi); redYaz(oda.hatalar);
    Object.assign(yeni, oda.veri);
  } catch (e) { errors.push('eczane: ' + e.message); }
  eczOut.gunler[TODAY] = { ...eczOut.gunler[TODAY], ...yeni };
  eczOut.eksikDeneme = now.toISOString();
  console.log(`✓ eksik eczane illeri yeniden soruldu: ${eksik.join(', ')} → gelen: ${Object.keys(yeni).join(', ') || 'yok'}`);
}
async function eczaneBolumu() {
  try {
    const { veri, hatalar, uyarilar } = await eczaneKaynagi({ iller, gun: TODAY, userAgent: USER_AGENT });
    uyarilar.forEach(u => console.warn('  ' + u));
    hatalar.forEach(h => errors.push('eczane: ' + h));
    // e-Devlet'te kaydı olmayan iller: il eczacı odalarının kendi nöbet sayfaları (e-Devlet varsa o önceliklidir)
    const odaIller = ODA_ILLERI.filter(s => !veri[s]);
    if (odaIller.length) {
      const oda = await eczaneOda({ iller, gun: TODAY, userAgent: USER_AGENT, sadece: odaIller });
      oda.uyarilar.forEach(u => console.warn('  ' + u));
      oda.hatalar.forEach(odaHatasi); redYaz(oda.hatalar);
      Object.assign(veri, oda.veri);
      if (Object.keys(oda.veri).length) console.log(`  eczacı odalarından: ${Object.keys(oda.veri).join(', ')}`);
    }
    // Bugünün listesi: yeni okunan iller + (okunamayan iller için) bugün daha önce okunmuş liste
    eczOut.gunler = { [YESTERDAY_]: eczPrev.gunler?.[YESTERDAY_], [TODAY]: { ...(eczPrev.gunler?.[TODAY] || {}), ...veri } };
    if (!eczOut.gunler[YESTERDAY_]) delete eczOut.gunler[YESTERDAY_];
    eczOut.alindi = now.toISOString();
    console.log(`✓ eczane (${Object.keys(veri).join(', ')})`);
  } catch (e) {
    errors.push('eczane: ' + e.message);
    console.error(`✗ eczane: ${e.message} (önceki veri korunuyor)`);
  }
}
const YESTERDAY_ = addDays(TODAY, -1);

const yasSaat = name => (out[name]?.alindi ? (now - new Date(out[name].alindi)) / 36e5 : Infinity);

// ---------- çalıştır ----------
const stale = (name, field = 'tarih') => !out[name] || (name === 'namaz' ? !out.namaz.iller?.ankara?.[TODAY] : out[name][field] !== TODAY);

await section('doviz', doviz);
await section('bitcoin', bitcoin);
await section('altin', altin);
if (!BIST_KAYNAGI) delete out.bist;
await section('hava', hava);
await section('gundem', gundem);
if (MODE === 'full' || stale('namaz')) await section('namaz', namaz);
if (MODE === 'full' || stale('tarihte')) await section('tarihte', tarihte);
if (MODE === 'full' || yasSaat('akaryakit') >= 10.5) await section('akaryakit', akaryakitBolumu);
await section('superlig', () => superligKaynagi({ bugun: TODAY, dun: addDays(TODAY, -1), userAgent: USER_AGENT }));
await section('avrupa', async () => {
  const { veri, hatalar } = await avrupaKaynagi({ bugun: TODAY, userAgent: USER_AGENT });
  for (const h of hatalar) console.warn('  uyarı avrupa: ' + h);
  return veri;
});
// Gece yarısından sonra kanallar sayfayı yeni güne geç çevirir: eksik kanal varsa saatte bir yeniden dene
if (MODE === 'full' || out.tv?.tarih !== TODAY || yasSaat('tv') >= 3 || ((out.tv?.liste?.length || 0) < 6 && yasSaat('tv') >= 1)) await section('tv', async () => {
  let sonuc;
  try { sonuc = await tvKaynagi({ bugun: TODAY, userAgent: USER_AGENT }); }
  catch (e) {
    // Gece ve sabah kanallar yeni günün akışını henüz açmamış olabilir: 10:00'a kadar uyarı, önceki veri durur
    if (saatTR >= 10) throw e;
    console.log(`::warning::tv: ${e.message}`); return;
  }
  const { veri, hatalar } = sonuc;
  for (const h of hatalar) console.warn('  uyarı tv: ' + h);
  return veri;
});
if (MODE === 'full' || out.market?.tarih !== TODAY) await section('market', async () => {
  const { veri, hatalar } = await marketKaynagi({ bugun: TODAY, userAgent: USER_AGENT });
  for (const h of hatalar) console.warn('  uyarı market: ' + h);
  return veri;
});
if (eczaneZamani()) await eczaneBolumu();
else if (eksikDene()) await eksikEczaneler();

// ---------- İlçe hava durumu ve namaz vakitleri → data/ilce-hava.json, data/ilce-namaz.json ----------
// Koordinatlar data/ilce-konum.json'dan (scripts/make-ilce-konum.mjs). Ana sayfa bu dosyaları yüklemez; yalnızca ilçe sayfaları için.
// Hava: Open-Meteo dakikada 600 konum sınırı yüzünden 100'lük gruplar arasında bekler; 6 saatte bir yenilenir.
// Namaz: Aladhan aylık takvimi (Diyanet yöntemi), ilçe başına ayda bir istek; ay sonuna doğru gelecek ay da alınır.
const konum = readJSON('data/ilce-konum.json', { iller: {} }).iller;
// `_il`: il merkezinin aylık takvimi (il sayfalarındaki aylık tablo için)
const ilceListe = iller.flatMap(il => il.ilceler.filter(x => konum[il.slug]?.[x.slug]).map(x => ({ il: il.slug, ilce: x.slug, k: konum[il.slug][x.slug] })));
const ilceHavaPrev = readJSON('data/ilce-hava.json', {});
const ilceNamazPrev = readJSON('data/ilce-namaz.json', {});
let ilceHavaOut = ilceHavaPrev, ilceNamazOut = ilceNamazPrev;

async function ilceHava() {
  const byIl = {};
  for (let i = 0; i < ilceListe.length; i += 100) {
    if (i) await new Promise(r => setTimeout(r, 15000));
    const grp = ilceListe.slice(i, i + 100);
    const j = await get('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
      latitude: grp.map(x => x.k[0]).join(','), longitude: grp.map(x => x.k[1]).join(','),
      current: 'temperature_2m,weather_code,is_day',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      timezone: 'Europe/Istanbul', forecast_days: '7',
    }), { type: 'json', retries: 3, timeout: 40000 });
    const arr = Array.isArray(j) ? j : [j];
    if (arr.length !== grp.length) throw new Error('Open-Meteo ilçe: eksik yanıt');
    arr.forEach((w, n) => {
      const c = w.current, d = w.daily;
      if (typeof c?.temperature_2m !== 'number') return;
      (byIl[grp[n].il] ??= {})[grp[n].ilce] = {
        t: Math.round(c.temperature_2m), kod: c.weather_code, gunduz: c.is_day === 1,
        gunler: d.time.map((t, m) => ({ tarih: t, kod: d.weather_code[m], max: Math.round(d.temperature_2m_max[m]), min: Math.round(d.temperature_2m_min[m]), yagis: d.precipitation_probability_max[m] ?? null })),
      };
    });
  }
  return { kaynak: { ad: 'Open-Meteo', url: 'https://open-meteo.com/' }, alindi: now.toISOString(), iller: byIl };
}

async function ilceNamaz() {
  const ay = TODAY.slice(0, 7), sonraki = addDays(TODAY.slice(0, 8) + '28', 7).slice(0, 7);
  const aylar = [ay, ...(+TODAY.slice(8) >= 24 ? [sonraki] : [])];
  const eski = ilceNamazPrev.iller || {}, yeni = {};
  // Yalnızca bu ay ve (ay sonuysa) gelecek ay tutulur; geçmiş aylar atılır
  for (const [il, ic] of Object.entries(eski)) for (const [ilce, gunler] of Object.entries(ic))
    for (const [g, v] of Object.entries(gunler)) if (aylar.includes(g.slice(0, 7))) ((yeni[il] ??= {})[ilce] ??= {})[g] = v;
  const ilMerkez = iller.map(il => ({ il: il.slug, ilce: '_il', k: [il.lat, il.lon] }));
  const isler = [...ilMerkez, ...ilceListe].flatMap(x => aylar.filter(a => !yeni[x.il]?.[x.ilce]?.[a + '-01']).map(a => ({ ...x, a }))).slice(0, 400);
  const sonuc = await pool(isler, 3, async ({ k, a }) => {
    const [y, m] = a.split('-');
    const j = await get(`https://api.aladhan.com/v1/calendar/${y}/${+m}?latitude=${k[0]}&longitude=${k[1]}&method=13&timezonestring=Europe/Istanbul`, { type: 'json', retries: 3 });
    const gunler = {};
    for (const d of j?.data || []) {
      const [dd, mm, yy] = String(d?.date?.gregorian?.date || '').split('-');
      const v = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map(x => String(d?.timings?.[x] || '').slice(0, 5));
      if (`${yy}-${mm}` === a && v.every(x => /^\d\d:\d\d$/.test(x))) gunler[`${yy}-${mm}-${dd}`] = v;
    }
    if (!gunler[a + '-01']) throw new Error('Aladhan ilçe: ' + a + ' biçim hatası');
    return gunler;
  });
  let hata = 0;
  isler.forEach((x, i) => { if (sonuc[i].ok) Object.assign(((yeni[x.il] ??= {})[x.ilce] ??= {}), sonuc[i].v); else hata++; });
  if (isler.length && hata === isler.length) throw new Error('Aladhan ilçe: hiçbir istek başarılı olmadı — ' + sonuc[0].e?.message);
  if (hata) errors.push(`ilçe namaz: ${hata}/${isler.length} istek başarısız (sonraki güncellemede yeniden denenir)`);
  console.log(`  ilçe namaz: ${isler.length - hata} ilçe-ay alındı`);
  return { kaynak: { ad: 'Aladhan (Diyanet yöntemi)', url: 'https://aladhan.com/' }, iller: yeni };
}

const detayPrev = readJSON('data/hava-detay.json', {});
let detayOut = detayPrev;
if (!detayPrev.alindi || (now - new Date(detayPrev.alindi)) / 36e5 >= 2.75)
  try { detayOut = await havaDetay(iller, get); console.log('✓ hava ayrıntı'); } catch (e) { errors.push('hava ayrıntı: ' + e.message); console.error('✗ hava ayrıntı: ' + e.message); }

if (ilceListe.length) {
  const havaYas = ilceHavaPrev.alindi ? (now - new Date(ilceHavaPrev.alindi)) / 36e5 : Infinity;
  if (havaYas >= 5.75) try { ilceHavaOut = await ilceHava(); console.log('✓ ilçe hava'); } catch (e) { errors.push('ilçe hava: ' + e.message); console.error('✗ ilçe hava: ' + e.message); }
  try { ilceNamazOut = await ilceNamaz(); console.log('✓ ilçe namaz'); } catch (e) { errors.push('ilçe namaz: ' + e.message); console.error('✗ ilçe namaz: ' + e.message); }
}

// ---------- yaz (yalnızca değiştiyse) ----------
const strip = o => JSON.stringify(o, (k, v) => (k === 'alindi' || k === 'updatedAt' ? undefined : v));
let degisti = false;
for (const [ad, fn] of sonra.splice(0)) await section(ad, fn, true);
if (strip(out) !== strip(prev)) {
  out.updatedAt = now.toISOString();
  const sirali = { updatedAt: out.updatedAt, ...Object.fromEntries(Object.entries(out).filter(([k]) => k !== 'updatedAt')) };
  fs.writeFileSync(P('data/today.json'), JSON.stringify(sirali, null, 1) + '\n');
  degisti = true;
}
// alindi da karşılaştırılır: yenileme zamanı kaydedilmezse sonraki her hızlı güncelleme odayı yeniden sorardı
if (JSON.stringify(eczOut) !== JSON.stringify(eczPrev)) {
  const { gunler = {} } = eczOut;
  fs.writeFileSync(P('data/eczane.json'), JSON.stringify({
    _aciklama: 'OTOMATİK. İl eczacı odalarının sitelerinden okunur (scripts/sources/eczane.mjs). Elle düzenlemeyin; elle eklemek için data/manual.json > eczaneler.',
    alindi: eczOut.alindi, ...(eczOut.eksikDeneme ? { eksikDeneme: eczOut.eksikDeneme } : {}), ...(eczOut.red?.gun === TODAY ? { red: eczOut.red } : {}), gunler,
  }, null, 1) + '\n');
  degisti = true;
}
for (const [f, yeni, eski] of [['data/hava-detay.json', detayOut, detayPrev], ['data/ilce-hava.json', ilceHavaOut, ilceHavaPrev], ['data/ilce-namaz.json', ilceNamazOut, ilceNamazPrev]])
  if (JSON.stringify(yeni) !== JSON.stringify(eski)) { fs.writeFileSync(P(f), JSON.stringify(yeni)); degisti = true; }
if (JSON.stringify(history) !== JSON.stringify(hist)) {
  fs.writeFileSync(P('data/history.json'), JSON.stringify(history, null, 1) + '\n');
  degisti = true;
}
console.log(degisti ? `Veri güncellendi (${MODE}).` : `Değişiklik yok (${MODE}).`);

if (errors.length) {
  const msg = 'Hata veren kaynaklar:\n- ' + errors.join('\n- ');
  console.error(msg);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Veri güncelleme\n${msg}\n`);
  process.exit(1);
}
