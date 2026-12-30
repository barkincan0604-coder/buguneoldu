// Nöbetçi eczaneler — e-Devlet'te kaydı olmayan iller için il eczacı odalarının KENDİ sayfaları.
// Her il, bağlı olduğu bölge eczacı odasının herkese açık "bugün nöbetçi eczaneler" sayfasından okunur.
// Bu sayfaların robots.txt'si nöbet sayfalarına izin verir; giriş, anahtar ya da tarayıcı taklidi yok,
// sitenin kendi tanıtıcı User-Agent'ı kullanılır.
// Kurallar (eczane.mjs ile aynı):
//  - Sayfada BUGÜNÜN tarihi yazmıyorsa o il o gün gösterilmez; tarih aralığı olan kartlarda başlangıç
//    tarihi bugün değilse kart atılır.
//  - İlçe yalnızca sayfada yazan adla eşlenir (belde adları için sabit, resmî bağlılık listesi);
//    eşleşmeyen kayıt atılır. Telefon uydurulmaz, geçersiz numara gösterilmez.
//  - Konya: oda sitesi adres ve telefonu tarayıcıya özel imzalı bir istekle yüklüyor; bu aşılmaz,
//    o yüzden Konya burada yok.

import { temiz, telBicim, adBicim } from './eczane.mjs';

