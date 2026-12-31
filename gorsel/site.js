// Bütün sayfalarda ortak: site içi arama, telefonda alt menü, tarif sayfası yardımcıları.
// Arama dizini (gorsel/arama.json) yalnızca arama açılınca indirilir; aranan sözcük hiçbir yere gönderilmez.
(() => {
  const yol = location.pathname, svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const BUYUTEC = svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sade = s => s.toLocaleLowerCase('tr').replace(/[çğıöşüâîû]/g, c => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' }[c])).replace(/[^a-z0-9 ]/g, ' ').replace(/ +/g, ' ').trim();

  // ---- arama ----
  let pen, dizin, liste = [], secili = -1;
  const ONERI = [['Nöbetçi eczaneler', '/nobetci-eczane/'], ['Dolar ve altın', '/doviz-altin/'], ['Bugün ne pişirsem?', '/yemek-tarifleri/'], ['Cuma mesajları', '/cuma-mesajlari/'], ['Ramazana kaç gün kaldı?', '/ramazana-kac-gun-kaldi/'], ['2027 takvimi', '/2027-takvimi/']];
  const satir = ([ad, u, tur]) => `<a href="${esc(u)}"><span>${esc(ad)}</span>${tur ? `<small>${esc(tur)}</small>` : ''}</a>`;
  const BOLUM = [['nobetci-eczane', 'nöbetçi eczaneler', 'eczane nobetci'], ['hava-durumu', 'hava durumu', 'hava durumu sicaklik'], ['namaz-vakitleri', 'namaz vakitleri', 'namaz ezan vakti vakitleri'], ['akaryakit', 'akaryakıt fiyatları', 'akaryakit benzin motorin mazot lpg yakit fiyat fiyatlari'], ['ramazan-imsakiyesi', 'imsakiye 2027', 'imsakiye iftar sahur ramazan']];
  function ara(q) {
    const k = sade(q).split(' ').filter(Boolean); if (!k.length || !dizin) return [];
    const son = [], ekle = (p, x) => son.push([p, x]);
    for (const [ad, u, tur, ek] of dizin.sayfalar) { const m = sade(ad + ' ' + (ek || '')); if (k.every(w => m.includes(w))) ekle((m.startsWith(k.join(' ')) ? 0 : 2) + ad.length / 100, [ad, u, tur]); }
    for (const [ad, slug] of dizin.iller) { const s = sade(ad), yer = k.filter(w => s.startsWith(w)), kalan = k.filter(w => !s.startsWith(w)); if (!yer.length) continue;
      for (const [i, [b, a, anahtar]] of BOLUM.entries()) if (kalan.every(w => anahtar.includes(w))) ekle((kalan.length ? 0 : 1) + (s === yer[0] ? 0 : 1) + i / 10, [`${ad} ${a}`, `/${b}/${slug}/`, 'İl']); }
    for (const [ad, slug, il] of dizin.ilceler) { const s = sade(ad), yer = k.filter(w => s.startsWith(w)), kalan = k.filter(w => !s.startsWith(w)); if (!yer.length || yer[0].length < 3) continue;
      const [ilAd, ilSlug] = dizin.iller[il]; if (kalan.every(w => ('eczane nobetci ' + sade(ilAd)).includes(w))) ekle(1.5 + (s === yer[0] ? 0 : 1), [`${ad} nöbetçi eczaneler`, `/nobetci-eczane/${ilSlug}/${slug}.html`, ilAd]); }
    return son.sort((a, b) => a[0] - b[0]).slice(0, 14).map(x => x[1]);
  }
  function ciz() {
    const q = pen.querySelector('input').value, kutu = pen.querySelector('.arason'); secili = -1;
    if (!q.trim()) { kutu.innerHTML = '<b class="g">Çok bakılanlar</b>' + ONERI.map(satir).join(''); return; }
    if (!dizin) { kutu.innerHTML = '<p>Hazırlanıyor…</p>'; return; }
    liste = ara(q); kutu.innerHTML = liste.length ? liste.map(satir).join('') : '<p>Sonuç bulunamadı. İl, ilçe ya da yemek adı yazmayı deneyin.</p>';
  }
  function ac() {
    if (!pen) {
      pen = document.createElement('dialog'); pen.className = 'arapen'; pen.setAttribute('aria-label', 'Sitede ara');
      pen.innerHTML = '<form><input type="search" placeholder="İl, ilçe, tarif, takvim…" aria-label="Sitede ara" autocomplete="off" enterkeyhint="search"><button type="button">Kapat</button></form><div class="arason"></div>';
      document.body.append(pen);
      const g = pen.querySelector('input'); g.addEventListener('input', ciz);
      pen.querySelector('button').onclick = () => pen.close();
      pen.addEventListener('click', e => { if (e.target === pen) pen.close(); });
      pen.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const a = pen.querySelectorAll('.arason a'); (a[Math.max(secili, 0)])?.click(); });
      g.addEventListener('keydown', e => { if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); const a = [...pen.querySelectorAll('.arason a')]; if (!a.length) return; secili = (secili + (e.key === 'ArrowDown' ? 1 : -1) + a.length) % a.length; a.forEach((x, i) => x.classList.toggle('sec', i === secili)); a[secili].scrollIntoView({ block: 'nearest' }); });
      fetch('/gorsel/arama.json').then(r => r.json()).then(j => { dizin = j; ciz(); }).catch(() => { dizin = { sayfalar: ONERI, iller: [], ilceler: [] }; ciz(); });
    }
    pen.querySelector('input').value = ''; ciz(); pen.showModal(); pen.querySelector('input').focus();
  }
  document.querySelectorAll('.araclik').forEach(b => b.addEventListener('click', ac));
  addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !pen?.open) { e.preventDefault(); ac(); } });

  // ---- telefonda alt menü ----
  const alt = document.createElement('nav'); alt.className = 'altmenu'; alt.setAttribute('aria-label', 'Hızlı menü');
  alt.innerHTML = [['/', 'Ana sayfa', '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>'], ['/nobetci-eczane/', 'Eczane', '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>'], ['/doviz-altin/', 'Para', '<path d="M4 18 10 12l4 4 6-8M15 8h5v5"/>'], ['/yemek-tarifleri/', 'Tarifler', '<path d="M5 3v7a3 3 0 0 0 6 0V3M8 3v18M18 21V3c-3 1-4 5-4 9h4"/>']]
    .map(([u, a, d]) => `<a href="${u}"${(u === '/' ? yol === '/' || yol === '/index.html' : yol.startsWith(u)) ? ' aria-current="page"' : ''}>${svg(d)}${a}</a>`).join('') + `<button type="button">${BUYUTEC}Ara</button>`;
  alt.querySelector('button').onclick = ac; document.body.append(alt);

  // ---- tarif sayfası: ekran açık kalsın, alışveriş listesi ----
  const ekran = document.getElementById('ekran');
  if (ekran && 'wakeLock' in navigator) {
    let kilit = null; ekran.hidden = false;
    const yaz = () => { ekran.setAttribute('aria-pressed', !!kilit); ekran.textContent = kilit ? 'Ekran açık kalıyor ✓' : 'Ekran kapanmasın'; };
    const al = async () => { try { kilit = await navigator.wakeLock.request('screen'); } catch { kilit = null; } yaz(); };
    let istenen = false; ekran.onclick = async () => { istenen = !istenen; if (istenen) await al(); else { await kilit?.release(); kilit = null; yaz(); } };
    document.addEventListener('visibilitychange', () => { if (istenen && document.visibilityState === 'visible') al(); }); yaz();
  }
  const alis = document.getElementById('alisveris');
  if (alis) alis.addEventListener('click', () => { // işaretlenenler evde var sayılır, listeye girmez
    const m = [...document.querySelectorAll('.mlz li')].filter(l => !l.querySelector('input').checked).map(l => '• ' + l.innerText.trim());
    alis.href = 'https://wa.me/?text=' + encodeURIComponent(`${alis.dataset.ad} için alışveriş listesi:\n${m.join('\n')}\n\n${location.origin + location.pathname}`);
  });

  // ---- tarif listesi: ada ve malzemeye göre süzme, rastgele seçim ----
  const suz = document.getElementById('tarifAra');
  if (suz) {
    const k = [...document.querySelectorAll('.tarif[data-m]')], bos = document.getElementById('tarifYok');
    suz.addEventListener('input', () => { const w = sade(suz.value).split(' ').filter(Boolean); let n = 0;
      k.forEach(x => { const m = sade(x.dataset.m + ' ' + x.innerText), v = w.every(y => m.includes(y)); x.hidden = !v; x.style.display = v ? '' : 'none'; n += v; });
      document.querySelectorAll('.tkat').forEach(s => s.hidden = ![...s.querySelectorAll('.tarif')].some(x => !x.hidden)); bos.hidden = n > 0; });
    document.getElementById('tarifSec').onclick = () => { const v = k.filter(x => !x.hidden); if (v.length) location.href = v[Math.floor(Math.random() * v.length)].href; };
  }
})();
