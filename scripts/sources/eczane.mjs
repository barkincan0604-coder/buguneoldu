// Nöbetçi eczaneler: e-Devlet Kapısı "Sağlık Bakanlığı - TİTCK - Nöbetçi Eczane Sorgulama" hizmeti.
//   https://www.turkiye.gov.tr/saglik-titck-nobetci-eczane-sorgulama
//   Herkese açık (giriş gerektirmez), robots.txt her şeye izin verir. Liste Türk Eczacıları Birliği
//   kayıtlarına dayanır ve il sağlık müdürlüğünce onaylanır. 81 ilin tamamı.
// Kurallar:
//  - İller SIRAYLA sorgulanır (aynı anda tek istek), aralarda bekleme; tanıtıcı User-Agent.
//  - Liste hiçbir zaman tahmin edilmez: sorgu tarihi tutmazsa, durum "Onaylanmış" değilse ya da ilçe
//    eşleşmezse kayıt atılır. Bir ilin listesi okunamazsa ya da boş gelirse o il o gün gösterilmez.
//  - Geçersiz telefon numarası gösterilmez; numara uydurulmaz.

const URL_HIZMET = 'https://www.turkiye.gov.tr/saglik-titck-nobetci-eczane-sorgulama';
const KAYNAK = { ad: 'e-Devlet · Sağlık Bakanlığı (TİTCK)', url: URL_HIZMET };
const BEKLE_MS = 1200;

// İlçe adı → iller.json slug'ı. Yalnızca resmî eş adlar (tahmin değil).
const ES_AD = { 'ankara/kazan': 'kahramankazan' };

