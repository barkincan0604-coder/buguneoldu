"""Paylaşım görsellerini üretir (yılda bir kez, yerelde): python scripts/make-gorsel.py [ornek]
  gorsel/imsakiye/{il}.jpg      WhatsApp'ta paylaşılabilir tam imsakiye (1080x1620)
  gorsel/og/imsakiye-{il}.jpg   bağlantı önizlemesi (1200x630)
  gorsel/og/{bölüm}.jpg         bölüm önizlemeleri
  gorsel/2027-takvimi.jpg/.pdf  resmî tatilli yıllık takvim (A4)
Veri: data/imsakiye-2027.json, data/takvim-2027.json, data/iller.json. Gerekli: playwright + Chrome."""
import json, sys, html, datetime as dt
from pathlib import Path
from playwright.sync_api import sync_playwright
K = Path(__file__).parent.parent; G = K/'gorsel'; (G/'imsakiye').mkdir(parents=True, exist_ok=True); (G/'og').mkdir(exist_ok=True)
oku = lambda f: json.loads((K/'data'/f).read_text('utf8'))
IM, TK, ILLER = oku('imsakiye-2027.json'), oku('takvim-2027.json'), oku('iller.json')['iller']
AY = ['', 'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']
GUN = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar']
D = dt.date.fromisoformat; e = html.escape
gun = lambda t: f'{D(t).day} {AY[D(t).month]}'; yil = TK['yil']; R = TK['ramazan']
FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Hanken+Grotesk:wght@400;500;600;700&display=block">'
BAS = '<!doctype html><html lang="tr"><meta charset="utf-8">' + FONT + '<style>*{box-sizing:border-box;margin:0}body{font-family:"Hanken Grotesk";color:#0E1B2C;-webkit-print-color-adjust:exact;print-color-adjust:exact}h1,h2,.d{font-family:"Bricolage Grotesque";letter-spacing:-.02em;font-weight:800}'
HILAL = '<svg viewBox="0 0 200 200"><path d="M130 18A86 86 0 1 0 182 130A70 70 0 1 1 130 18z" fill="#FFD24A"/><path d="M158 52l7 17 18 1-14 12 5 18-16-10-16 10 5-18-14-12 18-1z" fill="#FFD24A"/></svg>'

def imsakiye(il):
    v = IM['iller'][il['slug']]; s = ''
    for g, x in zip(IM['gunler'], v):
        d = D(g); c = 'kadir' if g == R['kadir'] else 'cuma' if d.weekday() == 4 else ''
        s += f'<tr class="{c}"><td>{(d - D(IM["gunler"][0])).days + 1}</td><td class="t">{gun(g)} <i>{GUN[d.weekday()]}</i></td><td class="v">{x[0]}</td><td>{x[1]}</td><td>{x[2]}</td><td>{x[3]}</td><td class="v f">{x[4]}</td><td>{x[5]}</td></tr>'
    return BAS + f'''body{{width:1080px;height:1620px;background:#0B2F35}}.u{{height:224px;color:#fff;padding:34px 52px;display:flex;justify-content:space-between;align-items:center}}.u svg{{width:140px}}h1{{font-size:{74 if len(il["ad"]) < 11 else 60}px;line-height:1}}.u p{{font-size:31px;margin-top:14px;color:#CFE6E2}}
.k{{margin:0 28px;background:#FFFDF6;border-radius:28px;overflow:hidden}}table{{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}}th{{background:#0F7A6C;color:#fff;font-size:23px;padding:13px 6px;font-weight:700}}td{{text-align:center;font-size:25px;height:42px;border-top:1px solid #ECE8DA;color:#3B4C5E}}td:first-child{{color:#8A97A6;width:52px}}.t{{text-align:left!important;font-weight:700;color:#0E1B2C}}.t i{{font-style:normal;font-weight:500;font-size:20px;color:#71808F}}.v{{font-weight:700;color:#0E1B2C;font-size:27px}}.f{{color:#0F7A6C}}.cuma td{{background:#F1F7F2}}.kadir td{{background:#FFE9A8}}
.a{{color:#CFE6E2;display:flex;justify-content:space-between;align-items:center;padding:17px 52px 0;font-size:22px}}.a b{{font-family:"Bricolage Grotesque";font-size:36px;color:#FFD24A}}</style><div class="u"><div><h1>{e(il["ad"])} İmsakiye {yil}</h1><p>Ramazan {gun(R["bas"])} {GUN[D(R["bas"]).weekday()]} · Bayram {gun(R["bayram"])} {GUN[D(R["bayram"]).weekday()]}</p></div>{HILAL}</div>
<div class="k"><table><tr><th></th><th style="text-align:left">Gün</th><th>İmsak</th><th>Güneş</th><th>Öğle</th><th>İkindi</th><th>İftar</th><th>Yatsı</th></tr>{s}</table></div><div class="a"><span>Sarı satır: Kadir Gecesi · Vakitler Diyanet yöntemiyle<br>il merkezi için hesaplandı; ilçelerde birkaç dakika fark olabilir.</span><b>buguneoldu.com</b></div>'''

