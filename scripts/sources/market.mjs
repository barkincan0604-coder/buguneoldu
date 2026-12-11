// Market indirimleri: marketlerin kendi sayfaları (robots.txt genel botlara izin veriyor). Yalnızca ürün adı, gramaj ve fiyat alınır.
//  - BİM: "Aktüel Ürünler" — bugünün ya da en son başlamış aktüel gününün sekmesi (tarih sekmenin adından).
//  - ŞOK: "İndirimli Ürünler" — sayfada eski ve indirimli fiyatı yazan ürünlerden en çok indirimli olanlar (ŞOK tarih yazmıyor: "bugünkü fiyat").
// A101, Migros, CarrefourSA bot korumasıyla erişimi engelliyor; Hakmar Express indirimli fiyat göstermiyor → yok.
const AYLAR = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const ent = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const temiz = s => ent(s.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const buyukHarf = s => s.toLocaleLowerCase('tr').replace(/(^|[\s(/-])\p{L}/gu, c => c.toLocaleUpperCase('tr'));
const ekle = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fiyat = s => { const n = Number(String(s).replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };

async function oku(url, userAgent) {
  const r = await fetch(url, { headers: { 'User-Agent': userAgent, Accept: 'text/html' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}

// Temel ihtiyaç (gıda, temizlik, bebek) önce gösterilir
const TEMEL_ = /(ay[çc]i[çc]ek ya[ğg]|s[ıi]v[ıi] ya[ğg]|zeytinya[ğg]|zeytin\b|tereya[ğg]|margarin|peynir|ka[şs]ar|\bs[üu]t\b|s[üu]t[üu]\b|yo[ğg]urt|ayran|labne|yumurta|k[ıi]yma|\bet\b|dana|kuzu|tavuk|pili[çc]|sucuk|salam|sosis|f[üu]me|\bun\b|toz [şs]eker|k[üu]p [şs]eker|\b[çc]ay\b|kahve|makarna|pirin[çc]|bulgur|mercimek|nohut|fasulye|sal[çc]a|\bbal\b|re[çc]el|tahin|pekmez|helva|[çc]ikolata|bisk[üu]vi|gofret|cips|kuruyemi[şs]|f[ıi]nd[ıi]k|ceviz|deterjan|yumu[şs]at[ıi]c[ıi]|bula[şs][ıi]k (?:deterjan|tablet|kapsül)|tuvalet ka[ğg]|ka[ğg][ıi]t havlu|pe[çc]ete|[şs]ampuan|\bsabun\b|s[ıi]v[ıi] sabun\b|di[şs] macun|bebek bezi|maden suyu|i[çc]me suyu|meyve suyu|ekmek|konserve|ton bal|ket[çc]ap|mayonez|dondurma)/i;
const OLMAZ = /(kalıb|kalıp|fanus|kova|sabunluk|cilt|oyuncak|araba|toka|fırça|kalem|tencere|tava\b|bardak|tabak)/i;
const TEMEL = { test: x => { const k = x.toLocaleLowerCase('tr'); return TEMEL_.test(k) && !OLMAZ.test(k); } };
// Aynı ürünün çeşitlerini (ör. Omo Renkliler / Beyazlar) tek kez göster: marka + ilk kelime + fiyat
const tekil = l => { const g = new Set(); return l.filter(u => { const k = u.urun.toLocaleLowerCase('tr').split(' ').slice(0, 2).join(' ') + '|' + u.fiyat; return !g.has(k) && g.add(k); }); };
// Temel ürün azsa (2'den az) diğerleriyle tamamla
const sec = (l, adet) => { const t = l.filter(u => TEMEL.test(u.urun)); return (t.length >= 2 ? t : [...t, ...l.filter(u => !TEMEL.test(u.urun))]).slice(0, adet); };
const BIM = 'https://www.bim.com.tr/Categories/100/aktuel-urunler.aspx';
async function bim({ bugun, userAgent, adet }) {
  const ana = await oku(BIM, userAgent);
  const yil = +bugun.slice(0, 4);
  // Tek günlük aktüel sekmeleri: "11 Aralık Cuma" → anahtar
  const sekmeler = [...ana.matchAll(/href="\/categories\/100\/aktuel-urunler\.aspx\?(?:top=1&(?:amp;)?)?Bim_AktuelTarihKey=(\d+)"[^>]*>\s*<span class="text">\s*(\d{1,2}) (\p{L}+) \p{L}+\s*</giu)]
    .map(m => { const ay = AYLAR.indexOf(m[3].toLocaleLowerCase('tr')); return ay < 0 ? null : { key: m[1], tarih: `${yil}-${String(ay + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`, ad: `${+m[2]} ${m[3]}` }; })
    .filter(Boolean);
  // Yıl dönümü: Aralık'ta Ocak sekmesi gelecek yılındır
  for (const s of sekmeler) if (bugun.slice(5, 7) === '12' && s.tarih.slice(5, 7) === '01') s.tarih = (yil + 1) + s.tarih.slice(4);
  const gecmis = [...new Map(sekmeler.map(s => [s.key, s])).values()].filter(s => s.tarih <= bugun && s.tarih >= ekle(bugun, -6)).sort((a, b) => b.tarih.localeCompare(a.tarih));
  if (!gecmis.length) throw new Error('son 7 günde başlamış aktüel sekmesi yok');
  const toplam = [];
  for (const sec of gecmis.slice(0, 4)) {
    const url = `${BIM}?Bim_AktuelTarihKey=${sec.key}`;
    let h;
    try { h = await oku(url, userAgent); } catch { continue; }
    if (!new RegExp(`class="active subButton" href="[^"]*Bim_AktuelTarihKey=${sec.key}"`).test(h)) continue; // sekme doğrulanamadı
    for (const b of h.split(/<div class="product col-/).slice(1)) {
      const marka = temiz((b.match(/<h2 class="subTitle">([\s\S]*?)<\/h2>/) || [])[1] || '');
      const ad = temiz((b.match(/<h2 class="title">([\s\S]*?)<\/h2>/) || [])[1] || '');
      const gr = temiz((b.match(/<div class="gramajadet">([\s\S]*?)<\/div>/) || [])[1] || '').replace(/^•\s*/, '');
      const tl = (b.match(/class="text quantify">\s*([\d.]+),?\s*</) || [])[1], kr = (b.match(/<span class="number">\s*(\d{2})\s*</) || [])[1] || '00';
      const f = tl ? fiyat(`${tl},${kr}`) : null;
      if (!ad || !f) continue;
      toplam.push({
        market: 'BİM', urun: [buyukHarf(marka), buyukHarf(ad), gr].filter(Boolean).join(' ').replace(/\s+/g, ' '), fiyat: f,
        gun: (sec.tarih === bugun ? 'Bugün' : sec.ad) + ' aktüeli · stoklarla sınırlı',
        baslangic: sec.tarih, bitis: ekle(sec.tarih, 6), kaynak_url: url, temel: TEMEL.test(ad + ' ' + marka),
      });
    }
  }
  if (!toplam.length) throw new Error('aktüel ürün okunamadı');
  // Önce temel ürünler (en yeni günden), yoksa en yeni günün diğer ürünleri
  return sec(tekil(toplam), adet).map(({ temel, ...u }) => u);
}

const SOK = 'https://www.sokmarket.com.tr/indirimli-urunler-cms-pl1';
async function sok({ bugun, userAgent, adet }) {
  const h = await oku(SOK, userAgent);
  const gor = new Set();
  const urunler = h.split(/<a href="\//).slice(1).map(b => {
    const yol = (b.match(/^([a-z0-9-]+-p-\d+)"/) || [])[1];
    if (!yol || gor.has(yol)) return null;
    const kart = b.split(/<a href="\//)[0];
    const ad = temiz((kart.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || [])[1] || '');
    const eski = fiyat(temiz((kart.match(/data-testid="price">([\s\S]*?)<\/span><\/span>/) || [])[1] || ''));
    const yeni = fiyat(temiz((kart.match(/data-testid="discountedPrice">([\s\S]*?)<\/span><\/span>/) || [])[1] || ''));
    if (!ad || !eski || !yeni || yeni >= eski) return null;
    gor.add(yol);
    return { urun: ad, fiyat: yeni, eski_fiyat: eski, oran: 1 - yeni / eski, kaynak_url: 'https://www.sokmarket.com.tr/' + yol };
  }).filter(Boolean);
  if (!urunler.length) throw new Error('indirimli ürün okunamadı (sayfa yapısı değişmiş olabilir)');
  const uygun = urunler.filter(u => u.oran >= 0.2 && u.oran <= 0.8).sort((a, b) => b.oran - a.oran);
  return sec(tekil(uygun), adet)
    .map(({ oran, ...u }) => ({ market: 'ŞOK', ...u, gun: `%${Math.round(oran * 100)} indirim · bugünkü fiyat`, baslangic: bugun, bitis: bugun }));
}

export async function market({ bugun, userAgent, adet = 4 }) {
  const liste = [], hatalar = [], kaynaklar = [];
  for (const [ad, fn, url] of [['BİM', bim, BIM], ['ŞOK', sok, SOK]]) {
    try { const l = await fn({ bugun, userAgent, adet }); liste.push(...l); kaynaklar.push({ ad: ad === 'BİM' ? 'BİM Aktüel' : 'ŞOK İndirimli Ürünler', url }); }
    catch (e) { hatalar.push(`${ad}: ${e.message}`); }
  }
  if (!liste.length) throw new Error('hiçbir marketten ürün okunamadı: ' + hatalar.join('; '));
  return { veri: { tarih: bugun, liste, kaynaklar }, hatalar };
}
