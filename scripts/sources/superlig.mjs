// Süper Lig: TFF'nin "Haftanın Maçları" modülü (tff.org, robots.txt kısıtı yok). Yalnızca tarih, saat, takım ve skor alınır.
// Dünün biten maçları + bugünün maçları (skor girildiyse skoruyla). Uydurma yok: yalnızca sayfada yazanlar.
const SAYFA = 'https://www.tff.org/Default.aspx?pageID=198';
// TFF resmî adlarının kısa, bilinen halleri (kulüp numarasına göre). Listede olmayan kulüp: adı sadeleştirilerek yazılır.
const KISA = {
  3604: 'Galatasaray', 3592: 'Fenerbahçe', 3590: 'Beşiktaş', 3596: 'Trabzonspor', 3665: 'Başakşehir', 3597: 'Samsunspor',
  3688: 'Göztepe', 39: 'Kasımpaşa', 3631: 'Rizespor', 3600: 'Konyaspor', 51: 'Alanyaspor', 3672: 'Gaziantep FK',
  3678: 'Amedspor', 3199: 'Çorum FK', 3606: 'Gençlerbirliği', 3610: 'Eyüpspor', 132: 'Kocaelispor', 4123: 'Erzurumspor',
};
const sade = ad => ad.replace(/\s+(A\.Ş\.|FUTBOL KULÜBÜ|FK|SPORTİF FAALİYETLER)\b/gu, '').trim()
  .toLocaleLowerCase('tr').replace(/(^|\s)\p{L}/gu, c => c.toLocaleUpperCase('tr'));
const temiz = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

async function oku(url, userAgent) {
  const r = await fetch(url, { headers: { 'User-Agent': userAgent, Accept: 'text/html' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return new TextDecoder('windows-1254').decode(await r.arrayBuffer());
}

function ayikla(html) {
  const i = html.indexOf('dtlHaftaninMaclari');
  if (i < 0) throw new Error('Haftanın maçları bölümü bulunamadı (sayfa değişmiş olabilir)');
  const hafta = +(html.match(/class="aspNetDisabled TRcolor"><span class="wrap"><span class="innerWrap">(\d+)\.Hafta/) || [])[1] || null;
  const maclar = [];
  for (const blok of html.slice(i).split('class="haftaninMaclariTr"').slice(1)) {
    const al = re => (blok.match(re) || [])[1];
    const t = al(/_lblTarih">\s*(\d{1,2}\.\d{1,2}\.\d{4})/), saat = al(/_lblSaat">\s*(\d{1,2}:\d{2})/);
    const evId = al(/haftaninMaclariEv[\s\S]*?kul[uü]pI[dD]=(\d+)/), depId = al(/haftaninMaclariDeplasman[\s\S]*?kul[uü]pI[dD]=(\d+)/);
    const evAd = al(/_Label4">([^<]+)</), depAd = al(/_Label1">([^<]+)</);
    const g1 = al(/_Label5">\s*(\d{1,2})\s*</), g2 = al(/_Label6">\s*(\d{1,2})\s*</), macId = al(/macId=(\d+)/);
    if (!t || !evAd || !depAd) continue;
    const [g, a, y] = t.split('.');
    maclar.push({
      tarih: `${y}-${a.padStart(2, '0')}-${g.padStart(2, '0')}`, saat: saat || '',
      ev: KISA[evId] || sade(temiz(evAd)), deplasman: KISA[depId] || sade(temiz(depAd)),
      ...(g1 !== undefined && g2 !== undefined ? { skor: `${g1} – ${g2}` } : {}),
      kaynak_url: macId ? `https://www.tff.org/Default.aspx?pageID=29&macId=${macId}` : SAYFA,
    });
  }
  if (!maclar.length) throw new Error('maç satırı okunamadı');
  return { hafta, maclar };
}

export async function superlig({ bugun, dun, userAgent }) {
  const simdi = ayikla(await oku(SAYFA, userAgent));
  let tum = simdi.maclar;
  // Dünün maçları önceki haftadaysa (hafta yeni başladıysa) onu da oku
  if (!tum.some(m => m.tarih <= dun) && simdi.hafta > 1) {
    try { tum = [...ayikla(await oku(`${SAYFA}&hafta=${simdi.hafta - 1}`, userAgent)).maclar, ...tum]; } catch { /* önceki hafta okunamazsa yalnızca bu hafta */ }
  }
  const sirala = (a, b) => (a.tarih + a.saat).localeCompare(b.tarih + b.saat);
  return {
    kaynak: { ad: 'TFF', url: SAYFA }, tarih: bugun, hafta: simdi.hafta,
    sonuclar: tum.filter(m => m.tarih === dun && m.skor).sort(sirala),
    maclar: tum.filter(m => m.tarih === bugun).sort(sirala),
  };
}
