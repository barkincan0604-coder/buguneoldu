"""Kutlama kartlarını üretir (yerelde): python scripts/make-mesaj.py
  gorsel/mesaj/{sayfa}-{n}.jpg  1080x1080 paylaşım kartı,  gorsel/og/{sayfa}.jpg  bağlantı önizlemesi. Metinler: data/mesajlar.json 'kartlar'. Kartlarda yıl yazmaz, her yıl kullanılır."""
import json, random, math, html
from pathlib import Path
from playwright.sync_api import sync_playwright
K = Path(__file__).parent.parent; (K/'gorsel'/'mesaj').mkdir(parents=True, exist_ok=True)
M = json.loads((K/'data'/'mesajlar.json').read_text('utf8'))
FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Hanken+Grotesk:wght@500;700&display=block">'
RENK = {'yilbasi': [('#10243F', '#2C5478'), ('#3A1020', '#8E2B36'), ('#0F3327', '#2D6B4F')], 'kandil': [('#141B45', '#57407E'), ('#0B2F35', '#1F7A73'), ('#2A1638', '#8A4A5E')], 'cuma': [('#0F4A44', '#2F8F7E'), ('#1B3557', '#4F82A8'), ('#5A3A1C', '#B98545')]}

def yilbasi(r):
    s = ''.join(f'<circle cx="{r.uniform(0,1080):.0f}" cy="{r.uniform(0,900):.0f}" r="{r.choice([2,3,4,6])}" fill="#fff" opacity="{r.uniform(.25,.85):.2f}"/>' for _ in range(110))
    renk = ['#FFD24A', '#FF7A6B', '#8FE0C0', '#9CC9FF']; p = lambda t: (1080*t, 60 + 110*math.sin(math.pi*((t*3) % 1)))
    s += '<path d="M' + ' L'.join(f'{p(i/180)[0]:.0f} {p(i/180)[1]:.0f}' for i in range(181)) + '" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="4"/>'
    for i in range(1, 24):
        x, y = p(i/24); c = renk[i % 4]
        s += f'<circle cx="{x:.0f}" cy="{y+18:.0f}" r="34" fill="{c}" opacity=".18"/><ellipse cx="{x:.0f}" cy="{y+18:.0f}" rx="12" ry="17" fill="{c}"/>'
    s += '<path d="M0 960Q270 860 560 930T1080 890V1080H0z" fill="#fff" opacity=".9"/><path d="M0 1010Q330 930 700 990T1080 960V1080H0z" fill="#DDE9F4"/>'
    for x, b, h in [(90, 965, 190), (210, 945, 130), (900, 930, 230), (1010, 925, 150)]:
        for k in range(3):
            w = h*.42*(1 - k*.24); y = b - h*k*.27
            s += f'<path d="M{x-w} {y}L{x} {y-h*.46}L{x+w} {y}z" fill="#1E5A47"/><path d="M{x-w*.45} {y-h*.255}L{x} {y-h*.46}L{x+w*.45} {y-h*.255}Q{x} {y-h*.19} {x-w*.45} {y-h*.255}z" fill="#fff"/>'
    return s

def hilal(x, y, o): return f'<g transform="translate({x} {y}) scale({o})"><circle cx="100" cy="100" r="150" fill="#FFE9A8" opacity=".10"/><path d="M130 18A86 86 0 1 0 182 130A70 70 0 1 1 130 18z" fill="#FFE1A0"/></g>'

def cami(renk, op=1):
    s = f'<g fill="{renk}" opacity="{op}"><path d="M360 1080V930H720V1080z"/><path d="M400 932a140 140 0 0 1 280 0z"/><path d="M280 1080V985H800V1080z"/><path d="M286 987a62 62 0 0 1 124 0zM670 987a62 62 0 0 1 124 0z"/><path d="M536 800h8v-42h-8z"/>'
    for x in (215, 865): s += f'<path d="M{x-15} 1080V790h30v290zM{x-24} 850h48v14h-48zM{x-24} 940h48v14h-48zM{x-17} 790L{x} 700L{x+17} 790z"/>'
    return s + '</g>'

