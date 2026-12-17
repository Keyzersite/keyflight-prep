#!/usr/bin/env python3
"""KeyFlight Prep : table de calage des cartes VAC du SIA (data/vac-geo.json).

Pour chaque aérodrome français (data/aerodromes.json), télécharge la VAC du cycle AIRAC en vigueur,
repère sur chaque page APP / ATT / GMC les graduations du cadre (degrés et minutes), ajuste
latitude = a + b·y et longitude = a + b·x, trouve le cadre de la carte, et vérifie que le point de
référence de l'aérodrome tombe bien dans le cadre. Le site s'en sert pour caler la VAC sur la carte.
Lit aussi le tableau des distances déclarées (TODA, ASDA, LDA) pour les performances.

Besoins : poppler-utils (pdftotext, pdftoppm, pdfinfo) et Pillow.
Usage : python3 scripts/vac-geo.py   (lancé chaque semaine par .github/workflows/vac-geo.yml)
"""
import re, sys, subprocess, html, json, os, math, tempfile, urllib.request, datetime
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = tempfile.mkdtemp(prefix='vac-')
ADS = {a['i']: a for a in json.load(open(os.path.join(ROOT, 'data', 'aerodromes.json')))}

def airac(offset=0):
    ref = datetime.datetime(2026, 11, 26, tzinfo=datetime.timezone.utc)
    n = math.floor((datetime.datetime.now(datetime.timezone.utc) - ref).total_seconds() / (28 * 86400)) + offset
    d = ref + datetime.timedelta(days=28 * n)
    return d.strftime('%d_') + ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][d.month - 1] + d.strftime('_%Y')

def download(icao, cyc):
    url = f'https://www.sia.aviation-civile.gouv.fr/media/dvd/eAIP_{cyc}/Atlas-VAC/PDF_AIPparSSection/VAC/AD/AD-2.{icao}.pdf'
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'KeyFlightPrep/1.0 (personal flight planning tool)'})
        data = urllib.request.urlopen(req, timeout=60).read()
        if data[:4] == b'%PDF':
            open(os.path.join(TMP, icao + '.pdf'), 'wb').write(data); return True
    except Exception:
        pass
    return False

