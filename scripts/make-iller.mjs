// data/iller.json dosyasını üretir (tek seferlik; sitenin çalışması için gerekmez).
// Kaynak: github.com/ubeydeozdmr/turkiye-api — datasets/provinces.json ve districts.json (MIT lisansı).
// Kullanım: node scripts/make-iller.mjs <provinces.json ve districts.json'un bulunduğu klasör>
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('Klasör yolu verin.'); process.exit(1); }
const read = f => { const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); return Array.isArray(j) ? j : j.data; };
const provinces = read('provinces.json');
const districts = read('districts.json');
const tr = (a, b) => a.localeCompare(b, 'tr');

const out = provinces
  .map(p => ({
    plaka: p.id,
    ad: p.name,
    slug: p.slug,
    lat: +p.coordinates.latitude.toFixed(4),
    lon: +p.coordinates.longitude.toFixed(4),
    ilceler: districts.filter(d => d.provinceId === p.id).map(d => ({ ad: d.name, slug: d.slug })).sort((a, b) => tr(a.ad, b.ad)),
  }))
  .sort((a, b) => tr(a.ad, b.ad));

if (out.length !== 81) throw new Error('81 il bekleniyordu: ' + out.length);
const total = out.reduce((s, p) => s + p.ilceler.length, 0);
for (const p of out) {
  const seen = new Set();
  for (const d of p.ilceler) { if (seen.has(d.slug)) throw new Error('Yinelenen ilçe slug: ' + p.slug + '/' + d.slug); seen.add(d.slug); }
}
const file = {
  _kaynak: 'github.com/ubeydeozdmr/turkiye-api (MIT lisansı, telif © 2022-2026 Ubeyde Emir Özdemir). Lisans metni: data/iller-LISANS.txt',
  iller: out,
};
fs.writeFileSync(new URL('../data/iller.json', import.meta.url), JSON.stringify(file));
console.log(`81 il, ${total} ilçe yazıldı.`);
