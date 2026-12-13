// Sitenin ana sayfasından uygulamanın web klasörünü (www/) üretir.
// Veri her açılışta https://buguneoldu.com/data/ altından okunur; ana sayfa koda gömülü gelir.
import fs from 'node:fs';
import path from 'node:path';

const KOK = path.resolve(import.meta.dirname, '..');
const WWW = path.resolve(import.meta.dirname, 'www');
const SITE = 'https://buguneoldu.com/';

fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(WWW, { recursive: true });

let html = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const degistir = (eski, yeni, ad) => {
  if (!html.includes(eski)) throw new Error(`index.html içinde bulunamadı: ${ad}`);
  html = html.replace(eski, yeni);
};
// Uygulamada site ziyaretçi sayımı yok (Cloudflare betiği çıkarılır)
html = html.replace(/<!-- Cloudflare Web Analytics[\s\S]*?<\/script>\n?/, '');
// Veri adresi ve uygulama işareti, sayfanın kendi betiklerinden önce
degistir('<head>\n', `<head>\n<script>window.BNO_BASE = ${JSON.stringify(SITE)}; window.BNO_APP = true;</script>\n`, '<head>');
// Site için olan manifest/ikon/önbağlantı etiketleri uygulamada gereksiz
html = html.replace(/<link rel="(manifest|icon|apple-touch-icon|canonical)"[^>]*>\n?/g, '');
// Uygulamanın adı: Bugünlük
degistir('<b class="disp">Bugün Ne Oldu</b>', '<b class="disp">Bugünlük</b>', 'marka adı');
html = html.replace(/<title>[^<]*<\/title>/, '<title>Bugünlük</title>');
// Göreli bağlantılar (logo, alt bilgi) siteye gitsin
degistir('<a class="brand" href="./">', `<a class="brand" href="${SITE}">`, 'logo bağlantısı');
// Capacitor çekirdeği ve uygulamaya özel davranışlar
degistir('</body>', '<script src="capacitor.js"></script>\n<script src="app.js"></script>\n</body>', '</body>');

fs.writeFileSync(path.join(WWW, 'index.html'), html);
fs.copyFileSync(path.join(import.meta.dirname, 'node_modules/@capacitor/core/dist/capacitor.js'), path.join(WWW, 'capacitor.js'));
fs.copyFileSync(path.join(import.meta.dirname, 'app.js'), path.join(WWW, 'app.js'));
for (const f of ['favicon.svg', 'icon-192.png']) fs.copyFileSync(path.join(KOK, f), path.join(WWW, f));
console.log('www/ hazır:', fs.readdirSync(WWW).join(', '));