const uyku = ms => new Promise(r => setTimeout(r, ms));
export const temiz = s => String(s ?? '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
  .replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
export const telBicim = t => {
  const d = String(t).replace(/\D/g, '').replace(/^90(?=\d{10}$)/, '');
  const n = d.length === 10 ? '0' + d : d;
  return /^0[2-5]\d{9}$/.test(n) ? `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7, 9)} ${n.slice(9)}` : '';
};
export const adBicim = s => s.toLocaleLowerCase('tr').replace(/(^|[\s\-(/.])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('tr'));
const ggaa = gun => gun.split('-').reverse().join('/');          // 2026-12-10 → 10/12/2026

// Çerezleri (oturum) taşıyan, yönlendirmeleri izleyen küçük istemci
function istemci(ua) {
  const kap = new Map();
  return async function al(url, opt = {}) {
    for (let i = 0; i < 5; i++) {
      const headers = { 'User-Agent': ua, Accept: 'text/html', ...(opt.headers || {}) };
      if (kap.size) headers.Cookie = [...kap].map(([k, v]) => `${k}=${v}`).join('; ');
      const r = await fetch(url, { method: opt.method || 'GET', body: opt.body, headers, redirect: 'manual', signal: AbortSignal.timeout(30000) });
      for (const c of r.headers.getSetCookie?.() || []) {
        const kv = c.split(';')[0], j = kv.indexOf('=');
        if (j > 0) kap.set(kv.slice(0, j).trim(), kv.slice(j + 1).trim());
      }
      const yer = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && yer) { url = new URL(yer, url).href; opt = {}; continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }
    throw new Error('çok fazla yönlendirme');
  };
}

async function ilSorgula(al, plaka, ilAd, gun) {
  const form = await al(URL_HIZMET);
  const token = form.match(/name="token" value="([^"]+)"/)?.[1];
  if (!token) throw new Error('form jetonu bulunamadı');
  const tarih = ggaa(gun);
  if (!form.includes(`value="${tarih}"`)) throw new Error(`hizmet ${tarih} tarihini sunmuyor`);
  const govde = new URLSearchParams({
    'ilkod-address-il': String(plaka), 'ilkod-address-il-text': ilAd.toLocaleUpperCase('tr'), 'ilkod-full': '', ilkod: '',
    nobetTarihi: tarih, token, btn: 'Sorgula',
  }).toString();
  const html = await al(URL_HIZMET + '?submit', { method: 'POST', body: govde, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  const dl = html.match(/Sorgulama Bilgileri<\/h3>\s*<dl[^>]*>([\s\S]*?)<\/dl>/)?.[1] || '';
  const dd = [...dl.matchAll(/<dd>([\s\S]*?)<\/dd>/g)].map(m => temiz(m[1]));
  if (!dd[1]?.startsWith(tarih)) throw new Error('yanıttaki tarih tutmuyor');
  if (/nöbetçi eczane bulunamadı/i.test(temiz(html))) throw new Error('e-Devlet\'te bu il için kayıt yok');
  const tablo = html.match(/<table[^>]*id="searchTable"[\s\S]*?<\/table>/)?.[0];
  if (!tablo) throw new Error('sonuç tablosu yok');
  const bilgi = dd[0] || '';
  return { ilAdi: bilgi, satirlar: (tablo.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] || '').split(/<tr[^>]*>/).slice(1).map(tr => {
    const td = tr.split(/<td[^>]*>/).slice(1).map(temiz);
    return { ilce: td[0], ad: td[1], adres: td[2], tel: td[3], bas: td[4], bit: td[5], durum: td[6] };
  }).filter(k => k.ad) };
}

// "19:00 10/12/2026" + "08:30 11/12/2026" → "Nöbet: 19:00 – ertesi gün 08:30"
function nobetSaati(bas, bit) {
  const m1 = bas?.match(/^(\d{2}:\d{2}) (\d{2}\/\d{2}\/\d{4})$/), m2 = bit?.match(/^(\d{2}:\d{2}) (\d{2}\/\d{2}\/\d{4})$/);
  if (!m1 || !m2) return '';
  return `Nöbet: ${m1[1]} – ${m2[2] === m1[2] ? '' : 'ertesi gün '}${m2[1]}`;
}

export async function eczane({ iller, gun, userAgent }) {
  const sonuc = {}, hatalar = [], uyarilar = [];
  const al = istemci(userAgent);
  for (const il of iller) {
    let cevap;
    try { cevap = await ilSorgula(al, il.plaka, il.ad, gun); }
    catch (e) {
      if (/kayıt yok/.test(e.message)) { uyarilar.push(`${il.ad}: ${e.message}`); await uyku(BEKLE_MS); continue; }
      await uyku(BEKLE_MS * 3);   // tek seferlik takılmalara karşı bir kez daha
      try { cevap = await ilSorgula(al, il.plaka, il.ad, gun); }
      catch (e2) { (/kayıt yok/.test(e2.message) ? uyarilar : hatalar).push(`${il.ad}: ${e2.message}`); await uyku(BEKLE_MS); continue; }
    }
    // Yanıt gerçekten bu ile mi ait? (il adı "Sorgulama Bilgileri" bölümünde yazar)
    if (cevap.ilAdi !== il.ad.toLocaleUpperCase('tr')) {
      hatalar.push(`${il.ad}: yanıttaki il tutmuyor`); await uyku(BEKLE_MS); continue;
    }
    const ilceler = {};
    for (const k of cevap.satirlar) {
      if (!/onaylan/i.test(k.durum || '')) { uyarilar.push(`${il.ad}: onaylanmamış kayıt "${k.ad}" — atlandı`); continue; }
      const ilceAd = (k.ilce || '').toLocaleLowerCase('tr');
      const ilceSlug = ES_AD[`${il.slug}/${ilceAd}`] || il.ilceler.find(x => x.ad.toLocaleLowerCase('tr') === ilceAd)?.slug;
      if (!ilceSlug) { uyarilar.push(`${il.ad}: ilçe eşleşmedi "${k.ilce}" (${k.ad}) — atlandı`); continue; }
      const ad = adBicim(k.ad);
      const not = nobetSaati(k.bas, k.bit);
      (ilceler[ilceSlug] ??= []).push({
        ad: /eczane/i.test(ad) ? ad : ad + ' Eczanesi',
        adres: adBicim(k.adres || ''),
        ...(not ? { not } : {}),
        tel: telBicim(k.tel),
      });
    }
    if (!Object.keys(ilceler).length) hatalar.push(`${il.ad}: eczane bulunamadı`);
    else sonuc[il.slug] = { kaynak: KAYNAK, ilceler };
    await uyku(BEKLE_MS);
  }
  if (!Object.keys(sonuc).length) throw new Error('hiçbir ilin listesi alınamadı — ' + hatalar.slice(0, 5).join('; '));
  return { veri: sonuc, hatalar, uyarilar };
}
