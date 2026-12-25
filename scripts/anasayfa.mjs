// Yayınlanacak ana sayfaya (_site/index.html) günün tarihini ve kısa özetini düz HTML olarak yazar.
// Ana sayfanın kartları tarayıcıda çizilir; bu özet, arama motorlarının günün içeriğini doğrudan okuması içindir.
// Kullanım: node scripts/anasayfa.mjs _site/index.html   (kaynak index.html değişmez)
import fs from 'node:fs';
const dosya = process.argv[2];
const T = JSON.parse(fs.readFileSync(new URL('../data/today.json', import.meta.url), 'utf8'));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const url = u => /^https:\/\//.test(u || '') ? esc(u) : '';
const bugun = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
const b = o => new Date(bugun + 'T12:00:00Z').toLocaleDateString('tr-TR', { ...o, timeZone: 'UTC' });
const gun = b({ weekday: 'long' }), tarih = b({ day: 'numeric', month: 'long', year: 'numeric' });
const tl = (n, k) => n.toLocaleString('tr-TR', { minimumFractionDigits: k, maximumFractionDigits: k }) + ' ₺';
const taze = s => s?.alindi && Date.now() - new Date(s.alindi) < 24 * 36e5;
const kur = k => taze(T.doviz) ? T.doviz.kurlar?.find(x => x.kod === k)?.deger : null, gram = taze(T.altin) ? T.altin.satirlar?.find(x => x.kod === 'gram-altin')?.deger : null;
const para = [kur('USD') && `dolar ${tl(kur('USD'), 2)}`, kur('EUR') && `euro ${tl(kur('EUR'), 2)}`, gram && `gram altın ${tl(gram, 0)}`].filter(Boolean).join(', ');
const haber = taze(T.gundem) ? (T.gundem.liste || []).filter(x => x?.baslik && url(x.link)).slice(0, 5) : [];
const mac = T.superlig?.tarih === bugun ? (T.superlig.maclar || []).filter(m => m.tarih === bugun) : [];
const th = T.tarihte?.tarih === bugun ? T.tarihte : null;

// Yaklaşan kutlama: yılbaşına 14, kandile 5 gün kala ve her perşembe-cuma mesaj sayfasına bağlantı
const kalan = t => Math.round((new Date(t) - new Date(bugun)) / 864e5), yb = `${+bugun.slice(0, 4) + 1}-01-01`;
let dini = []; try { dini = JSON.parse(fs.readFileSync(new URL('../data/takvim-2027.json', import.meta.url), 'utf8')).dini; } catch {}
const kn = dini.find(x => /Kandili|Kadir Gecesi/.test(x[1]) && kalan(x[0]) >= 0 && kalan(x[0]) <= 5), hg = new Date(bugun + 'T12:00:00Z').getUTCDay();
const kutlama = [(kalan(yb) <= 14 || bugun.endsWith('-01-01')) && ['yilbasi-mesajlari', `${kalan(yb) <= 14 ? yb.slice(0, 4) : bugun.slice(0, 4)} yılbaşı mesajları`], kn && ['kandil-mesajlari', `${kn[1]} mesajları`], (hg === 4 || hg === 5) && ['cuma-mesajlari', 'Cuma mesajları']].filter(Boolean);

