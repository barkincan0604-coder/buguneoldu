// Bugünlük (Bugün Ne Oldu uygulaması) — uygulamaya özel davranışlar (yalnızca app/ içindeki derlemede yüklenir).
// - Bağlantılar uygulama içi tarayıcıda (siteye) açılır
// - Konumdan en yakın il merkezi (konum cihazdan çıkmaz)
// - Namaz vakti bildirimleri: seçili ilin 30 günlük vakitleri Aladhan'dan (Diyanet yöntemi) alınır, telefonda kurulur
// - Paylaş, çevrimdışı uyarısı, uygulamaya dönünce yenileme
(function () {
  'use strict';
  const C = window.Capacitor;
  const yerel = !!(C && C.isNativePlatform && C.isNativePlatform());
  const eklenti = ad => (yerel ? C.registerPlugin(ad) : null);
  const Browser = eklenti('Browser'), Geo = eklenti('Geolocation'), Share = eklenti('Share');
  const LN = eklenti('LocalNotifications'), App = eklenti('App'), StatusBar = eklenti('StatusBar');
  const SITE = window.BNO_BASE || 'https://buguneoldu.com/';
  const $ = id => document.getElementById(id);
  const VAKIT = ['İmsak', 'Güneş', 'Öğle', 'İkindi', 'Akşam', 'Yatsı'];
  const ALADHAN = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
  const oku = (k, v) => { try { const x = localStorage.getItem(k); return x == null ? v : JSON.parse(x); } catch (e) { return v; } };
  const yaz = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  document.documentElement.classList.add('app');

  // ---------- görünüm ----------
  const st = document.createElement('style');
  st.textContent = `
.app .illist{display:none}
.app footer{padding-bottom:28px}
.abtn{min-height:44px;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:600 15px 'Hanken Grotesk',sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.abtn.ana{background:var(--accent);border-color:var(--accent);color:#fff}
.atoast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:var(--ink);color:var(--bg);padding:10px 16px;border-radius:12px;font-size:14px;z-index:99;max-width:90vw;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.25)}
.acevrim{background:var(--flBg);color:var(--fl);border-radius:12px;padding:10px 14px;font-size:14px;margin:12px 0 0}
.bild{border-top:1px solid var(--soft);margin-top:12px;padding-top:12px;display:flex;flex-direction:column;gap:10px}
.bild .satir{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.bild .vk{display:flex;flex-wrap:wrap;gap:8px}
.bild .vk label{display:inline-flex;align-items:center;gap:6px;background:var(--chip);border-radius:999px;padding:8px 12px;font-size:14px;cursor:pointer}
.bild .not{font-size:13px;color:var(--mute);margin:0}
.bild[hidden]{display:none}`;
  document.head.appendChild(st);

  let toastT;
  function toast(m) {
    let t = document.querySelector('.atoast');
    if (!t) { t = document.createElement('div'); t.className = 'atoast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3500);
  }

  // ---------- bağlantılar: siteye / dış adreslere uygulama içi tarayıcıyla ----------
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const h = a.getAttribute('href');
    if (!h || h.startsWith('#') || h.startsWith('javascript:')) return;
    if (/^(tel|mailto|sms|geo):/i.test(h)) return; // telefonun kendi uygulaması açar
    e.preventDefault();
    const url = new URL(h, SITE).href;
    if (Browser) Browser.open({ url, toolbarColor: '#0E1B2C' }).catch(() => { location.href = url; });
    else window.open(url, '_blank', 'noopener');
  }, true);

  // ---------- üst çubuk: konum ve paylaş ----------
  const araclar = document.querySelector('.tools');
  if (araclar) {
    const konumBtn = document.createElement('button');
    konumBtn.type = 'button'; konumBtn.className = 'abtn'; konumBtn.textContent = 'Konumumu kullan';
    konumBtn.setAttribute('aria-label', 'Konumuma en yakın ili seç');
    konumBtn.onclick = konumdanIl;
    const paylasBtn = document.createElement('button');
    paylasBtn.type = 'button'; paylasBtn.className = 'abtn'; paylasBtn.textContent = 'Paylaş';
    paylasBtn.onclick = paylas;
    araclar.append(konumBtn, paylasBtn);
  }

  function mesafe(a, b, c, d) { // km, iki koordinat arası
    const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(x));
  }
  async function konumdanIl() {
    const iller = (window.BNO_ILLER || []).filter(x => typeof x.lat === 'number' && typeof x.lon === 'number');
    if (!iller.length) return toast('İl listesi henüz yüklenmedi.');
    try {
      let p;
      if (Geo) {
        const izin = await Geo.requestPermissions({ permissions: ['coarseLocation'] });
        if (izin.coarseLocation !== 'granted' && izin.location !== 'granted') return toast('Konum izni verilmedi. İli listeden seçebilirsin.');
        p = await Geo.getCurrentPosition({ enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
      } else {
        p = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 15000, maximumAge: 600000 }));
      }
      const { latitude: la, longitude: lo } = p.coords;
      const en = iller.map(il => ({ il, km: mesafe(la, lo, il.lat, il.lon) })).sort((x, y) => x.km - y.km)[0];
      const sel = $('city');
      if (sel.value !== en.il.slug) { sel.value = en.il.slug; sel.dispatchEvent(new Event('change')); }
      toast(`Konumuna en yakın il merkezi: ${en.il.ad}. Yanlışsa listeden değiştirebilirsin.`);
    } catch (e) {
      toast('Konum alınamadı. Konum servisini açıp tekrar dene ya da ili listeden seç.');
    }
  }

  async function paylas() {
    const il = (window.BNO_ILLER || []).find(x => x.slug === $('city').value);
    const metin = `Bugün ${il ? il.ad + ' için ' : ''}döviz, hava, namaz vakitleri ve nöbetçi eczaneler tek sayfada:`;
    try {
      if (Share) await Share.share({ title: 'Bugünlük', text: metin, url: SITE, dialogTitle: 'Paylaş' });
      else if (navigator.share) await navigator.share({ title: 'Bugünlük', text: metin, url: SITE });
    } catch (e) { /* kullanıcı vazgeçti */ }
  }

  // ---------- çevrimdışı uyarısı ----------
  function cevrimdisiUyari() {
    if (!window.BNO_CEVRIMDISI || document.querySelector('.acevrim')) return;
    const d = document.createElement('div');
    d.className = 'acevrim';
    d.textContent = 'İnternet bağlantısı yok: en son kaydedilen bilgiler gösteriliyor. Süresi geçmiş bilgiler gizlenir.';
    const top = document.querySelector('header.top');
    if (top) top.after(d);
  }

  // ---------- namaz vakti bildirimleri ----------
  const AYAR_ANAHTAR = 'bno-bildirim';
  const varsayilan = { acik: false, vakitler: [0, 2, 3, 4, 5], once: 0 };
  const ayar = () => Object.assign({}, varsayilan, oku(AYAR_ANAHTAR, {}));

  function bildirimKarti() {
    const kart = $('c-pray');
    if (!kart || $('bildAc')) return;
    const a = ayar();
    const kutu = document.createElement('div');
    kutu.innerHTML = `
<div class="bild" id="bildOzet"><div class="satir"><span id="bildDurum" style="font-size:15px;font-weight:600"></span><button type="button" class="abtn" id="bildAc">Bildirim ayarları</button></div></div>
<div class="bild" id="bildPanel" hidden>
  <div class="vk" role="group" aria-label="Bildirim gelecek vakitler">${VAKIT.map((v, k) => `<label><input type="checkbox" value="${k}"${a.vakitler.includes(k) ? ' checked' : ''}> ${v}</label>`).join('')}</div>
  <div class="satir"><label for="bildOnce" style="font-size:14px">Ne zaman?</label>
    <select id="bildOnce">${[0, 5, 10, 15, 30, 45].map(m => `<option value="${m}"${a.once === m ? ' selected' : ''}>${m ? m + ' dk önce' : 'Vakit girince'}</option>`).join('')}</select></div>
  <div class="satir"><button type="button" class="abtn ana" id="bildKaydet">Bildirimleri aç</button><button type="button" class="abtn" id="bildKapat">Bildirimleri kapat</button></div>
  <p class="not">Vakitler seçili il merkezi için Diyanet yöntemiyle hesaplanır (Aladhan) ve 30 gün için telefonda kurulur; uygulamayı arada bir açman yeterli. Konumun hiçbir yere gönderilmez.</p>
</div>`;
    const src = kart.querySelector('.src');
    kart.insertBefore(kutu, src);
    $('bildAc').onclick = () => { $('bildPanel').hidden = !$('bildPanel').hidden; };
    $('bildKaydet').onclick = async () => {
      const vakitler = [...$('bildPanel').querySelectorAll('input:checked')].map(i => +i.value);
      if (!vakitler.length) return toast('En az bir vakit seç.');
      yaz(AYAR_ANAHTAR, { acik: true, vakitler, once: +$('bildOnce').value });
      $('bildPanel').hidden = true;
      await planla(true);
    };
    $('bildKapat').onclick = async () => {
      yaz(AYAR_ANAHTAR, Object.assign(ayar(), { acik: false }));
      $('bildPanel').hidden = true;
      await planla(false);
      toast('Namaz vakti bildirimleri kapatıldı.');
    };
    durumYaz();
  }
  function durumYaz(ek) {
    const el = $('bildDurum'); if (!el) return;
    const a = ayar();
    el.textContent = a.acik ? `Bildirimler açık · ${a.vakitler.map(k => VAKIT[k]).join(', ')}${a.once ? ` · ${a.once} dk önce` : ''}${ek || ''}` : 'Vakit bildirimleri kapalı';
    const k = $('bildKaydet'); if (k) k.textContent = a.acik ? 'Kaydet' : 'Bildirimleri aç';
  }

  // Aladhan aylık takvim: il merkezi koordinatı (kullanıcının konumu değil). Son alınan cihazda saklanır.
  async function aylik(il, y, m) {
    const anahtar = `bno-takvim-${il.slug}-${y}-${m}`;
    try {
      const r = await fetch(`https://api.aladhan.com/v1/calendar/${y}/${m}?latitude=${il.lat}&longitude=${il.lon}&method=13&timezonestring=Europe/Istanbul`);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const gunler = (j.data || []).map(d => {
        const [g, a, yil] = String(d?.date?.gregorian?.date || '').split('-');
        const v = ALADHAN.map(k => String(d?.timings?.[k] || '').slice(0, 5));
        return { tarih: `${yil}-${a}-${g}`, v };
      }).filter(d => /^\d{4}-\d\d-\d\d$/.test(d.tarih) && d.v.every(x => /^\d\d:\d\d$/.test(x)));
      if (gunler.length) yaz(anahtar, gunler);
      return gunler;
    } catch (e) {
      return oku(anahtar, []);
    }
  }

  let planlaniyor = null;
  function planla(ilk) { planlaniyor = (planlaniyor || Promise.resolve()).then(() => planlaIc(ilk)).catch(e => { console.warn(e); toast('Bildirimler kurulamadı: ' + (e && e.message || e)); }); return planlaniyor; }
  async function planlaIc(ilk) {
    if (!LN) { durumYaz(); return; }
    // Önce eski namaz bildirimlerini temizle
    const bekleyen = await LN.getPending();
    const eski = (bekleyen.notifications || []).filter(n => n.id >= 100000 && n.id < 200000).map(n => ({ id: n.id }));
    if (eski.length) await LN.cancel({ notifications: eski });
    const a = ayar();
    if (!a.acik) { durumYaz(); return; }

    let izin = await LN.checkPermissions();
    if (izin.display !== 'granted') {
      if (!ilk) { durumYaz(' (bildirim izni kapalı)'); return; }
      izin = await LN.requestPermissions();
      if (izin.display !== 'granted') {
        yaz(AYAR_ANAHTAR, Object.assign(a, { acik: false })); durumYaz();
        return toast('Bildirim izni verilmedi. Telefon ayarlarından izin verip tekrar deneyebilirsin.');
      }
    }
    let tam = true;
    try { tam = (await LN.checkExactNotificationSetting()).exact_alarm === 'granted'; } catch (e) {}

    const il = (window.BNO_ILLER || []).find(x => x.slug === $('city').value);
    if (!il || typeof il.lat !== 'number') return;
    const simdi = new Date();
    const tr = new Date(simdi.getTime() + 3 * 3600e3); // Türkiye UTC+3
    const y = tr.getUTCFullYear(), m = tr.getUTCMonth() + 1;
    const gunler = [...await aylik(il, y, m), ...await aylik(il, m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1)];
    if (!gunler.length) { durumYaz(' (vakitler alınamadı, internet gerekli)'); return; }

    const sinir = simdi.getTime() + 30 * 864e5, liste = [];
    gunler.forEach((g, gi) => {
      const [yy, aa, dd] = g.tarih.split('-').map(Number);
      a.vakitler.forEach(k => {
        const [hh, mm] = g.v[k].split(':').map(Number);
        const vakit = Date.UTC(yy, aa - 1, dd, hh - 3, mm); // İstanbul saati → UTC
        const zaman = vakit - a.once * 60e3;
        if (zaman <= simdi.getTime() + 30e3 || zaman > sinir) return;
        liste.push({
          id: 100000 + gi * 10 + k,
          title: a.once ? `${VAKIT[k]} vaktine ${a.once} dakika` : `${VAKIT[k]} vakti`,
          body: `${il.ad} · ${VAKIT[k]} ${g.v[k]}`,
          channelId: 'namaz',
          schedule: { at: new Date(zaman), allowWhileIdle: true },
          // Tam zamanlı alarm izni yoksa ayar ekranını yalnızca kullanıcı bildirimleri açarken göster
          isExactNotification: tam || !!ilk,
        });
      });
    });
    try { await LN.createChannel({ id: 'namaz', name: 'Namaz vakitleri', description: 'Seçtiğin vakitlerde hatırlatma', importance: 4, visibility: 1, vibration: true }); } catch (e) {}
    if (liste.length) {
      const sonuc = await LN.schedule({ notifications: liste });
      if (sonuc && sonuc.warning) tam = false;
    }
    durumYaz(tam ? '' : ' (birkaç dakika gecikebilir)');
    if (ilk) toast(liste.length ? `${il.ad} için ${liste.length} hatırlatma kuruldu (30 gün).` : 'Kurulacak vakit bulunamadı.');
  }

  // ---------- olaylar ----------
  let sonIl = null, sonYukleme = Date.now();
  addEventListener('bno-il', e => {
    bildirimKarti();
    cevrimdisiUyari();
    if (sonIl && sonIl !== e.detail && ayar().acik) planla(false).then(() => toast('Bildirimler yeni ile göre güncellendi.'));
    else if (!sonIl) planla(false);
    sonIl = e.detail;
  });
  if (App) App.addListener('resume', () => {
    // 30 dakikadan uzun aradan sonra dönülünce güncel veriyle yeniden aç
    if (Date.now() - sonYukleme > 30 * 60e3) location.reload();
  });
  if (StatusBar) {
    const koyu = matchMedia('(prefers-color-scheme: dark)').matches;
    StatusBar.setStyle({ style: koyu ? 'DARK' : 'LIGHT' }).catch(() => {});
    StatusBar.setBackgroundColor({ color: koyu ? '#0A121D' : '#EEF1F5' }).catch(() => {});
  }
})();
