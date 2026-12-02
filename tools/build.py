"""Build apps-script/index.html from src/index.src.html.

Fills in three pieces that are easier to make with code than by hand:
  {{LOGO}}     the Tiny Stars logo as a data: URL (so the page needs no other files)
  {{GARLAND}}  the pine garland with lights across the top (same drawing as the reception TV)
  {{GROUND}}   the snowy ground with two decorated trees at the bottom

Run:  python3 tools/build.py
"""
import base64, math, pathlib, random

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'src' / 'index.src.html'
OUT = ROOT / 'apps-script' / 'index.html'
LOGO = ROOT / 'src' / 'logo.webp'

rnd = random.Random(11)


def garland(width=1920, span=240, sag=30, y0=6):
    base, needles, bulbs, bows, n = [], ['', '', ''], [], [], 0
    cols = ['#FF5252', '#F5C451', '#34C26B', '#4FC3F7', '#F58BB0']

    def at(x0, t):
        return x0 + span * t, y0 + 4 * sag * t * (1 - t)

    for x0 in range(0, width, span):
        base.append((f'M{x0},{y0} ' if x0 == 0 else '') + f'Q{x0 + span / 2:g},{y0 + 2 * sag} {x0 + span},{y0} ')
        for k in range(41):
            t = k / 40
            x, y = at(x0, t)
            a = math.atan2(4 * sag * (1 - 2 * t), span)
            for side in (-1, 1):
                for j in range(2):
                    ang = a + side * (math.pi / 2 - .5 - rnd.random() * .5) + (.6 if j else -.6) * side
                    L = 10 + rnd.random() * 7
                    needles[(k + j) % 3] += f'M{x:.1f} {y:.1f}l{math.cos(ang) * L:.1f} {math.sin(ang) * L:.1f}'
        for k in range(1, 6):
            x, y = at(x0, k / 6)
            c = cols[n % len(cols)]
            bulbs.append(
                f'<g class="b" style="animation-delay:-{(n * .37) % 2.6:.2f}s">'
                f'<circle cx="{x:.1f}" cy="{y + 20:.1f}" r="10" fill="{c}" opacity=".7" filter="url(#gl)"/>'
                f'<rect x="{x - 3.5:.1f}" y="{y + 6:.1f}" width="7" height="6" rx="1.5" fill="#3A4A3C"/>'
                f'<ellipse cx="{x:.1f}" cy="{y + 19:.1f}" rx="5.5" ry="8" fill="{c}"/>'
                f'<ellipse cx="{x - 1.8:.1f}" cy="{y + 16:.1f}" rx="1.6" ry="2.6" fill="#fff" opacity=".7"/></g>')
            n += 1
    for x in range(0, width + 1, span):
        bows.append(
            f'<g transform="translate({x} {y0 + 8})"><path d="M-3 4L-14 34L-7 30L-2 37ZM3 4L14 34L7 30L2 37Z" fill="#B71C1C"/>'
            '<path d="M0 0C-12-16-32-12-28 2C-25 12-10 8 0 0ZM0 0C12-16 32-12 28 2C25 12 10 8 0 0Z" fill="#E53935"/>'
            '<circle r="6" fill="#C62828"/></g>')
    return (
        f'<svg id="garland" viewBox="0 0 {width} 96" preserveAspectRatio="xMidYMin slice" aria-hidden="true">'
        '<defs><filter id="gl" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="4"/></filter></defs>'
        f'<path d="{"".join(base)}" fill="none" stroke="#173F2A" stroke-width="16" stroke-linecap="round"/>'
        '<g fill="none" stroke-width="3.2" stroke-linecap="round">'
        f'<path d="{needles[0]}" stroke="#2F7A4C"/><path d="{needles[1]}" stroke="#3E9460"/><path d="{needles[2]}" stroke="#235E3C"/></g>'
        + ''.join(bulbs) + ''.join(bows) + '</svg>')


def tree(x, b, h):
    w = h * .3
    lay = ''
    for i, (t0, t1) in enumerate([(0, .34), (.28, .62), (.52, 1)]):
        c = ['#2E7D4F', '#276B44', '#1F5A39'][i]
        lay += f'<path d="M{x} {b - h + t0 * h * .9:.1f}L{x - w * t1:.1f} {b - h * .12 - (2 - i) * h * .24 + h * .02:.1f}H{x + w * t1:.1f}z" fill="{c}"/>'
    orn = ''.join(
        f'<circle cx="{x + dx * h:.1f}" cy="{b - h + dy * h:.1f}" r="{h * .03:.1f}" fill="{c}"/>'
        for dx, dy, c in [(-.12, .36, '#E53935'), (.1, .3, '#F5C451'), (-.2, .58, '#4FC3F7'), (.16, .55, '#E53935'),
                          (-.04, .62, '#F58BB0'), (-.24, .8, '#F5C451'), (.22, .8, '#4FC3F7'), (.02, .84, '#E53935')])
    star = f'<path transform="translate({x} {b - h - 2}) scale({h / 200:.3f})" d="M0-22l6 13 14 2-10 10 2 14-12-7-12 7 2-14-10-10 14-2z" fill="#F5C451"/>'
    return f'<rect x="{x - h * .04:.1f}" y="{b - h * .14:.1f}" width="{h * .08:.1f}" height="{h * .14:.1f}" fill="#5D4037"/>{lay}{orn}{star}'


def ground():
    return ('<svg id="ground" viewBox="0 0 1200 170" preserveAspectRatio="xMidYMax slice" aria-hidden="true">'
            '<path d="M0 118Q160 90 360 110T760 104T1080 112T1200 100V170H0z" fill="#E9E4F7" fill-opacity=".07"/>'
            '<path d="M0 142Q220 124 460 138T900 134T1200 128V170H0z" fill="#E9E4F7" fill-opacity=".12"/>'
            + tree(70, 168, 130) + tree(1130, 168, 130) + tree(1040, 168, 80) + '</svg>')


def main():
    html = SRC.read_text(encoding='utf-8')
    logo = 'data:image/webp;base64,' + base64.b64encode(LOGO.read_bytes()).decode()
    html = html.replace('{{LOGO}}', logo).replace('{{GARLAND}}', garland()).replace('{{GROUND}}', ground())
    assert '{{' not in html, 'a placeholder was left in the page'
    OUT.write_text(html, encoding='utf-8')
    print(f'wrote {OUT.relative_to(ROOT)} ({len(html.encode()) / 1024:.0f} KB)')


if __name__ == '__main__':
    main()