// "Bugün ne?" cevabı: gün, hicri tarih, yılın günü ve sıradaki özel gün
const D = t => new Date(t + 'T12:00:00Z'), yilGunu = Math.round((D(bugun) - D(bugun.slice(0, 4) + '-01-01')) / 864e5) + 1;
const hicri = new Intl.DateTimeFormat('tr-TR-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(D(bugun)).replace(/ ?\b(Hicri|AH)\b ?/i, '').trim().replace(/^0/, '');
const ozel = [...dini.filter(x => !/[234]\. gün/.test(x[1])), [yb, 'Yılbaşı']].filter(x => x[0] >= bugun).sort((x, y) => x[0].localeCompare(y[0]))[0];
const bugunNe = `Bugün günlerden <b>${gun}</b>, ${tarih}. Hicri takvime göre ${hicri}, yılın ${yilGunu}. günü. ${kalan(ozel[0]) ? `Sıradaki özel gün: ${esc(ozel[1])}, ${kalan(ozel[0])} gün kaldı.` : `Bugün ${esc(ozel[1])}.`}`;
// Mevsimin tarifleri: ana sayfadan tek tek tarif sayfalarına bağlantı
let tarif = []; try { tarif = JSON.parse(fs.readFileSync(new URL('../data/tarifler.json', import.meta.url), 'utf8')).tarifler; } catch {}
const ay = +bugun.slice(5, 7), ses = ay === 12 || ay <= 2 ? 'k' : ay <= 5 ? 'i' : ay <= 8 ? 'y' : 's';
const mevsimlik = tarif.filter(t => String(t.mevsim).includes(ses)).sort((x, y) => x.mevsim.length - y.mevsim.length).slice(0, 14);

let h = fs.readFileSync(dosya, 'utf8');
const yer = (re, y, ad) => { if (!re.test(h)) throw new Error('index.html içinde bulunamadı: ' + ad); h = h.replace(re, () => y); };
yer(/<title>[^<]*<\/title>/, `<title>Bugün Ne Oldu, Bugün Ne Günü? ${tarih} ${gun}</title>`, 'başlık');
yer(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(`Bugün ${tarih} ${gun}.${para ? ` Bugün ${para}.` : ''} Günün haberleri, ${mac.length ? 'Süper Lig maçları, ' : ''}hava durumu, namaz vakitleri ve nöbetçi eczaneler tek sayfada.`)}">`, 'açıklama');
yer(/(<div class="disp day" id="day">)[^<]*/, `<div class="disp day" id="day">${gun}`, 'gün');
yer(/(<div class="disp date" id="date">)[^<]*/, `<div class="disp date" id="date">${tarih}`, 'tarih');
yer(/<!--OZET-->/, `<section class="card ozet"><h2 class="lbl" style="margin:0">Bugün ne oldu? ${tarih} ${gun}</h2>
<p>${bugunNe}</p>
${haber.length ? `<ul>${haber.map(x => `<li><a href="${url(x.link)}" target="_blank" rel="noopener">${esc(x.baslik)}</a></li>`).join('')}</ul>` : ''}
${para ? `<p>Bugün ${para}.</p>` : ''}${mac.length ? `<p>Süper Lig'de bugün: ${mac.map(m => `${esc(m.ev)} – ${esc(m.deplasman)}${m.saat ? ` (${esc(m.saat)})` : ''}`).join(', ')}.</p>` : ''}${th ? `<p>Tarihte bugün, ${esc(th.yil)}: ${esc(th.metin)}</p>` : ''}
<p>${kutlama.map(([u, a]) => `<a href="${u}/"><b>${esc(a)}</b></a> · `).join('')}<a href="bugun-ne-gunu/">Bugün günlerden ne, hangi özel güne kaç gün var?</a> · <a href="ramazana-kac-gun-kaldi/">Ramazana kaç gün kaldı?</a> · <a href="2027-takvimi/">2027 takvimi (PDF)</a></p>
<div class="src">Haber başlıkları: ${esc(T.gundem?.kaynak?.ad)}</div></section>${mevsimlik.length ? `
<section class="card ozet"><h2 class="lbl" style="margin:0">Bu mevsimin yemekleri</h2><p style="line-height:2">${mevsimlik.map(t => `<a href="yemek-tarifleri/${t.slug}/">${esc(t.ad)} tarifi</a>`).join(' · ')} · <a href="yemek-tarifleri/"><b>Tüm tarifler</b></a></p></section>` : ''}`, 'özet yeri');
fs.writeFileSync(dosya, h);
console.log(`Ana sayfa özeti yazıldı: ${tarih}, ${haber.length} haber, ${mac.length} maç.`);
