// Nöbetçi eczaneler: il eczacı odalarının kendi sitelerinde herkese açık yayımladığı nöbet listeleri.
// Kurallar:
//  - Yalnızca robots.txt'si izin veren, erişim koruması (jeton, bilet vb.) OLMAYAN oda siteleri eklenir.
//  - Günde birkaç istek, sırayla; tanıtıcı User-Agent.
//  - Liste hiçbir zaman tahmin edilmez: tarih tutmazsa, eczane adı yoksa ya da ilçe eşleşmezse o kayıt atılır.
//    Bir odanın listesi okunamazsa o il(ler) o gün hiç gösterilmez (eski ya da eksik liste yerine hiç liste).
//
// Yeni bir oda eklemek: ODALAR'a { ad, url, iller, oku(gun, ua) } ekleyin. oku() şu biçimde dizi döndürür:
//   [{ il: 'ankara', ilce: 'Çankaya', ad: 'X ECZANESİ', adres: '...', not: '...', tel: '0312...' }]

const ODALAR = [
  {
    ad: 'Ankara Eczacı Odası',
    url: 'https://www.aeo.org.tr/nobetci-eczaneler',
    // Ankara Eczacı Odası Kırıkkale'nin nöbet listesini de yayımlar
    iller: ['ankara', 'kirikkale'],
    async oku(gun, ua) {
      const r = await fetch('https://www.aeo.org.tr/getPharmacies/' + gun, { headers: { 'User-Agent': ua, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (j.status !== 'success' || typeof j.html !== 'string') throw new Error('beklenmeyen yanıt');
      if (j.date !== gun) throw new Error(`tarih tutmuyor (${j.date} ≠ ${gun})`);
      return j.html.split('<div class="inline-box"').slice(1).map(b => {
        const ilce = temiz(b.match(/data-district="([^"]*)"/)?.[1]);
        const ad = temiz(b.match(/<h4>([\s\S]*?)<\/h4>/)?.[1]);
        const p = b.match(/<p>([\s\S]*?)<\/p>/)?.[1] || '';
        const tel = temiz(p.match(/<span>([\s\S]*?)<\/span>/)?.[1]);
        const [adres, not] = p.replace(/<span>[\s\S]*?<\/span>/, '').split(/<br\s*\/?>/i).map(temiz);
        const il = /^(kırıkkale|karakeçili|yahşihan|delice|keskin|bahşılı|balışeyh|çelebi|sulakyurt)$/i.test(ilce.toLocaleLowerCase('tr')) ? 'kirikkale' : 'ankara';
        return { il, ilce, ad, adres, not, tel };
      });
    },
  },
];

// İlçe adı → iller.json slug'ı. Yalnızca resmî eş adlar (tahmin değil).
const ES_AD = { 'ankara/kazan': 'kahramankazan', 'kirikkale/kırıkkale': 'merkez' };

const temiz = s => String(s ?? '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
const telBicim = t => {
  const d = String(t).replace(/\D/g, '').replace(/^90/, '');
  const n = d.length === 10 ? '0' + d : d;
  return /^0\d{10}$/.test(n) ? `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7, 9)} ${n.slice(9)}` : '';
};
const adBicim = s => s.toLocaleLowerCase('tr').replace(/(^|[\s\-(/])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('tr'));

export async function eczane({ iller, gun, userAgent }) {
  const sonuc = {}, hatalar = [], uyarilar = [];
  for (const oda of ODALAR) {
    let kayitlar;
    try { kayitlar = await oda.oku(gun, userAgent); }
    catch (e) { hatalar.push(`${oda.ad}: ${e.message}`); continue; }

    const ekle = {};
    for (const k of kayitlar) {
      const il = iller.find(x => x.slug === k.il);
      const ilceAd = k.ilce.toLocaleLowerCase('tr');
      const ilceSlug = ES_AD[`${k.il}/${ilceAd}`] || il?.ilceler.find(x => x.ad.toLocaleLowerCase('tr') === ilceAd)?.slug;
      if (!il || !ilceSlug) { uyarilar.push(`${oda.ad}: ilçe eşleşmedi "${k.ilce}" (${k.ad}) — atlandı`); continue; }
      if (!/eczane/i.test(k.ad.toLocaleLowerCase('tr'))) { uyarilar.push(`${oda.ad}: eczane adı değil "${k.ad}" — atlandı`); continue; }
      ((ekle[il.slug] ??= {})[ilceSlug] ??= []).push({
        ad: adBicim(k.ad),
        adres: k.adres || '',
        ...(k.not ? { not: k.not.replace(/^["(]+|[")]+$/g, '').trim() } : {}),
        tel: telBicim(k.tel),
      });
    }
    // Akla yatkınlık: bir il için hiç eczane çıkmadıysa liste bozulmuş olabilir → o ili gösterme
    for (const ilSlug of oda.iller) {
      const n = Object.values(ekle[ilSlug] || {}).flat().length;
      if (!n) { hatalar.push(`${oda.ad}: ${ilSlug} için eczane bulunamadı`); delete ekle[ilSlug]; continue; }
      sonuc[ilSlug] = { kaynak: { ad: oda.ad, url: oda.url }, ilceler: ekle[ilSlug] };
    }
  }
  if (!Object.keys(sonuc).length) throw new Error('hiçbir odanın listesi alınamadı — ' + hatalar.join('; '));
  return { veri: sonuc, hatalar, uyarilar };
}
