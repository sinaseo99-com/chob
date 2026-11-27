"""تولید تصاویر نمونهٔ SVG (فقط برای آزمایش؛ عکس واقعی نیستند). اجرا: python3 -I scripts/gen-sample-images.py"""
import os
OUT = os.path.join(os.path.dirname(__file__), "..", "web", "public", "sample")
os.makedirs(OUT, exist_ok=True)
W, H = 800, 600
def svg(body, bg="#efede7", floor="#e1ddd2"):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img">'
            f'<rect width="{W}" height="{H}" fill="{bg}"/><rect y="430" width="{W}" height="170" fill="{floor}"/>'
            f'<ellipse cx="400" cy="470" rx="250" ry="20" fill="#20251f" opacity=".10"/>{body}</svg>')
def shade(hexc, f):
    h = hexc.lstrip("#"); r, g, b = [int(h[i:i+2], 16) for i in (0, 2, 4)]
    r, g, b = [max(0, min(255, int(c * f))) for c in (r, g, b)]
    return f"#{r:02x}{g:02x}{b:02x}"
def sofa(c, w):
    d = shade(c, .82); l = shade(c, 1.1)
    return (f'<rect x="150" y="250" width="500" height="150" rx="34" fill="{d}"/><rect x="190" y="210" width="420" height="120" rx="30" fill="{c}"/>'
            f'<rect x="170" y="310" width="225" height="90" rx="22" fill="{l}"/><rect x="405" y="310" width="225" height="90" rx="22" fill="{l}"/>'
            f'<rect x="120" y="270" width="70" height="140" rx="28" fill="{c}"/><rect x="610" y="270" width="70" height="140" rx="28" fill="{c}"/>'
            f'<rect x="175" y="410" width="18" height="40" rx="6" fill="{w}"/><rect x="607" y="410" width="18" height="40" rx="6" fill="{w}"/>')
def armchair(c, w):
    d = shade(c, .82); l = shade(c, 1.1)
    return (f'<rect x="270" y="220" width="260" height="170" rx="40" fill="{c}"/><rect x="235" y="280" width="70" height="130" rx="28" fill="{d}"/><rect x="495" y="280" width="70" height="130" rx="28" fill="{d}"/>'
            f'<rect x="300" y="320" width="200" height="80" rx="22" fill="{l}"/><rect x="290" y="410" width="16" height="45" rx="6" fill="{w}"/><rect x="494" y="410" width="16" height="45" rx="6" fill="{w}"/>')
def table(c, w):
    d = shade(w, .8)
    return (f'<rect x="130" y="270" width="540" height="34" rx="10" fill="{w}"/><rect x="150" y="304" width="500" height="16" rx="6" fill="{d}"/>'
            f'<rect x="160" y="320" width="30" height="135" rx="8" fill="{d}"/><rect x="610" y="320" width="30" height="135" rx="8" fill="{d}"/>'
            f'<rect x="250" y="320" width="26" height="125" rx="8" fill="{d}" opacity=".7"/><rect x="524" y="320" width="26" height="125" rx="8" fill="{d}" opacity=".7"/>')
def coffee(c, w):
    d = shade(w, .8)
    return (f'<ellipse cx="400" cy="320" rx="210" ry="48" fill="{w}"/><ellipse cx="400" cy="332" rx="210" ry="48" fill="{d}" opacity=".6"/><ellipse cx="400" cy="318" rx="210" ry="46" fill="{w}"/>'
            f'<rect x="270" y="350" width="22" height="100" rx="8" fill="{d}" transform="rotate(8 280 350)"/><rect x="508" y="350" width="22" height="100" rx="8" fill="{d}" transform="rotate(-8 520 350)"/><rect x="390" y="365" width="22" height="90" rx="8" fill="{d}"/>')
def desk(c, w):
    d = shade(w, .8)
    return (f'<rect x="140" y="260" width="520" height="30" rx="8" fill="{w}"/><rect x="160" y="290" width="150" height="150" rx="8" fill="{d}"/><rect x="175" y="305" width="120" height="50" rx="5" fill="{w}"/><rect x="175" y="365" width="120" height="60" rx="5" fill="{w}"/>'
            f'<rect x="620" y="290" width="24" height="150" rx="8" fill="{d}"/><rect x="450" y="190" width="150" height="70" rx="6" fill="{c}"/><rect x="460" y="200" width="130" height="50" rx="4" fill="{shade(c, 1.4)}"/>')
def shelf(c, w):
    d = shade(w, .8)
    s = f'<rect x="270" y="90" width="260" height="360" rx="6" fill="{d}"/>'
    for i in range(5):
        y = 100 + i * 70
        s += f'<rect x="282" y="{y}" width="236" height="58" fill="{shade(w, 1.12)}"/><rect x="282" y="{y+58}" width="236" height="10" fill="{w}"/>'
        if i % 2 == 0: s += f'<rect x="{300+i*10}" y="{y+18}" width="26" height="40" rx="3" fill="{c}"/><rect x="{332+i*8}" y="{y+8}" width="22" height="50" rx="3" fill="{shade(c, .8)}"/>'
        else: s += f'<circle cx="{420+i*8}" cy="{y+40}" r="17" fill="{c}"/>'
    return s