def kandil(r):
    s = ''.join(f'<circle cx="{r.uniform(0,1080):.0f}" cy="{r.uniform(0,760):.0f}" r="{r.choice([1.5,2,3])}" fill="#fff" opacity="{r.uniform(.3,.9):.2f}"/>' for _ in range(90)) + hilal(790, 90, .85)
    s += '<path d="M0 1010Q200 950 420 1000T1080 960V1080H0z" fill="#000" opacity=".22"/>' + '<g transform="translate(0 -70)">' + cami('#070B1E') + '<path d="M-10 1078H1090V1160H-10z" fill="#070B1E"/>'
    for x in (470, 540, 610): s += f'<path d="M{x-11} 1064v-44a11 13 0 0 1 22 0v44z" fill="#FFD98A"/>'
    return s + '</g>'

def cuma(r):
    s = ''
    for i in range(7):
        for j in range(7):
            x, y = i*180, j*180
            s += f'<g transform="translate({x} {y})" fill="none" stroke="#fff" stroke-opacity=".10" stroke-width="3"><rect x="-52" y="-52" width="104" height="104"/><rect x="-52" y="-52" width="104" height="104" transform="rotate(45)"/><path d="M74 0H106M0 74V106"/></g>'
    s += '<path d="M150 1080V480Q150 250 540 120Q930 250 930 480V1080z" fill="#fff" opacity=".10"/><path d="M190 1080V500Q190 290 540 170Q890 290 890 500V1080z" fill="none" stroke="#FFE1A0" stroke-width="4" opacity=".75"/>'
    s += '<path d="M540 0V205" stroke="#FFE1A0" stroke-width="4"/><circle cx="540" cy="268" r="120" fill="#FFE1A0" opacity=".14"/><path d="M505 215h70l-12-18h-46zM505 215q-34 50 6 96h58q40-46 6-96z" fill="#FFE1A0"/><path d="M520 311h40l-8 20h-24z" fill="#FFE1A0"/>'
    return s
CIZ = {'yilbasi': yilbasi, 'kandil': kandil, 'cuma': cuma}

def kart(tur, metin, n, og=False):
    a, b = RENK[tur][n % 3]; sat = metin.split('\n'); uzun = max(map(len, sat)); f = min(120, int((660 if tur == 'cuma' else 880)/(uzun*.5))); W, H = (1200, 630) if og else (1080, 1080)
    ust = {'yilbasi': 300, 'kandil': 250, 'cuma': 385}[tur]; alt = {'yilbasi': 270, 'kandil': 385, 'cuma': 150}[tur]
    y = 'left:90px;right:90px;top:{250 if tur == "cuma" else 150}px;bottom:{80 if tur == "cuma" else 110}px' if og else f'left:100px;right:100px;top:{ust}px;bottom:{alt}px'
    return f'''<!doctype html><html lang="tr"><meta charset="utf-8">{FONT}<style>*{{margin:0;box-sizing:border-box}}body{{width:{W}px;height:{H}px;overflow:hidden;background:linear-gradient(180deg,{a},{b});position:relative;color:#fff}}svg{{position:absolute;left:0;top:{-0 if not og else -60}px;width:{W}px;height:{W}px}}h1{{position:absolute;{y};display:flex;align-items:center;justify-content:center;text-align:center;font:800 {f if not og else 104}px/1.12 "Bricolage Grotesque";letter-spacing:-.02em;text-shadow:0 3px 24px {a}}}p{{position:absolute;left:0;right:0;bottom:34px;text-align:center;font:700 {28 if not og else 34}px "Hanken Grotesk";color:{"#31506E" if tur == "yilbasi" and not og else "#fff"}}}</style><svg viewBox="0 0 1080 1080">{CIZ[tur](random.Random(n*7+3))}</svg><h1><span>{"<br>".join(map(html.escape, sat))}</span></h1><p>buguneoldu.com</p>'''
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--mute-audio']); s = b.new_page()
    def cek(h, yol, w, y):
        s.set_viewport_size({'width': w, 'height': y}); s.set_content(h, wait_until='networkidle'); s.evaluate('document.fonts.ready'); s.screenshot(path=str(yol), type='jpeg', quality=84)
    for k, m in M.items():
        for i, t in enumerate(m['kartlar']): cek(kart(m['ikon'], t, i), K/'gorsel'/'mesaj'/f'{k}-{i+1}.jpg', 1080, 1080)
        cek(kart(m['ikon'], m['ad'], 0, True), K/'gorsel'/'og'/f'{k}.jpg', 1200, 630)
    b.close()
