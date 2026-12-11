// Bu akşam TV'de: kanalların kendi yayın akışı sayfaları (hepsinin robots.txt'si izin veriyor).
// Yalnızca saat, yayın adı ve türü alınır. Her kanalda bugünün tarihi sayfadan doğrulanır; doğrulanamazsa kanal atlanır (uydurma yok).
// NOW TV robots.txt ile otomatik erişimi yasakladığı için yok.
const TZ = 'Europe/Istanbul';
const AYLAR = ['OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];
const ent = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const temiz = s => ent(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const metin = h => ent(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '|')).replace(/\s+/g, ' ').replace(/(\|\s*)+/g, '|');
const saatTR = d => new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
const gunTR = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const hhmm = s => { const m = String(s).match(/(\d{1,2})\s*[:.]\s*(\d{2})/); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; };

// Yayın adındaki "/ Yeni Bölüm", "/ Yabancı Sinema" gibi ekleri ayırır
function ayir(ad) {
  let not = '', tur = '';
  const p = ad.split(/\s+\/\s+/);
  for (const ek of p.slice(1)) {
    if (/yeni bölüm|^yeni$/i.test(ek)) not = 'Yeni bölüm';
    else if (/tekrar/i.test(ek)) not = 'Tekrar';
    else if (/sinema|film/i.test(ek)) tur = 'Film';
    else if (/canlı/i.test(ek)) not = 'Canlı';
  }
  return { ad: p[0].trim(), not, tur };
}

const KANALLAR = [
  {
    kanal: 'TRT 1', url: 'https://www.trt1.com.tr/yayin-akisi',
    // Sayfadaki program verisi: title + starttime (Türkiye saati, "Z" ekiyle yazılmış)
    oku(h, bugun) {
      const diziler = new Set([...h.matchAll(/"title":\s*"([^"]+)",\s*"url":\s*"\/?diziler\//g)].map(m => m[1]));
      return [...h.matchAll(/"title":"([^"]{1,80})"[^{}]{0,1500}?"starttime":"(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})[^"]*"[^{}]{0,300}?(?:"isRepeat":(true|false))?/g)]
        .filter(m => m[2] === bugun)
        .map(m => ({ saat: m[3], ad: m[1], tur: diziler.has(m[1]) ? 'Dizi' : '', not: m[4] === 'true' ? 'Tekrar' : '' }));
    },
  },
  {
    kanal: 'ATV', url: 'https://www.atv.com.tr/yayin-akisi',
    oku(h, bugun) {
      const [y, a, g] = bugun.split('-');
      if (!new RegExp(`class="[^"]*\\bactive"[^>]*>\\s*<a[^>]*changeStreamDay\\('${g}\\.${a}\\.${y}`).test(h)) throw new Error('bugünün sekmesi seçili değil');
      return h.split(/<div class="item\b/).slice(1).map(b => {
        const saat = hhmm(temiz((b.match(/<span class="time[^"]*">([\s\S]*?)<\/span>/) || [])[1] || ''));
        const ad = temiz((b.match(/<h3>([\s\S]*?)<\/h3>/) || b.match(/alt="([^"]+)"/) || [])[1] || '');
        return saat && ad ? { saat, ...ayir(ad) } : null;
      }).filter(Boolean);
    },
  },
  {
    kanal: 'Show TV', url: 'https://www.showtv.com.tr/yayin-akisi',
    oku(h, bugun) {
      const [, a, g] = bugun.split('-');
      const aktif = h.match(/class="[^"]*active-button[^"]*">\s*<span[^>]*>[^<]*<\/span>\s*<span[^>]*>\s*(\d{1,2}) ([A-ZÇĞİÖŞÜ]+)\s*</);
      if (!aktif || +aktif[1] !== +g || aktif[2] !== AYLAR[+a - 1]) throw new Error('bugünün sekmesi doğrulanamadı');
      const n = ((new Date(bugun + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1; // Pazartesi = 1
      const p = h.split(new RegExp(`<div id="broadcast-day-${n}"[^>]*>`))[1];
      if (!p) throw new Error('günün paneli yok');
      const t = metin(p.split(/<div id="broadcast-day-\d+"/)[0]);
      const tur = ad => { const m = h.match(new RegExp(`title="${ad.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" href="/(dizi|programlar)/`)); return m ? (m[1] === 'dizi' ? 'Dizi' : 'Program') : ''; };
      return [...t.matchAll(/\|(?:(Tekrar[^|]*|Yeni Bölüm|Yeni|Canlı)\|)?(\d{2}:\d{2})\|([^|]+)/g)]
        .map(m => ({ saat: m[2], ad: m[3].trim(), tur: tur(m[3].trim()), not: /tekrar/i.test(m[1] || '') ? 'Tekrar' : /yeni/i.test(m[1] || '') ? 'Yeni bölüm' : '' }));
    },
  },
  {
    kanal: 'Star TV', url: 'https://www.startv.com.tr/yayin-akisi',
    // Sayfadaki program verisi: startTime gerçek UTC zamanı, category, tag
    oku(h, bugun) {
      const s = h.replace(/\\"/g, '"');
      const TUR = { TvSeries: 'Dizi', Movie: 'Film', News: 'Haber', Entertainment: 'Eğlence', Program: 'Program', Competition: 'Yarışma', Sports: 'Spor', Documentary: 'Belgesel' };
      const gor = new Set();
      return [...s.matchAll(/"startTime":"([^"]+)","endTime":"[^"]+","duration":\d+,"title":"([^"]+)"(?:,"description":"(?:[^"\\]|\\.)*")?,"category":"([^"]*)","tag":(?:"([^"]*)"|null)/g)]
        .map(m => ({ d: new Date(m[1]), ad: m[2], cat: m[3], tag: m[4] }))
        .filter(x => !isNaN(x.d) && gunTR(x.d) === bugun && !gor.has(x.d.getTime()) && gor.add(x.d.getTime()))
        .map(x => ({ saat: saatTR(x.d), ad: x.ad, tur: TUR[x.cat] || '', not: /repeat/i.test(x.tag) ? 'Tekrar' : /new/i.test(x.tag) ? 'Yeni bölüm' : '' }));
    },
  },
  {
    kanal: 'Kanal D', url: 'https://www.kanald.com.tr/yayin-akisi',
    oku(h, bugun) {
      return h.split(/<div class="card accordion-card/).slice(1).map(b => {
        const d = b.match(/<time datetime="(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})"/), ad = b.match(/alt="([^"]+)"/);
        return d && ad && d[1] === bugun ? { saat: d[2], ...ayir(ent(ad[1])) } : null;
      }).filter(Boolean);
    },
  },
  {
    kanal: 'TV8', url: 'https://www.tv8.com.tr/yayin-akisi', adres: g => `https://www.tv8.com.tr/yayin-akisi?tarih=${g}`,
    oku(h) {
      if (!/now-pill-btn active[^>]*>\s*[^<]*\(BUGÜN\)/.test(h)) throw new Error('bugünün sekmesi seçili değil');
      const t = metin(h.slice(h.indexOf('(BUGÜN)')));
      const son = t.indexOf("TÜRKİYE'NİN EĞLENCE");
      return [...(son > 0 ? t.slice(0, son) : t).matchAll(/\|(\d{2})\.(\d{2}) \|([^|]+?) ?\|(?:YAYINDA\|)?(Yarışma|Dizi|Program|Film|Haber|Spor|Belgesel|Eğlence)(?=\|)/g)]
        .map(m => { const x = ayir(m[3]); return { saat: `${m[1]}:${m[2]}`, ad: x.ad, tur: x.tur || m[4], not: x.not }; });
    },
  },
];

// Ana kuşak: 20:00–21:30 arası başlayan ilk yayın; yoksa 19:30–22:00 arası, haber dışı ilk yayın
function anaKusak(l) {
  const dk = s => +s.slice(0, 2) * 60 + +s.slice(3);
  const s = l.filter(x => x.saat && x.ad && !/haber|iddiaların aksine/i.test(x.ad)).sort((a, b) => dk(a.saat) - dk(b.saat));
  return s.find(x => dk(x.saat) >= 1200 && dk(x.saat) <= 1290) || s.find(x => dk(x.saat) >= 1170 && dk(x.saat) <= 1320) || null;
}

export async function tv({ bugun, userAgent }) {
  const liste = [], hatalar = [];
  for (const k of KANALLAR) {
    const adres = k.adres ? k.adres(bugun) : k.url;
    try {
      const r = await fetch(adres, { headers: { 'User-Agent': userAgent, Accept: 'text/html' }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const p = anaKusak(k.oku(await r.text(), bugun));
      if (!p) throw new Error('bu akşamın ana kuşak yayını bulunamadı');
      liste.push({ kanal: k.kanal, saat: p.saat, ad: p.ad, tur: p.tur || '', ...(p.not ? { not: p.not } : {}), kaynak_url: adres });
    } catch (e) { hatalar.push(`${k.kanal}: ${e.message}`); }
  }
  if (!liste.length) throw new Error('hiçbir kanal okunamadı: ' + hatalar.join('; '));
  return { veri: { kaynak: { ad: 'kanalların yayın akışları', url: '' }, tarih: bugun, liste }, hatalar };
}