def bed(c, w):
    d = shade(w, .8); l = shade(c, 1.15)
    return (f'<rect x="130" y="160" width="540" height="140" rx="18" fill="{w}"/><rect x="150" y="180" width="500" height="100" rx="12" fill="{d}" opacity=".5"/>'
            f'<rect x="130" y="300" width="540" height="110" rx="14" fill="{c}"/><rect x="165" y="270" width="210" height="60" rx="26" fill="{l}"/><rect x="425" y="270" width="210" height="60" rx="26" fill="{l}"/>'
            f'<rect x="130" y="410" width="34" height="45" rx="8" fill="{d}"/><rect x="636" y="410" width="34" height="45" rx="8" fill="{d}"/>')
def chair(c, w):
    d = shade(w, .8)
    return (f'<rect x="310" y="150" width="180" height="150" rx="14" fill="{w}"/><rect x="330" y="170" width="140" height="22" fill="{d}" opacity=".5"/><rect x="330" y="210" width="140" height="22" fill="{d}" opacity=".5"/>'
            f'<rect x="300" y="300" width="200" height="30" rx="10" fill="{c}"/><rect x="310" y="330" width="22" height="125" rx="7" fill="{d}"/><rect x="468" y="330" width="22" height="125" rx="7" fill="{d}"/>'
            f'<rect x="196" y="370" width="150" height="14" rx="6" fill="{w}" opacity="0"/>')
def board(c, w):
    d = shade(w, .8)
    return (f'<rect x="210" y="300" width="380" height="40" rx="14" fill="{w}"/><rect x="230" y="340" width="340" height="14" rx="6" fill="{d}"/>'
            f'<circle cx="540" cy="320" r="9" fill="{d}"/><rect x="250" y="220" width="130" height="70" rx="8" fill="{c}"/><rect x="400" y="236" width="150" height="54" rx="30" fill="{shade(w, 1.1)}"/>')
def mirror(c, w):
    return (f'<ellipse cx="400" cy="270" rx="150" ry="190" fill="{w}"/><ellipse cx="400" cy="270" rx="128" ry="168" fill="#dfe8e6"/><path d="M300 190 L420 120 L330 300 Z" fill="#ffffff" opacity=".35"/>'
            f'<rect x="380" y="452" width="40" height="8" rx="4" fill="{shade(w, .8)}"/>')
KINDS = {"sofa": sofa, "armchair": armchair, "table": table, "coffee": coffee, "desk": desk, "shelf": shelf, "bed": bed, "chair": chair, "board": board, "mirror": mirror}
P = [  # slug, kind, main color, wood
 ("kanapeh-seh-nafareh-nikan", "sofa", "#8a8f98", "#6b4a2b"), ("mobl-rahati-yek-nafareh-ario", "armchair", "#a66a3f", "#6b4a2b"),
 ("miz-nahar-khori-shesh-nafareh-gerdu", "table", "#6b4a2b", "#7a5230"), ("miz-jolo-mobli-gerd-baloot", "coffee", "#c9a878", "#b58a55"),
 ("miz-tahrir-ketabkhaneh-ee", "desk", "#2f5c4b", "#c9a878"), ("ketabkhaneh-panj-tabagheh-sade", "shelf", "#a66a3f", "#e3d7c3"),
 ("takht-khab-do-nafareh-baloot", "bed", "#d8d2c4", "#a47c48"), ("sandali-choobi-rash-set-do-tayi", "chair", "#a66a3f", "#c9a878"),
 ("set-takhte-boresh-choobi", "board", "#2f5c4b", "#c9a878"), ("ayeneh-ghab-choobi-dekori", "mirror", "#a66a3f", "#8a5b32"),
]
for slug, kind, c, w in P:
    f = KINDS[kind]
    open(f"{OUT}/{slug}-1.svg", "w").write(svg(f(c, w)))
    open(f"{OUT}/{slug}-2.svg", "w").write(svg(f(shade(c, 1.25), shade(w, 1.15)), bg="#e4ece6", floor="#d5dfd7"))
    open(f"{OUT}/{slug}-3.svg", "w").write(svg(f'<g transform="translate(-260 -190) scale(1.65)">{f(c, w)}</g>', bg="#f7f5f1", floor="#efede7"))
# دسته‌ها، بنر، وبلاگ، لوگوی فروشنده
def card(name, color, kind):
    return svg(KINDS[kind](color, shade(color, .75)), bg="#e4ece6", floor="#d5dfd7")
for n, col, k in [("cat-sofa", "#8a8f98", "sofa"), ("cat-table", "#7a5230", "table"), ("cat-shelf", "#a66a3f", "shelf"), ("cat-bed", "#c9b99a", "bed"), ("cat-wood", "#c9a878", "board"), ("cat-decor", "#a66a3f", "mirror")]:
    open(f"{OUT}/{n}.svg", "w").write(card(n, col, k))
for n, col, k in [("blog-1", "#8a8f98", "sofa"), ("blog-2", "#7a5230", "table"), ("blog-3", "#2f5c4b", "armchair")]:
    open(f"{OUT}/{n}.svg", "w").write(card(n, col, k))
hero = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 520" width="1200" height="520" role="img"><rect width="1200" height="520" fill="#24483b"/>'
        f'<rect y="390" width="1200" height="130" fill="#18372c"/><g transform="translate(560 40) scale(.95)">{sofa("#d5c7b0", "#a66a3f")}</g>'
        f'<g transform="translate(180 120) scale(.55)">{shelf("#a66a3f", "#e3d7c3")}</g><circle cx="1010" cy="120" r="70" fill="#a66a3f" opacity=".25"/></svg>')
open(f"{OUT}/hero.svg", "w").write(hero)
for old in ("sofa", "table", "shelf", "bed"):
    p = f"{OUT}/{old}.svg"
    if os.path.exists(p): os.remove(p)
print("ok", len(os.listdir(OUT)))