def og(baslik, alt, renk='#1F43E0', sag=''):
    return BAS + f'''body{{width:1200px;height:630px;background:#0E1B2C;color:#fff;padding:64px 72px;position:relative;overflow:hidden}}.r{{position:absolute;right:-160px;top:-160px;width:620px;height:620px;border-radius:50%;background:{renk};opacity:.55}}.m{{display:flex;align-items:center;gap:16px;font-size:34px}}.m i{{width:24px;height:24px;border-radius:7px;background:{renk}}}h1{{position:absolute;left:72px;right:{72 if not sag else 380}px;bottom:190px;font-size:92px;line-height:1.02;text-wrap:balance}}p{{position:absolute;left:72px;bottom:84px;font-size:40px;color:#C6D0DD;right:72px}}.s{{position:absolute;right:84px;top:150px;width:250px}}</style><div class="r"></div><div class="m d" style="position:relative"><i></i>buguneoldu.com</div><div class="s">{sag}</div><h1>{baslik}</h1><p>{alt}</p>'''

def takvim():
    tam, yari = {}, {}
    for a, b, ad, _ in TK['resmi']:
        d = D(a)
        while d <= D(b): tam.setdefault(d, ad); d += dt.timedelta(1)
    for a, b, ad, sure in TK['resmi']:
        if 'itibaren' in sure: tam.pop(D(a), None); yari[D(a)] = ad
    ay = ''
    for m in range(1, 13):
        ilk = dt.date(yil, m, 1); h = ''.join(f'<b{" class=w" if i > 4 else ""}>{x}</b>' for i, x in enumerate(['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'])) + '<s></s>' * ilk.weekday()
        d = ilk
        while d.month == m:
            h += f'<span class="{"t" if d in tam else "y" if d in yari else "w" if d.weekday() > 4 else ""}">{d.day}</span>'; d += dt.timedelta(1)
            if d.year != yil: break
        ay += f'<div class="ay"><h2>{AY[m]}</h2><div class="g">{h}</div></div>'
    l = ''.join(f'<li><b>{gun(a) if a == b else gun(a) + " – " + gun(b)}</b> {e(ad)}</li>' for a, b, ad, _ in TK['resmi'])
    dini = ' · '.join(f'{gun(t)} {e(a)}'.replace(' ', '\u00a0') for t, a in TK['dini'] if any(k in a for k in ('Kandil', 'Ramazan başlangıcı', 'Kadir')))
    return BAS + f'''@page{{size:A4;margin:0}}body{{width:794px;height:1122px;padding:34px 40px;background:#fff}}.ust{{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:4px solid #1F43E0;padding-bottom:10px}}h1{{font-size:54px;line-height:1}}.ust span{{font-size:17px;color:#5B6B7F;text-align:right}}
.aylar{{display:grid;grid-template-columns:repeat(3,1fr);gap:17px 26px;margin-top:18px}}h2{{font-size:20px;color:#1F43E0;margin-bottom:3px}}.g{{display:grid;grid-template-columns:repeat(7,1fr);text-align:center;font-size:14.5px;row-gap:1px;font-variant-numeric:tabular-nums}}.g b{{font-size:11px;color:#8C9BB0}}.g span{{height:23px;line-height:23px;border-radius:6px;font-weight:500}}.g .w{{color:#D3312B}}.g .t{{background:#D3312B;color:#fff;font-weight:700}}.g .y{{background:linear-gradient(135deg,#fff 50%,#F3A29E 50.5%);box-shadow:inset 0 0 0 1px #D3312B;font-weight:700}}
ul{{columns:2;list-style:none;padding:12px 0 0;margin-top:16px;border-top:1px solid #D8DFE8;font-size:13.5px;column-gap:26px}}li{{break-inside:avoid;padding:2.5px 0}}li b{{color:#D3312B}}.dini{{margin-top:12px;padding-top:10px;border-top:1px solid #D8DFE8;font-size:13px;line-height:1.5}}.dini b{{color:#0F7A6C}}.alt{{position:absolute;left:40px;right:40px;top:1080px;display:flex;justify-content:space-between;font-size:13px;color:#5B6B7F}}.alt b{{color:#1F43E0;font-size:16px}}</style><div class="ust"><h1>{yil} Takvimi</h1><span>Resmî tatiller kırmızı,<br>arefe ve yarım günler çizgili</span></div><div class="aylar">{ay}</div><ul>{l}</ul><p class="dini"><b>Dini günler</b> {dini}</p><div class="alt"><span>Resmî tatiller: 2429 sayılı Kanun · Dini günler: Diyanet İşleri Başkanlığı</span><b>buguneoldu.com</b></div>'''

