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
const haber = taze(T.gundem) ? (T.gundem.liste || []).filter(x => x?.baslik && url(x.link)).slice(0, 7) : [];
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
const mevsimlik = tarif.filter(t => String(t.mevsim).includes(ses) && !t.tur).sort((x, y) => x.mevsim.length - y.mevsim.length).slice(0, 14);

let h = fs.readFileSync(dosya, 'utf8');
const yer = (re, y, ad) => { if (!re.test(h)) throw new Error('index.html içinde bulunamadı: ' + ad); h = h.replace(re, () => y); };
yer(/<title>[^<]*<\/title>/, `<title>Bugün Ne Oldu, Bugün Ne Günü? ${tarih} ${gun}</title>`, 'başlık');
yer(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(`Bugün ${tarih} ${gun}.${para ? ` Bugün ${para}.` : ''} Günün haberleri, ${mac.length ? 'Süper Lig maçları, ' : ''}hava durumu, namaz vakitleri ve nöbetçi eczaneler tek sayfada.`)}">`, 'açıklama');
yer(/(<div class="disp day" id="day">)[^<]*/, `<div class="disp day" id="day">${gun}`, 'gün');
yer(/(<div class="disp date" id="date">)[^<]*/, `<div class="disp date" id="date">${tarih}`, 'tarih');
// Haber kartı düz HTML olarak da yazılır (satırın çizimi index.html'deki haberSatiri işlevidir); tarayıcı güncel veriyle yeniler
if (haber.length) {
  const haberSatiri = new Function(h.match(/\/\*HABER-BASI\*\/([\s\S]*?)\/\*HABER-SONU\*\//)[1] + 'return haberSatiri;')();
  const saat = z => { const d = new Date(z), o = { timeZone: 'Europe/Istanbul' }; return !z || isNaN(d) ? '' : (new Intl.DateTimeFormat('en-CA', o).format(d) === bugun ? '' : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', ...o }) + ' ') + d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', ...o }); };
  const goruldu = new Set();
  yer(/(id="c-news" aria-labelledby="h-news") hidden>/, 'id="c-news" aria-labelledby="h-news">', 'haber kartı');
  yer(/<div class="src" id="s-news"><\/div>/, `<div class="src" id="s-news">Kaynak: ${[...new Set(haber.map(x => esc(x.kaynak)))].join(' · ')} · Fotoğraflar temsilîdir: <a href="hakkinda.html#foto">Wikimedia Commons, künye</a></div>`, 'haber kaynağı');
  yer(/<div class="hlist" id="newsList"><\/div>/, `<div class="hlist" id="newsList">${haber.map(x => haberSatiri(x, saat(x.zaman), esc, goruldu)).join('')}</div>`, 'haber listesi');
}
// Kandil ve cuma günleri sayfanın en üstünde resimli mesaj: resim ve söz her hafta sırayla değişir (data/mesajlar.json)
const mesajGunu = kn && kalan(kn[0]) === 0 ? 'kandil-mesajlari' : hg === 5 ? 'cuma-mesajlari' : null;
h = h.replace(/(gorsel\/site\.(?:css|js)\?v=)1/g, `$1${bugun.replaceAll('-', '')}${new Date().getUTCHours()}`); // yeni sürüm eski önbelleğe takılmasın
if (mesajGunu) try {
  const M = JSON.parse(fs.readFileSync(new URL('../data/mesajlar.json', import.meta.url), 'utf8'))[mesajGunu], kandil = kn ? (/Kadir/.test(kn[1]) ? 'Kadir Geceniz' : `${kn[1]}niz`) : '';
  const hafta = Math.floor(D(bugun) / 6048e5), no = hafta % M.kartlar.length, resim = `gorsel/mesaj/${mesajGunu}-${no + 1}.jpg`;
  const duz = s => s.replace(/\s+/g, ' ').toLocaleLowerCase('tr'), ilkSatir = duz(M.kartlar[no].split('\n')[0]).replace(/[^\p{L} ]/gu, '');
  const sozler = M.gruplar[0][1].map(s => s.replaceAll('{kandil}', kandil)), sira = sozler.map((_, i) => sozler[(hafta + i) % sozler.length]);
  const soz = sira.find(s => ilkSatir === 'hayırlı cumalar' ? s.length > 40 : !duz(s).includes(ilkSatir)) || sira[0]; // resimdeki söz yanında yinelenmesin
  if (!fs.existsSync(new URL('../' + resim, import.meta.url))) throw new Error('resim yok: ' + resim);
  const adres = `https://buguneoldu.com/${mesajGunu}/`;
  yer(/<!--CUMA-->/, `<section class="card cuma" id="cuma" data-gun="${bugun}"><a href="${mesajGunu}/"><img src="${resim}" alt="${esc(M.kartlar[no].replace(/\n/g, ' '))}" width="1080" height="1080"></a>
<div><h2 class="lbl" style="margin:0">${mesajGunu[0] === 'c' ? 'Bugünün cuma mesajı' : `Bu akşam ${esc(kn[1])}`}</h2><p class="disp">${esc(soz)}</p>
<div class="cdug"><button type="button" class="yesil" id="cumaResim" hidden>Resmi gönder</button><a class="yesil" id="cumaWa" href="https://wa.me/?text=${encodeURIComponent(soz + ' ' + adres)}" target="_blank" rel="noopener">WhatsApp'tan gönder</a><a href="${mesajGunu}/">Bütün ${mesajGunu[0] === 'c' ? 'cuma' : 'kandil'} mesajları</a></div></div></section>
<script>
(function () {
  const k = document.getElementById('cuma'), b = document.getElementById('cumaResim'), yol = '${resim}';
  if (new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Istanbul'}).format(new Date()) !== k.dataset.gun) { k.hidden = true; return; } // gün geçtiyse gösterme
  if (!navigator.canShare || !navigator.canShare({files: [new File([''], 'cuma.jpg', {type: 'image/jpeg'})]})) return;
  b.hidden = false; document.getElementById('cumaWa').hidden = true;
  b.onclick = async () => { try { const r = await fetch(yol); if (!r.ok) throw 0; await navigator.share({files: [new File([await r.blob()], 'cuma.jpg', {type: 'image/jpeg'})], text: ${JSON.stringify(soz + ' ' + adres).replace(/</g, '\\u003c')}}); } catch (e) { if (e?.name !== 'AbortError') location.href = yol; } };
})();
</script>`, 'cuma yeri');
} catch (e) { console.log('::warning::Cuma mesajı kartı yazılamadı: ' + e.message); }
// Haberlerin altındaki kutu: gün bilgisi ve günün bağlantıları, küçük görselli kartlarla (gorsel/kucuk)
const kartlar = [...kutlama.map(([u, ad]) => [u, ad, u]), ['bugun-ne-gunu', 'Bugün günlerden ne?', 'gun'], ['ramazana-kac-gun-kaldi', 'Ramazana kaç gün kaldı?', 'kacgun'], ['2027-takvimi', '2027 takvimi (PDF)', 'takvim']];
yer(/<!--OZET-->/, `<section class="card ozet"><h2 class="lbl" style="margin:0">Bugün ne oldu? ${tarih} ${gun}</h2>
<p>${bugunNe}</p>
<div class="gk">${kartlar.map(([u, ad, g]) => `<a href="${u}/"><img src="gorsel/kucuk/${g}.jpg" alt="" width="480" height="252" loading="lazy"><b>${esc(ad)}</b></a>`).join('')}</div>
${para || mac.length || th ? `<p class="ek">${para ? `Bugün ${para}. ` : ''}${mac.length ? `Süper Lig'de bugün: ${mac.map(m => `${esc(m.ev)} – ${esc(m.deplasman)}${m.saat ? ` (${esc(m.saat)})` : ''}`).join(', ')}. ` : ''}${th ? `Tarihte bugün, ${esc(th.yil)}: ${esc(th.metin)}` : ''}</p>` : ''}</section>`, 'özet yeri');
let foto = {}; try { foto = JSON.parse(fs.readFileSync(new URL('../data/tarif-foto.json', import.meta.url), 'utf8')); } catch {}
const yeniler = tarif.filter(t => t.tur && foto[t.slug]?.kucuk && String(t.mevsim).includes(ses)), tatli = [0, 1, 2, 3].map(i => yeniler[(yilGunu * 4 + i) % yeniler.length]).filter((t, i, l) => t && l.indexOf(t) === i); // her gün değişen dört tarif: tatlı, hamur işi, meze…
const fotolu = mevsimlik.filter(t => foto[t.slug]?.kucuk), fotosuz = mevsimlik.filter(t => !foto[t.slug]?.kucuk);
yer(/<!--TARIF-->/, mevsimlik.length ? `<section class="card ozet"><h2 class="lbl" style="margin:0">Bu mevsimin yemekleri</h2>
<div class="gk">${tatli.map(t => `<a href="yemek-tarifleri/${t.slug}/"><img src="${foto[t.slug].kucuk}" alt="" width="400" height="300" loading="lazy"><b>${esc(t.ad)} tarifi</b></a>`).join('')}${fotolu.map(t => `<a href="yemek-tarifleri/${t.slug}/"><img src="${foto[t.slug].kucuk}" alt="" width="400" height="300" loading="lazy"><b>${esc(t.ad)} tarifi</b></a>`).join('')}</div>
<p>${fotosuz.map(t => `<a href="yemek-tarifleri/${t.slug}/">${esc(t.ad)} tarifi</a> · `).join('')}<a href="yemek-tarifleri/"><b>Tüm tarifler</b></a></p></section>` : '', 'tarif yeri');
fs.writeFileSync(dosya, h);
console.log(`Ana sayfa özeti yazıldı: ${tarih}, ${haber.length} haber, ${mac.length} maç.`);
