// Akaryakıt: EPDK'nın kamuya açık SOAP servisleri (anahtar gerekmez).
//   Benzin/motorin: bildirimPetrolAkaryakitFiyatlari, sorgu 72, parametre il trafik kodu
//                   (İstanbul: 341 Anadolu + 342 Avrupa). Firma bazında fiyat değişiklik kayıtları döner.
//   Otogaz (LPG):   bildirimLPGTarife, sorgu 54, parametreler [GG/AA/YYYY, il kodu]. O günkü firma tarifeleri.
// Bir ildeki "fiyat" = o tarihte geçerli firma fiyatlarının ORTANCASI (aykırı birkaç küçük firma sonucu bozmaz).
// Bir il hata verirse o ilin önceki verisi korunur; hiçbir il alınamazsa hata fırlatılır.

const HOST = 'https://lisansws.epdk.gov.tr/services/';
const YAKIT = { benzin: 'Kurşunsuz Benzin 95 Oktan', motorin: 'Motorin' };
const AKTIF_GUN = 45; // son kaydı bundan eski olan firma artık fiyat bildirmiyor sayılır

const zarf = (no, ps) => `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:gen="http://genel.service.ws.epvys.g222.tubitak.gov.tr/"><soapenv:Header/><soapenv:Body><gen:genelSorgu><sorguNo>${no}</sorguNo>${ps.map(p => `<parametreler>${p}</parametreler>`).join('')}</gen:genelSorgu></soapenv:Body></soapenv:Envelope>`;

async function soap(servis, no, ps, userAgent) {
  let son;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(HOST + servis, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml;charset=UTF-8', SOAPAction: '"genelSorgu"', 'User-Agent': userAgent },
        body: zarf(no, ps),
        signal: AbortSignal.timeout(90000),
      });
      const t = await r.text();
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    } catch (e) { son = e; await new Promise(r => setTimeout(r, 3000 * (i + 1))); }
  }
  throw new Error(`EPDK ${servis} ${ps.join(',')}: ${son?.message}`);
}

const ortanca = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r2 = x => Math.round(x * 100) / 100;
const gunFark = (a, b) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5);
const ggaa = iso => iso.split('-').reverse().join('/');

// EPDK servisi her firmanın yalnızca SON fiyat kaydını döndürür (geçmiş yok). Bu yüzden:
//  - bugünkü fiyat = firmaların geçerli son fiyatlarının ortancası (en yeni kayda göre 45 günden eski firmalar hariç)
//  - "dünle fark" = bugünkü ortanca − bir önceki günün bizde saklanan değeri ('baz')
function petrolOrtanca(kayitlar, yakit, gun) {
  const sonFiyat = new Map(); // firma → {tarih, fiyat}
  for (const k of kayitlar) {
    if (k.YakitTipi !== yakit || k.tarih > gun) continue;
    const f = sonFiyat.get(k.FirmaMarkasi);
    if (!f || k.tarih > f.tarih) sonFiyat.set(k.FirmaMarkasi, { tarih: k.tarih, fiyat: k.fiyat });
  }
  const hepsi = [...sonFiyat.values()];
  const enYeni = hepsi.map(f => f.tarih).sort().pop();
  const aktif = hepsi.filter(f => gunFark(enYeni, f.tarih) <= AKTIF_GUN).map(f => f.fiyat);
  return aktif.length >= 3 ? ortanca(aktif) : null;
}

async function petrol(kod, ua) {
  const t = await soap('bildirimPetrolAkaryakitFiyatlari.bildirimPetrolAkaryakitFiyatlariHttpSoap11Endpoint', 72, [kod], ua);
  return [...t.matchAll(/<PetrolPiyasasiIllereGoreAkaryakitFiyatlari>([\s\S]*?)<\/PetrolPiyasasiIllereGoreAkaryakitFiyatlari>/g)]
    .map(m => Object.fromEntries([...m[1].matchAll(/<(\w+)>([^<]*)<\/\1>/g)].map(x => [x[1], x[2]])))
    .map(k => ({ ...k, tarih: String(k.Tarih).slice(0, 10), fiyat: parseFloat(k.Fiyat) }))
    .filter(k => /^\d{4}-\d\d-\d\d$/.test(k.tarih) && k.fiyat > 0);
}

async function otogaz(kod, gun, ua) {
  const t = await soap('bildirimLPGTarife', 54, [ggaa(gun), kod], ua);
  const f = [...t.matchAll(/<Row>\s*<c1>Otogaz<\/c1>\s*<c2>[^<]*<\/c2>\s*<c3>([^<]*)<\/c3>/g)].map(m => parseFloat(m[1])).filter(x => x > 0);
  return f.length >= 3 ? ortanca(f) : null;
}

async function pool(items, n, fn) {
  const res = new Array(items.length); let k = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (k < items.length) { const i = k++; try { res[i] = { ok: true, v: await fn(items[i]) }; } catch (e) { res[i] = { ok: false, e }; } }
  }));
  return res;
}

// iller: data/iller.json'daki liste; onceki: today.json'daki eski akaryakit bölümü
export async function akaryakit({ iller, bugun, dun, onceki, userAgent }) {
  const eski = onceki?.iller || {};
  const sonuc = await pool(iller, 4, async il => {
    const kodlar = il.plaka === 34 ? ['341', '342'] : [String(il.plaka)];
    const kayit = (await Promise.all(kodlar.map(k => petrol(k, userAgent)))).flat();
    const lpg = await otogaz(kodlar[kodlar.length - 1], bugun, userAgent);
    const lpgDun = lpg == null ? null : await otogaz(kodlar[kodlar.length - 1], dun, userAgent);
    // Kıyas tabanı: saklanan değer önceki bir güne aitse o değer; bugün ikinci kez çalışıyorsak onun tabanı
    const o = eski[il.slug];
    const baz = o && o.tarih < bugun ? { benzin: o.benzin, motorin: o.motorin } : (o?.baz || {});
    const v = {}, dg = {}, yeniBaz = {};
    for (const [ad, yakit] of Object.entries(YAKIT)) {
      const b = petrolOrtanca(kayit, yakit, bugun);
      if (b == null) continue;
      v[ad] = r2(b);
      if (typeof baz[ad] === 'number') { yeniBaz[ad] = baz[ad]; dg[ad] = r2(v[ad] - baz[ad]); }
    }
    if (lpg != null) { v.lpg = r2(lpg); if (lpgDun != null) dg.lpg = r2(lpg - lpgDun); }
    if (!Object.keys(v).length) throw new Error(il.slug + ': fiyat yok');
    const sonTarih = kayit.map(k => k.tarih).filter(t => t <= bugun).sort().pop() || null;
    return { ...v, degisim: dg, tarih: bugun, son_degisiklik: sonTarih, baz: yeniBaz };
  });

  const byIl = {}, hatalar = [];
  iller.forEach((il, i) => {
    if (sonuc[i].ok) byIl[il.slug] = sonuc[i].v;
    else { hatalar.push(`${il.slug}: ${sonuc[i].e?.message}`); if (eski[il.slug]) byIl[il.slug] = eski[il.slug]; }
  });
  if (hatalar.length === iller.length) throw new Error('EPDK: hiçbir il alınamadı — ' + hatalar[0]);
  return {
    veri: {
      kaynak: { ad: 'EPDK', url: 'https://www.epdk.gov.tr/', not: 'firma fiyatlarının ortancası' },
      tarih: bugun,
      iller: byIl,
    },
    hatalar,
  };
}