OG = {'eczane': ('Nöbetçi eczane', '81 il · adres, telefon, yol tarifi · her gün güncel', '#0B7A4B'), 'namaz': ('Namaz vakitleri', '81 il ve ilçeleri · bugün ve aylık takvim', '#0F7A6C'), 'hava': ('Hava durumu', '81 il · bugün ve günlük tahmin', '#2E7FD6'),
      'doviz': ('Dolar, euro ve altın kaç TL?', 'Gün içinde yenilenen kurlar', '#C98A00'), 'akaryakit': ('Akaryakıt fiyatları', '81 il · benzin, motorin, LPG', '#C2491D'), 'tarif': ('Bugün ne pişirsem?', 'Ev yemekleri: malzeme, süre ve adım adım yapılış', '#C2491D'),
      'tatil': (f'{yil} resmî tatilleri', 'Bayramlar hangi güne geliyor?', '#D3312B'), 'dini': (f'{yil} dini günler', 'Ramazan, kandiller ve bayramlar', '#0F7A6C'), 'imsakiye': (f'Ramazan imsakiyesi {yil}', f'81 il · Ramazan {gun(R["bas"])} günü başlıyor', '#0F7A6C'),
      'kacgun': ('Kaç gün kaldı?', 'Ramazan, bayram, yılbaşı ve tatillere geri sayım', '#1F43E0'), 'gun': ('Bugün günlerden ne?', 'Tarih, hicri takvim ve sıradaki özel günler', '#1F43E0'), 'takvim': (f'{yil} takvimi', 'Resmî tatilli · resim ve yazdırılabilir PDF', '#D3312B')}
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio'])
    def cek(h, yol, w, y, q=86, olcek=1, pdf=None):
        s = b.new_page(viewport={'width': w, 'height': y}, device_scale_factor=olcek); s.set_content(h, wait_until='networkidle'); s.evaluate('document.fonts.ready')
        s.screenshot(path=str(yol), type='jpeg', quality=q)
        if pdf: s.pdf(path=str(pdf), format='A4', print_background=True, margin=dict(top='0', bottom='0', left='0', right='0'))
        s.close()
    cek(takvim(), G/f'{yil}-takvimi.jpg', 794, 1122, 90, 2, G/f'{yil}-takvimi.pdf')
    for k, (a, t, r) in OG.items(): cek(og(a, t, r, HILAL if k in ('imsakiye', 'dini') else ''), G/'og'/f'{k}.jpg', 1200, 630)
    for il in ILLER if len(sys.argv) < 2 else [x for x in ILLER if x['slug'] in ('istanbul', 'kahramanmaras')]:
        v = IM['iller'][il['slug']]
        cek(imsakiye(il), G/'imsakiye'/f'{il["slug"]}.jpg', 1080, 1620, 62)
        cek(og(f'{e(il["ad"])} imsakiye {yil}', f'İlk iftar {v[0][4]} · ilk imsak {v[0][0]} · {gun(R["bas"])}', '#0F7A6C', HILAL), G/'og'/f'imsakiye-{il["slug"]}.jpg', 1200, 630, 82)
    b.close()
