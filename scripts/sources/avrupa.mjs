// Türk takımlarının Avrupa kupası maçları: UEFA'nın kendi maç verisi (uefa.com'un fikstür sayfalarını besleyen herkese açık uç).
// Yalnızca maç bilgisi (tarih, takımlar, skor) alınır; metin kopyalanmaz. Uydurma yok: yalnızca UEFA'nın döndürdüğü kayıtlar yazılır.
const UC = 'https://match.uefa.com/v5/matches';
const KUPALAR = [
  { id: 1, ad: 'Şampiyonlar Ligi', sayfa: 'https://www.uefa.com/uefachampionsleague/fixtures-results/' },
  { id: 14, ad: 'Avrupa Ligi', sayfa: 'https://www.uefa.com/uefaeuropaleague/fixtures-results/' },
  { id: 2019, ad: 'Konferans Ligi', sayfa: 'https://www.uefa.com/uefaconferenceleague/fixtures-results/' },
];
const TZ = 'Europe/Istanbul';
const gunTR = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const saatTR = d => new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
const ekle = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export async function avrupa({ bugun, userAgent, geriGun = 6 }) {
  const sonuclar = [], maclar = [], hatalar = [];
  for (const k of KUPALAR) {
    const u = `${UC}?competitionId=${k.id}&fromDate=${ekle(bugun, -geriGun - 1)}&toDate=${ekle(bugun, 1)}&order=ASC&offset=0&limit=200`;
    let j;
    try {
      const r = await fetch(u, { headers: { 'User-Agent': userAgent, Accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      j = await r.json();
      if (!Array.isArray(j)) throw new Error('beklenmeyen biçim');
    } catch (e) { hatalar.push(`${k.ad}: ${e.message}`); continue; }
    for (const m of j) {
      const ev = m.homeTeam, dep = m.awayTeam, t = new Date(m.kickOffTime?.dateTime);
      if (!ev || !dep || isNaN(t)) continue;
      if (ev.countryCode !== 'TUR' && dep.countryCode !== 'TUR') continue;
      const tarih = gunTR(t), kayit = { tarih, lig: k.ad, ev: ev.internationalName, deplasman: dep.internationalName, kaynak_url: k.sayfa };
      if (!kayit.ev || !kayit.deplasman) continue;
      const s = m.score?.total;
      if (m.status === 'FINISHED' && Number.isInteger(s?.home) && Number.isInteger(s?.away)) {
        if (tarih < ekle(bugun, -geriGun) || tarih > bugun) continue;
        const p = m.score?.penalty;
        sonuclar.push({ ...kayit, skor: `${s.home} – ${s.away}`, ...(Number.isInteger(p?.home) ? { not: `pen. ${p.home}-${p.away}` } : {}) });
      } else if (tarih === bugun && m.status !== 'FINISHED') {
        maclar.push({ ...kayit, saat: saatTR(t) });
      }
    }
  }
  if (hatalar.length === KUPALAR.length) throw new Error('UEFA verisi alınamadı: ' + hatalar.join('; '));
  sonuclar.sort((a, b) => b.tarih.localeCompare(a.tarih));
  return { veri: { kaynak: { ad: 'UEFA', url: 'https://www.uefa.com/' }, tarih: bugun, sonuclar, maclar }, hatalar };
}