const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const noktali = gun => gun.split('-').reverse().join('.');                  // 2026-12-13 → 13.12.2026
const uzun = gun => { const [y, a, g] = gun.split('-'); return `${+g} ${AYLAR[a - 1]} ${y}`; };
const kucuk = s => String(s ?? '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
const ilk = (s, re) => temiz(s.match(re)?.[1] ?? '');

async function sayfa(url, ua, opt = {}) {
  const r = await fetch(url, {
    method: opt.body ? 'POST' : 'GET', body: opt.body,
    headers: { 'User-Agent': ua, Accept: 'text/html', ...(opt.body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    redirect: 'follow', signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const cs = (r.headers.get('content-type') || '').match(/charset=([\w-]+)/i)?.[1]?.toLowerCase() || 'utf-8';
  const kod = /8859-9|1254/.test(cs) ? 'windows-1254' : 'utf-8';
  return new TextDecoder(kod).decode(await r.arrayBuffer());
}

// "13.12.2026 08:30 / 14.12.2026 08:30" → { bas: '13.12.2026', not: 'Nöbet: 08:30 – ertesi gün 08:30' }
function aralik(s) {
  const m = temiz(s).match(/(\d{2}\.\d{2}\.\d{4}) (\d{2}:\d{2})\s*[\/-]\s*(\d{2}\.\d{2}\.\d{4}) (\d{2}:\d{2})/);
  if (!m) return null;
  return { bas: m[1], not: `Nöbet: ${m[2]} – ${m[3] === m[1] ? '' : 'ertesi gün '}${m[4]}` };
}
const saat24 = s => /24 SAAT AÇIK/i.test(s) ? '24 saat açık' : '';

// Kart, kendi başlangıç tarihini taşıyorsa bugün olmalı; taşımıyorsa sayfa tarihine güvenilir.
function kartNotu(blok, gun) {
  const a = aralik(blok);
  if (a && a.bas !== noktali(gun)) return null;
  return a?.not || saat24(blok) || '';
}

// ---- Oda sayfaları -----------------------------------------------------------------------------
// Her fonksiyon { url, kayitlar:[{ilce, ad, adres, tel, not}] } döndürür; tarih tutmazsa hata atar.

const ODALAR = {
  // 12. Bölge Kayseri Eczacı Odası
  kayseri: { ad: 'Kayseri Eczacı Odası', url: 'https://www.kayserieo.org.tr/nobetci-eczaneler', async oku(ua, gun) {
    const h = await sayfa(this.url, ua);
    if (!h.includes(`${uzun(gun)} Bugün Nöbetçi Eczaneler`)) throw new Error('sayfada bugünün tarihi yok');
    return h.split('nobet-kart').slice(1).map(b => {
      const not = kartNotu(b, gun);
      return not === null ? null : {
        ad: ilk(b, /<h4 class="red border"><strong>([\s\S]*?)<\/strong>/),
        ilce: ilk(b, /fa-arrow-right main-color'><\/i>([^<]*)<br>/),
        adres: ilk(b, /fa-home main-color'><\/i>([\s\S]*?)<br>/),
        tel: b.match(/href="tel:([^"]+)"/)?.[1], not,
      };
    });
  } },

  // 11. Bölge Aydın Eczacı Odası (ilçe başlıkları altında kartlar)
  aydin: { ad: 'Aydın Eczacı Odası', url: 'https://www.aydineczaciodasi.org.tr/nobetci-eczaneler', async oku(ua, gun) {
    const h = await sayfa(this.url, ua);
    if (!h.includes(`${noktali(gun)} Bugün Nöbetçi Eczaneler`)) throw new Error('sayfada bugünün tarihi yok');
    const out = [];
    for (const bolum of h.split(/<h4 class="bottom-2"[^>]*><i class="icon-home s-20"><\/i>/).slice(1)) {
      const ilce = ilk(bolum, /^\s*<strong>([^<]*)<\/strong>/);
      for (const b of bolum.split('class="kirmizi"').slice(1)) out.push({
        ilce, ad: ilk(b, /<strong>([\s\S]*?)<\/strong>/),
        adres: ilk(b, /icon-home"><\/i>([\s\S]*?)<br>/),
        tel: ilk(b, /icon-phone"><\/i>([^<]*)<br>/), not: '',
      });
    }
    return out;
  } },

  // 3. Bölge Edirne Eczacı Odası — tarihli arama: her kart kendi tarihini yazar
  edirne: { ad: 'Edirne Eczacı Odası', url: 'https://www.edirneeo.org.tr/nobetci-eczaneler', async oku(ua, gun) {
    const h = await sayfa(this.url, ua, { body: new URLSearchParams({ tarih1: gun, tarih2: gun, ilce: '', gnr: 'ARA' }).toString() });
    return h.split('class="col-md-12 nobetci"').slice(1).map(b => {
      const m = b.match(/<h4 class="tred"><strong>([\s\S]*?) - (\d{2}\.\d{2}\.\d{4})<\/strong>/);
      if (!m || m[2] !== noktali(gun)) return null;
      return {
        ad: temiz(m[1]), ilce: ilk(b, /fa-arrow-right main-color"><\/i>([^<]*)<br>/),
        adres: ilk(b, /fa-home main-color'><\/i>([\s\S]*?)<br>/),
        tel: b.match(/href="tel:([^"]+)"/)?.[1], not: '',
      };
    });
  } },

  // 33. Bölge Burdur Eczacı Odası — tarihli arama: "13.12.2026 / ALBAYRAK ECZANESI"
  burdur: { ad: 'Burdur Eczacı Odası', url: 'https://www.burdureo.org.tr/nobetci-eczaneler', async oku(ua, gun) {
    const h = await sayfa(this.url, ua, { body: new URLSearchParams({ tarih1: noktali(gun), tarih2: noktali(gun), ilce: '' }).toString() });
    return h.split('icon-user-md').slice(1).map(b => {
      const m = b.match(/^"><\/i>\s*(\d{2}\.\d{2}\.\d{4}) \/ ([^<]*)<\/strong>/);
      if (!m || m[1] !== noktali(gun)) return null;
      return {
        ad: temiz(m[2]), ilce: ilk(b, /icon-hand-right"><\/i>([^<]*)<br>/),
        adres: ilk(b, /icon-home"><\/i>([\s\S]*?)<br>/),
        tel: b.match(/href="tel:([^"]+)"/)?.[1], not: '',
      };
    });
  } },

  // 22. Bölge Malatya Eczacı Odası (bölüm başlıkları: "MERKEZ", "ESKİ MALATYA")
  malatya: { ad: 'Malatya Eczacı Odası', url: 'https://www.malatyaeczaciodasi.org.tr/nobetci-eczaneler', async oku(ua, gun) {
    const h = await sayfa(this.url, ua);
    // Sayfa görünür tarih yazmıyor; sunucunun bugünü arama formunun varsayılan değeri olarak gelir.
    if (!h.includes(`value="${gun}"`)) throw new Error('sayfa bugünün tarihini sunmuyor');
    const out = [];
    for (const bolum of h.split('<h1 id="title" class="pagetitle main-color">').slice(1)) {
      const ilce = ilk(bolum, /^([^<]*?) NÖBETÇİ ECZANELER<\/h1>/);
      for (const b of bolum.split('<h4 class="red border">').slice(1)) out.push({
        ilce, ad: ilk(b, /<strong>([\s\S]*?)<\/strong>/),
        adres: ilk(b, /fa-home main-color"><\/i>([\s\S]*?)<br>/),
        tel: b.match(/href="tel:([^"]+)"/)?.[1], not: saat24(b),
      });
    }
    return out;
  } },

  // Trabzon Eczacı Odası (Artvin bu odaya bağlı) — kartlar tarih aralığı yazar
  artvin: { ad: 'Trabzon Eczacı Odası (Artvin)', url: 'https://www.trabzoneczaciodasi.org.tr/nobetci-eczaneler/8', async oku(ua, gun) {
    const h = await sayfa(this.url, ua);
    if (!/ARTVİN NÖBETÇİ ECZANELER/.test(h)) throw new Error('sayfa Artvin listesi değil');
    return h.split('class="post-image mgosterme"').slice(1).map(b => {
      const a = aralik(b);
      if (!a || a.bas !== noktali(gun)) return null;
      return {
        ilce: ilk(b, /category-travel">([^<]*)<\/a>/),
        ad: ilk(b, /<h2 class="red mgosterme"><strong>([\s\S]*?)<\/strong>/),
        adres: ilk(b, /fa-home"><\/i>([\s\S]*?)<br>/),
        tel: b.match(/href="tel:([^"]+)"/)?.[1], not: a.not,
      };
    });
  } },

  // Van-Bitlis-Hakkari Eczacı Odası — sayfadaki "Hakkari'de Bugün" bölümü
  hakkari: { ad: 'Van Bitlis Hakkari Eczacı Odası', url: 'https://www.vaneczaciodasi.org.tr/nobetci-eczaneler', async oku(ua, gun) {
    const h = await sayfa(this.url, ua);
    const bas = h.indexOf(`${uzun(gun)} Hakkari'de Bugün Nöbetçi Eczaneler`);
    if (bas < 0) throw new Error('sayfada bugünün Hakkari bölümü yok');
    const son = h.indexOf('<h3 class="main-color">', bas);
    const bolum = h.slice(bas, son < 0 ? undefined : son);
    return bolum.split('class="col-md-12 nobetci"').slice(1).map(b => ({
      ad: ilk(b, /<strong>([^<]*)<br>/), ilce: ilk(b, /<small>([^<]*)<\/small>/),
      adres: ilk(b, /fa-home main-color'><\/i>([\s\S]*?)<br>/),
      tel: b.match(/href="tel:([^"]+)"/)?.[1], not: '',
    }));
  } },

  // 44. Bölge Batman Eczacı Odası (Muş bu odaya bağlı)
  mus: { ad: 'Batman Eczacı Odası (Muş)', url: 'https://batmaneczaciodasi.org.tr/nobetci-eczaneler/49', async oku(ua, gun) {
    const h = await sayfa(this.url, ua);
    if (!h.includes(`${uzun(gun)} Muş Bugün Nöbetçi Eczaneler`)) throw new Error('sayfada bugünün tarihi yok');
    return h.split('class="col-md-12 nobetci"').slice(1).map(b => {
      const m = b.match(/<h4 class="tred"><strong>([\s\S]*?)<\/strong>\s*-\s*([^<]*)<\/h4>/);
      return m && {
        ad: temiz(m[1]), ilce: temiz(m[2]),
        adres: ilk(b, /fa-home main-color'><\/i>([\s\S]*?)<br>/),
        tel: b.match(/href="tel:([^"]+)"/)?.[1], not: '',
      };
    });
  } },

  // Eskişehir Eczacı Odası — "MERKEZ-ODUNPAZARI" gibi ilçe yazımı, kartlar tarih aralığı yazar
  eskisehir: { ad: 'Eskişehir Eczacı Odası', url: 'https://eskisehireo.org.tr/eskisehir-nobetci-eczaneler', async oku(ua, gun) {
    const h = await sayfa(this.url, ua);
    if (!h.includes(`${uzun(gun)} Eskişehir Bu Gece Nöbetçi Eczaneler`)) throw new Error('sayfada bugünün tarihi yok');
    return h.split('class="col-md-12 nobetci"').slice(1).map(b => {
      const m = b.match(/<h4 class="text-danger"><strong>([\s\S]*?)<\/strong>\s*-\s*([^<]*)<\/h4>/);
      const not = kartNotu(b, gun);
      return m && not !== null && {
        ad: temiz(m[1]), ilce: temiz(m[2]).replace(/^MERKEZ-/i, ''),
        adres: ilk(b, /fa-home'><\/i>([\s\S]*?)<br>/),
        tel: b.match(/href="tel:([^"]+)"/)?.[1], not,
      };
    });
  } },

  // Gaziantep Eczacı Odası (Kilis bu odaya bağlı) — tablo; her ilçe başlığının yazdırma bağlantısı tarihi taşır
  // baglanti: false → 28 Ara 2026'da oda sitesinin başlığında yabancı betik (gaziantepeo.site) görüldü; sayfa yalnızca
  // metin olarak okunur, ziyaretçi oraya yönlendirilmez. Site temizlenince kaldırılabilir. Gaziantep de bu yüzden buradan alınmıyor.
  kilis: { baglanti: false, ad: 'Gaziantep Eczacı Odası (Kilis)', url: 'https://www.gaziantepeo.org.tr/nobetci-eczaneler', async oku(ua, gun) {
    const h = await sayfa(this.url, ua);
    const out = [];
    for (const bolum of h.split('class="ilce-baslik">').slice(1)) {
      const bas = bolum.match(/^([^<]*?) NÖBETÇİ ECZANELER[\s\S]*?tarih=(\d{2}\.\d{2}\.\d{4})/);
      if (!bas || bas[2] !== noktali(gun)) continue;
      const ilce = temiz(bas[1]);
      if (!/^(KİLİS MERKEZ|MUSABEYLİ|ELBEYLİ|POLATELİ)$/.test(ilce)) continue;
      const govde = bolum.split('</table>')[0];
      for (const tr of govde.split('<tr>').slice(1)) {
        const td = [...tr.matchAll(/<td>([\s\S]*?)<\/td>/g)].map(m => m[1]);
        if (td.length < 2) continue;
        const [adresKismi] = td[1].split(/\/\s*<b>/);
        out.push({
          ilce: ilce.replace(/^KİLİS /, ''), ad: temiz(td[0]).replace(/\s*-\s*KİLİS$/i, ''),
          adres: temiz(adresKismi), tel: td[1].match(/Telefon\s*:\s*([\d ]+)/)?.[1], not: '',
        });
      }
    }
    if (!out.length) throw new Error('sayfada bugünün Kilis listesi yok');
    return out;
  } },
};

// Belde/bölge adı → bağlı olduğu ilçe (resmî idari bağlılık). Sayfada ilçe yerine belde yazan kayıtlar için.
const BELDE = {
  aydin: { merkez: ['efeler'], umurlu: ['efeler'], akbük: ['didim'], altınkum: ['didim'], güzelçamlı: ['kusadasi'],
    davutlar: ['kusadasi'], ortaklar: ['germencik'], atça: ['sultanhisar'], bağarası: ['soke'], akçaova: ['cine'],
    acarlar: ['incirliova'] },
  eskisehir: { 'mihalıcçık': ['mihaliccik'] },   // odanın yazımı
  // Malatya'da "Merkez" nöbeti iki merkez ilçeyi (Battalgazi, Yeşilyurt) birlikte kapsar.
  malatya: { merkez: ['battalgazi', 'yesilyurt'], 'eski malatya': ['battalgazi'] },
};
// Kayda eklenen açıklama: beldedeki nöbet ya da iki ilçeyi birlikte kapsayan merkez nöbeti
const BELDE_NOT = {
  aydin: Object.fromEntries(['umurlu', 'akbük', 'altınkum', 'güzelçamlı', 'davutlar', 'ortaklar', 'atça', 'bağarası', 'akçaova', 'acarlar']
    .map(b => [b, adBicim(b) + ' nöbeti'])),
  malatya: { merkez: 'Malatya merkez nöbeti' },
};

export const ODA_ILLERI = Object.keys(ODALAR);
// Ziyaretçiye gösterilecek oda sayfaları (Kayseri e-Devlet'ten de geliyor; bağlantısı kapalı odalar hariç)
export const ODA_SAYFASI = Object.fromEntries(Object.entries(ODALAR)
  .filter(([s, o]) => s !== 'kayseri' && o.baglanti !== false).map(([s, o]) => [s, { ad: o.ad, url: o.url }]));

export async function eczaneOda({ iller, gun, userAgent, sadece = ODA_ILLERI }) {
  const sonuc = {}, hatalar = [], uyarilar = [];
  for (const slug of sadece) {
    const oda = ODALAR[slug], il = iller.find(x => x.slug === slug);
    if (!oda || !il) continue;
    let kayitlar;
    try { kayitlar = (await oda.oku(userAgent, gun)).filter(Boolean); }
    catch (e) { hatalar.push(`${il.ad} (oda): ${e.message}`); continue; }
    const ilceler = {};
    for (const k of kayitlar) {
      if (!k.ad) continue;
      const ham = kucuk(k.ilce);
      let hedef = BELDE[slug]?.[ham];
      if (!hedef) { const x = il.ilceler.find(i => kucuk(i.ad) === ham); if (x) hedef = [x.slug]; }
      if (!hedef) { uyarilar.push(`${il.ad} (oda): ilçe eşleşmedi "${k.ilce}" (${k.ad}) — atlandı`); continue; }
      const ad = adBicim(k.ad.replace(/\s+/g, ' ').replace(/\bECZ\.?$/i, 'ECZANESİ').replace(/ECZANESI\b/g, 'ECZANESİ'));
      const notlar = [BELDE_NOT[slug]?.[ham], k.not].filter(Boolean).join(' · ');
      for (const h of hedef) (ilceler[h] ??= []).push({
        ad: /eczane/i.test(ad) ? ad : ad + ' Eczanesi',
        adres: adBicim(k.adres || ''),
        ...(notlar ? { not: notlar } : {}),
        tel: telBicim(k.tel || ''),
      });
    }
    if (!Object.keys(ilceler).length) hatalar.push(`${il.ad} (oda): eczane bulunamadı`);
    else sonuc[slug] = { kaynak: { ad: oda.ad, ...(oda.baglanti === false ? {} : { url: oda.url }) }, ilceler };
  }
  return { veri: sonuc, hatalar, uyarilar };
}
