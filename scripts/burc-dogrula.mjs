// data/burc.json'u yayından önce denetler. Hata varsa 1 koduyla çıkar ve dosya commit'lenmemelidir.
//   node scripts/burc-dogrula.mjs
import fs from 'node:fs';

const KEYS = ['koc', 'boga', 'ikizler', 'yengec', 'aslan', 'basak', 'terazi', 'akrep', 'yay', 'oglak', 'kova', 'balik'];
// Sağlık, para/yatırım ve kesin kehanet çağrışımı yapan ifadeler yasak
const YASAK = /doktor|hekim|ilaç|tedavi|teşhis|hastal|ameliyat|diyet|kilo ver|yatırım|borsa|hisse(?!t)|kripto|bitcoin|altın al|döviz|faiz|kredi|borç|kumar|bahis|piyango|loto|kesinlikle olacak|mutlaka olacak|ölüm|kaza(?!n)/;
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());

const hata = [];
let j;
try { j = JSON.parse(fs.readFileSync(new URL('../data/burc.json', import.meta.url), 'utf8')); }
catch (e) { console.error('burc.json geçerli JSON değil:', e.message); process.exit(1); }

if (j.tarih !== TODAY) hata.push(`tarih "${j.tarih}" bugün (${TODAY}) değil`);
if (typeof j.kaynak !== 'string' || !j.kaynak) hata.push('kaynak boş');
const y = j.yorumlar || {};
const fazla = Object.keys(y).filter(k => !KEYS.includes(k));
if (fazla.length) hata.push('bilinmeyen anahtar: ' + fazla.join(', '));
for (const k of KEYS) {
  const t = y[k];
  if (typeof t !== 'string' || !t.trim()) { hata.push(`${k}: yorum yok`); continue; }
  const cumle = t.split(/(?<=[.!?…])\s+/).filter(s => s.trim()).length;
  if (cumle < 2 || cumle > 3) hata.push(`${k}: ${cumle} cümle (2–3 olmalı)`);
  if (t.length < 60 || t.length > 360) hata.push(`${k}: ${t.length} karakter (60–360 olmalı)`);
  const m = t.toLocaleLowerCase('tr').match(YASAK);
  if (m) hata.push(`${k}: yasak ifade "${m[0]}"`);
}
const metinler = KEYS.map(k => y[k]).filter(Boolean);
if (new Set(metinler).size !== metinler.length) hata.push('aynı yorum birden fazla burçta');

if (hata.length) { console.error('burc.json REDDEDİLDİ:\n- ' + hata.join('\n- ')); process.exit(1); }
console.log('burc.json uygun: 12 burç, tarih ' + TODAY);