def words(pdf, page):
    out = subprocess.run(['pdftotext', '-f', str(page), '-l', str(page), '-bbox', pdf, '-'], capture_output=True, text=True).stdout
    return [(float(m[1]), float(m[2]), float(m[3]), float(m[4]), html.unescape(m[5])) for m in re.finditer(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>', out)]
def npages(pdf):
    o = subprocess.run(['pdfinfo', pdf], capture_output=True, text=True).stdout
    return int(re.search(r'Pages:\s+(\d+)', o)[1]), [float(x) for x in re.search(r'Page size:\s+([\d.]+) x ([\d.]+)', o).groups()]
def ticks(W):
    lat, lon = [], []
    for (x0, y0, x1, y1, t) in W:
        m = re.fullmatch(r'(4[1-9]|5[01])°', t)
        if m:
            c = [(b0, u) for (a0, b0, a1, b1, u) in W if re.fullmatch(r"\d{2}['’\x92]?", u) and abs(a0 - x0) < 4 and 0 < b0 - y0 < 14 and int(u[:2]) < 60]
            if c: lat.append({'v': int(m[1]) + int(c[0][1][:2]) / 60, 'p': (y1 + c[0][0]) / 2, 'lx': x0})
        m = re.fullmatch(r'(0\d\d)°', t)
        if m:
            c = [(a0, u) for (a0, b0, a1, b1, u) in W if re.fullmatch(r"\d{2}['’\x92]?", u) and abs(b0 - y0) < 3 and -1 < a0 - x1 < 8 and int(u[:2]) < 60]
            if c: lon.append({'v': int(m[1]) + int(c[0][1][:2]) / 60, 'p': (x1 + c[0][0]) / 2, 'ly': y1})
    return lat, lon
def fit1(u):
    n = len(u); sp = sum(q['p'] for q in u); sv = sum(q['v'] for q in u); spp = sum(q['p'] ** 2 for q in u); spv = sum(q['p'] * q['v'] for q in u)
    den = n * spp - sp * sp
    if den == 0: return None
    b = (n * spv - sp * sv) / den; a = (sv - b * sp) / n
    return {'a': a, 'b': b, 'res': max(abs(a + b * q['p'] - q['v']) for q in u), 'n': n}
def fit(pts):
    # moindres carrés robustes : on retire le point le plus aberrant tant que l'écart dépasse 0,002°
    u = list(pts)
    while len(u) >= 2:
        f = fit1(u)
        if not f: return None
        if f['res'] < 0.002 and len({round(q['v'], 5) for q in u}) >= 2: return f
        if len(u) == 2: return None
        worst = max(u, key=lambda q: abs(f['a'] + f['b'] * q['p'] - q['v'])); u.remove(worst)
    return None
def frame(pdf, page, lat, lon, size):
    dpi = 100; s = dpi / 72
    base = os.path.join(TMP, 'r_' + os.path.basename(pdf)[:4] + '_' + str(page))
    subprocess.run(['pdftoppm', '-f', str(page), '-l', str(page), '-r', str(dpi), '-gray', '-singlefile', pdf, base], check=True)
    im = Image.open(base + '.pgm'); im.load(); os.remove(base + '.pgm'); W, H = im.size; px = im.load()
    def rowdark(y): return sum(1 for x in range(0, W, 2) if px[x, y] < 80) * 2 / W
    def coldark(x): return sum(1 for y in range(0, H, 2) if px[x, y] < 80) * 2 / H
    top, bot, left, right = None, None, None, None
    for y in range(int(min(q['p'] for q in lat) * s), 0, -1):
        if rowdark(y) > 0.5: top = y; break
    for y in range(int(max(q['ly'] for q in lon) * s), H):
        if rowdark(y) > 0.5: bot = y; break
    for x in range(int(min(q['lx'] for q in lat) * s), 0, -1):
        if coldark(x) > 0.4: left = x; break
    for x in range(int(W * 0.6), W):
        if coldark(x) > 0.4: right = x; break
    if None in (top, bot, left, right): return None
    m = 2.5
    return [round(left / s + m, 1), round(top / s + m, 1), round(right / s - m, 1), round(bot / s - m, 1)]
def kind_of(W, icao):
    txt = ' '.join(w[4] for w in W if w[1] < 60)
    m = re.search(r'AD\s*2\s+' + icao + r'\s+([A-Z]{3,4})\s*(\d{2})', txt)
    return (m[1] + ' ' + m[2]) if m else ''
# distances déclarées (TORA/TODA/ASDA/LDA) lues dans le tableau de la VAC
VAL = re.compile(r"\d{2,4}(?: ?\(\d\))?|\(\d\)|(?<!\S)-(?!\S)")
def parse_val(x):
    m = re.match(r'(\d+)', x)
    return {'v': int(m[1]) if m else None, 'f': bool(re.search(r'\(\d\)', x))}
def declared(pdf, n):
    for p in range(1, n + 1):
        t = subprocess.run(['pdftotext', '-layout', '-f', str(p), '-l', str(p), pdf, '-'], capture_output=True, text=True).stdout
        lines = t.splitlines()
        for i, line in enumerate(lines):
            if not (re.search(r'\bRWY\b', line) and 'TODA' in line and 'LDA' in line): continue
            hasTora = 'TORA' in line
            ncol = 4 if hasTora else 3
            rows, notes, miss = [], [], 0
            for s in lines[i + 1:i + 40]:
                s = s.replace('←', ' ').replace('→', ' ').strip()
                if re.match(r'^(Aides|Consignes|Lighting|Remarques|Gestion)', s): break
                if re.match(r'^\(\d\)', s): notes.append(re.sub(r'\s+', ' ', s)); continue
                m = re.match(r'^(\d{2}[LRC]?)\s+(?:(\d{3})\s+)?(.*)$', s)
                if not m or (not hasTora and not m[2]):
                    miss += 1
                    if rows and miss > 4: break
                    continue
                vals = VAL.findall(re.sub(r'\b\d+(?:[.,]\d+)?\s*x\s*\d+', ' ', m[3]))
                if len(vals) < ncol: continue
                v = [parse_val(x) for x in vals[-ncol:]]
                if hasTora: r = {'id': m[1], 'tora': v[0]['v'], 'toda': v[1]['v'], 'asda': v[2]['v'], 'lda': v[3]['v']}
                else: r = {'id': m[1], 'toda': v[0]['v'], 'asda': v[1]['v'], 'lda': v[2]['v']}
                if any(x['f'] for x in v): r['f'] = 1
                if not any(x.get('id') == r['id'] for x in rows): rows.append(r)
            if rows: return {'r': rows, 'n': notes[:4]}
    return None
def run(icao):
    pdf = os.path.join(TMP, icao + '.pdf')
    n, size = npages(pdf); out = {'pages': [], 'n': n, 'size': size}
    try: out['dd'] = declared(pdf, n)
    except Exception: out['dd'] = None
    ad = ADS.get(icao)
    for p in range(1, n + 1):
        W = words(pdf, p); k = kind_of(W, icao); e = {'n': p, 'k': k}
        if k[:3] in ('APP', 'ATT', 'GMC'):
            lat, lon = ticks(W)
            if ad:
                lat = [q for q in lat if abs(q['v'] - ad['la']) < 0.35]
                # longitudes ouest : signe d'après la position par rapport au méridien 0 et au terrain
                if ad['lo'] < 0.4:
                    zero = [q['p'] for q in lon if q['v'] == 0]
                    for q in lon:
                        if zero: q['v'] = -q['v'] if q['p'] < zero[0] - 1 else q['v']
                        elif ad['lo'] < 0: q['v'] = -q['v']
                lon = [q for q in lon if abs(q['v'] - ad['lo']) < 0.5]
            fy, fx = fit(lat), fit(lon); approx = False
            # une seule graduation sur un axe : échelle déduite de l'autre axe (carte conforme)
            if fx and not fy and len(lat) >= 1 and fx['b'] > 0:
                q = lat[0]; c = math.cos(math.radians(q['v'])); bb = -fx['b'] * c; fy = {'a': q['v'] - bb * q['p'], 'b': bb, 'res': 0}; approx = True
            elif fy and not fx and len(lon) >= 1 and fy['b'] < 0:
                q = lon[0]; latm = fy['a'] + fy['b'] * size[1] / 2; c = math.cos(math.radians(latm)); bb = -fy['b'] / c; fx = {'a': q['v'] - bb * q['p'], 'b': bb, 'res': 0}; approx = True
            ok = fy and fx and fy['b'] < 0 and fx['b'] > 0 and fy['res'] < 0.003 and fx['res'] < 0.003
            if ok:
                latMid = fy['a'] + fy['b'] * size[1] / 2; ratio = fx['b'] * math.cos(math.radians(latMid)) / -fy['b']
                ok = 0.85 < ratio < 1.15
            if ok:
                fr = frame(pdf, p, lat, lon, size)
                if fr:
                    la0, la1 = fy['a'] + fy['b'] * fr[3], fy['a'] + fy['b'] * fr[1]; lo0, lo1 = fx['a'] + fx['b'] * fr[0], fx['a'] + fx['b'] * fr[2]
                    inside = ad and la0 - 0.02 < ad['la'] < la1 + 0.02 and lo0 - 0.03 < ad['lo'] < lo1 + 0.03
                    if inside:
                        e.update({'fy': [round(fy['a'], 7), round(fy['b'], 9)], 'fx': [round(fx['a'], 7), round(fx['b'], 9)], 'fr': fr, 'r': round(ratio, 3)})
                        if approx: e['ap'] = 1
                    else: e['why'] = 'ARP hors cadre'
                else: e['why'] = 'cadre'
            else: e['why'] = 'graduations'
        out['pages'].append(e)
    return out

def main():
    icaos = sorted(k for k in ADS if re.fullmatch(r'LF[A-Z]{2}', k))
    cyc = airac(0)
    with ThreadPoolExecutor(8) as ex: ok = list(ex.map(lambda i: download(i, cyc), icaos))
    if sum(ok) < 50:  # cycle pas encore publié : cycle précédent
        cyc = airac(-1)
        with ThreadPoolExecutor(8) as ex: ok = list(ex.map(lambda i: download(i, cyc), icaos))
    got = [i for i, o in zip(icaos, ok) if o]
    print(f'{len(got)} VAC téléchargées (AIRAC {cyc})')
    def one(icao):
        try: return icao, run(icao)
        except Exception as e: return icao, None
    out = {'airac': cyc, 'ad': {}}
    with ThreadPoolExecutor(os.cpu_count() or 4) as ex:
        for icao, v in ex.map(one, got):
            if not v: continue
            P = []
            for p in v['pages']:
                e = {'k': p['k']}
                if 'fy' in p and 0.93 < p['r'] < 1.07:
                    e.update({'fy': p['fy'], 'fx': p['fx'], 'fr': p['fr']})
                    if p.get('ap'): e['ap'] = 1
                P.append(e)
            out['ad'][icao] = {'n': v['n'], 's': [round(x, 1) for x in v['size']], 'p': P}
            if v.get('dd'): out['ad'][icao]['d'] = v['dd']
    n = sum(1 for a in out['ad'].values() if any('fy' in p for p in a['p']))
    print(f'{n} aérodromes avec au moins une page calée, {sum(1 for a in out["ad"].values() if a.get("d"))} avec les distances déclarées')
    if n < 100: sys.exit('Trop peu de VAC calées : table non remplacée')
    json.dump(out, open(os.path.join(ROOT, 'data', 'vac-geo.json'), 'w'), separators=(',', ':'))

if __name__ == '__main__':
    main()
