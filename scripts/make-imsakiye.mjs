// data/imsakiye-{yıl}.json dosyasını üretir (yılda bir; önce data/takvim-{yıl}.json hazırlanır).
// 81 il merkezi, Ramazan'ın her günü; kaynak Aladhan aylık takvimi (Diyanet yöntemi).
// Kullanım: node scripts/make-imsakiye.mjs 2027
import fs from 'node:fs';
const yil = process.argv[2] || '2027';
const P = f => new URL('../data/' + f, import.meta.url);
const { ramazan } = JSON.parse(fs.readFileSync(P(`takvim-${yil}.json`), 'utf8'));
const { iller } = JSON.parse(fs.readFileSync(P('iller.json'), 'utf8'));
const gunler = []; for (let d = new Date(ramazan.bas + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= ramazan.son; d.setUTCDate(d.getUTCDate() + 1)) gunler.push(d.toISOString().slice(0, 10));
const aylar = [...new Set(gunler.map(g => g.slice(0, 7)))];
const out = {};
for (const il of iller) {
  const v = {};
  for (const a of aylar) {
    const [y, m] = a.split('-');
    for (let i = 0; ; i++) try {
      const r = await fetch(`https://api.aladhan.com/v1/calendar/${y}/${+m}?latitude=${il.lat}&longitude=${il.lon}&method=13&timezonestring=Europe/Istanbul`, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      for (const d of (await r.json()).data) v[d.date.gregorian.date.split('-').reverse().join('-')] = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map(k => d.timings[k].slice(0, 5));
      break;
    } catch (e) { if (i >= 4) throw e; await new Promise(r => setTimeout(r, 3000 * (i + 1))); }
    await new Promise(r => setTimeout(r, 200));
  }
  out[il.slug] = gunler.map(g => { const t = v[g]; if (!t || !t.every(x => /^\d\d:\d\d$/.test(x))) throw new Error(`${il.slug} ${g} eksik`); return t; });
}
fs.writeFileSync(P(`imsakiye-${yil}.json`), JSON.stringify({ kaynak: 'Aladhan (Diyanet yöntemi)', gunler, iller: out }));
console.log(Object.keys(out).length, 'il,', gunler.length, 'gün; Ankara ilk gün', out.ankara[0].join(' '), '· İstanbul', out.istanbul[0].join(' '));
