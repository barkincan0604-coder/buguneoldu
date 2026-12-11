// Türk takımlarının Avrupa kupası maçları: UEFA'nın kendi maç verisi (uefa.com'un fikstür sayfalarını besleyen herkese açık uç).
// Türk takımları ve büyük kulüpler. Yalnızca maç bilgisi (tarih, takımlar, skor) alınır; metin kopyalanmaz. Uydurma yok: yalnızca UEFA'nın döndürdüğü kayıtlar yazılır.
const UC = 'https://match.uefa.com/v5/matches';
// takip: o kupada öne alınan Türk takımları (UEFA'daki adlarıyla).
// kapsam: 'hepsi' = o kupanın bütün maçları, 'buyuk' = takip + büyük kulüpler, 'yalniz' = yalnızca takip edilen takım.
const KUPALAR = [
  { id: 1, ad: 'Şampiyonlar Ligi', takip: ['Fenerbahçe', 'Galatasaray'], kapsam: 'hepsi', sayfa: 'https://www.uefa.com/uefachampionsleague/fixtures-results/' },
  { id: 14, ad: 'Avrupa Ligi', takip: ['Beşiktaş'], kapsam: 'buyuk', sayfa: 'https://www.uefa.com/uefaeuropaleague/fixtures-results/' },
  { id: 2019, ad: 'Konferans Ligi', takip: ['Trabzonspor'], kapsam: 'yalniz', sayfa: 'https://www.uefa.com/uefaconferenceleague/fixtures-results/' },
];
// Gösterilen maçlar: takip edilen Türk takımları (KUPALAR.takip) + büyük Avrupa kulüpleri (UEFA'daki adlarıyla → sitede gösterilen ad)
const BUYUK = {
  'Real Madrid': 'Real Madrid', 'Barcelona': 'Barcelona', 'Atleti': 'Atlético Madrid', 'Bayern München': 'Bayern Münih',
  'B. Dortmund': 'Dortmund', 'Leverkusen': 'Leverkusen', 'Man City': 'Manchester City', 'Liverpool': 'Liverpool',
  'Arsenal': 'Arsenal', 'Chelsea': 'Chelsea', 'Man Utd': 'Manchester United', 'Tottenham': 'Tottenham', 'Paris': 'PSG',
  'Inter': 'Inter', 'Milan': 'Milan', 'Juventus': 'Juventus', 'Napoli': 'Napoli', 'Benfica': 'Benfica', 'Porto': 'Porto', 'Ajax': 'Ajax',
};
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
      const turk = k.takip.includes(ev.internationalName) || k.takip.includes(dep.internationalName);
      const buyuk = BUYUK[ev.internationalName] || BUYUK[dep.internationalName];
      if (!turk && (k.kapsam === 'yalniz' || (k.kapsam === 'buyuk' && !buyuk))) continue;
      const ad = x => BUYUK[x.internationalName] || x.internationalName;
      const tarih = gunTR(t), kayit = { tarih, lig: k.ad, ev: ad(ev), deplasman: ad(dep), ...(turk ? { turk: true } : {}), kaynak_url: k.sayfa };
      if (!kayit.ev || !kayit.deplasman) continue;
      const s = m.score?.total;
      if (m.status === 'FINISHED' && Number.isInteger(s?.home) && Number.isInteger(s?.away)) {
        if (tarih < ekle(bugun, -geriGun) || tarih >= bugun) continue;
        const p = m.score?.penalty;
        sonuclar.push({ ...kayit, skor: `${s.home} – ${s.away}`, ...(Number.isInteger(p?.home) ? { not: `pen. ${p.home}-${p.away}` } : {}) });
      }
      if (tarih === bugun) {
        const canli = m.status === 'LIVE', bitti = m.status === 'FINISHED';
        const skor = (canli || bitti) && Number.isInteger(s?.home) && Number.isInteger(s?.away) ? { skor: `${s.home} – ${s.away}` } : {};
        maclar.push({ ...kayit, saat: saatTR(t), ...skor, durum: canli ? 'canlı' : bitti ? 'bitti' : '' });
      }
    }
  }
  if (hatalar.length === KUPALAR.length) throw new Error('UEFA verisi alınamadı: ' + hatalar.join('; '));
  sonuclar.sort((a, b) => b.tarih.localeCompare(a.tarih) || (b.turk ? 1 : 0) - (a.turk ? 1 : 0));
  maclar.sort((a, b) => a.saat.localeCompare(b.saat));
  return { veri: { kaynak: { ad: 'UEFA', url: 'https://www.uefa.com/' }, tarih: bugun, sonuclar, maclar }, hatalar };
}
