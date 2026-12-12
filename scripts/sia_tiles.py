#!/usr/bin/env python3
"""
KeyFlight Prep — transforme une carte aéronautique PDF du SIA (Lambert 93) en tuiles de carte web.

Fonctionnement, entièrement automatique :
  1. Lit le carroyage vectoriel du PDF : méridiens (droites qui convergent vers l'apex du cône Lambert)
     et tangentes des parallèles, tracés en limite de feuille.
  2. En déduit le calage exact de chaque feuille (apex, échelle, latitudes) — aucun point saisi à la main.
  3. Rend chaque feuille en haute résolution, masque les colonnes de légende (grands panneaux blancs).
  4. Reprojette en Web Mercator et écrit des tuiles WebP {z}/{x}/{y}.webp, puis les niveaux inférieurs.

Usage : python3 scripts/sia_tiles.py <carte.pdf> <dossier_sortie> [--zmin 7] [--zmax 12]
Licence des cartes : Licence Ouverte du SIA (produits numériques en libre disposition).
"""
import argparse, json, math, os, re, sys, time
import numpy as np
import cv2
import pymupdf as fitz
from pyproj import Transformer

# ---------------- Lambert 93 (RGF93, GRS80) ----------------
E = 0.0818191910428158
A_GRS80 = 6378137.0
def _m(lat): p = math.radians(lat); return math.cos(p) / math.sqrt(1 - (E * math.sin(p)) ** 2)
def _iso(lat):
    p = math.radians(lat)
    return math.log(math.tan(math.pi / 4 + p / 2) * ((1 - E * math.sin(p)) / (1 + E * math.sin(p))) ** (E / 2))
N = (math.log(_m(44)) - math.log(_m(49))) / (_iso(49) - _iso(44))
C = A_GRS80 * _m(44) / N * math.exp(N * _iso(44))
def rho(lat): return C * math.exp(-N * _iso(lat))
X0, Y_APEX = 700000.0, 6600000.0 + rho(46.5)
WGS_TO_L93 = Transformer.from_crs(4326, 2154, always_xy=True)
L93_TO_WGS = Transformer.from_crs(2154, 4326, always_xy=True)


def graticule(page):
    """Segments fins sombres prolongés hors de la feuille : méridiens (haut/bas) et parallèles (gauche/droite)."""
    W, H = page.rect.width, page.rect.height
    mer, par = [], []
    for d in page.get_drawings():
        col, w = d.get('color'), d.get('width') or 0
        if not col or max(col) > 0.3 or not (0.15 < w < 0.6):
            continue
        for it in d['items']:
            if it[0] != 'l':
                continue
            p, q = (it[1].x, it[1].y), (it[2].x, it[2].y)
            if math.hypot(q[0] - p[0], q[1] - p[1]) < 150:
                continue
            ang = math.degrees(math.atan2(q[0] - p[0], q[1] - p[1])) % 180
            if (ang < 4 or ang > 176) and (min(p[1], q[1]) < 0 or max(p[1], q[1]) > H):
                mer.append((p, q))
            elif 84 < ang < 96 and (min(p[0], q[0]) < 0 or max(p[0], q[0]) > W):
                par.append((p, q))
    def uniq(L):
        out = []
        for s in L:
            if not any(np.allclose(s, t, atol=0.5) for t in out):
                out.append(s)
        return out
    return uniq(mer), uniq(par)


def calibrate(page):
    mer, par = graticule(page)
    if len(mer) < 3 or len(par) < 2:
        raise RuntimeError(f'carroyage introuvable (méridiens {len(mer)}, parallèles {len(par)})')
    A, b = [], []
    for p, q in mer:
        dx, dy = q[0] - p[0], q[1] - p[1]; L = math.hypot(dx, dy)
        nx, ny = -dy / L, dx / L
        A.append([nx, ny]); b.append(nx * p[0] + ny * p[1])
    apex = np.linalg.lstsq(np.array(A), np.array(b), rcond=None)[0]
    ax, ay = float(apex[0]), float(apex[1])
    resid = max(abs(np.dot(a, apex) - bb) for a, bb in zip(A, b))
    # longitudes des méridiens d'après leur angle (contrôle : multiples de 30')
    lons = [3 + math.degrees(math.atan2((p[0] + q[0]) / 2 - ax, (p[1] + q[1]) / 2 - ay)) / N for p, q in mer]
    lon_err = max(abs(l * 2 - round(l * 2)) / 2 for l in lons)
    # parallèles : distance apex -> tangente = rho(lat) / S
    ds = sorted(abs((ax - p[0]) * (q[1] - p[1]) - (ay - p[1]) * (q[0] - p[0])) / math.hypot(q[0] - p[0], q[1] - p[1]) for p, q in par)
    groups = []
    for d in ds:
        if groups and abs(d - groups[-1][-1]) < 2: groups[-1].append(d)
        else: groups.append([d])
    dd = [float(np.mean(g)) for g in groups]
    best = None
    for step in (0.5, 1.0, 1 / 3, 0.25):
        for k in range(int(40 / step), int(56 / step) + 1):
            lat0 = k * step
            lats = [lat0 - step * i for i in range(len(dd))]
            S = np.array([rho(la) / d for la, d in zip(lats, dd)])
            score = S.std() / S.mean()
            if best is None or score < best[0]:
                best = (score, lats, float(S.mean()), step)
    score, lats, S, step = best
    return dict(apex=[ax, ay], S=S, scale=S / (0.0254 / 72), lats=lats, mer_resid=float(resid),
                lon_err=float(lon_err), s_rel_std=float(score), n_mer=len(mer), n_par=len(par))


def legend_panels(page):
    """Grands panneaux blancs pleins (colonnes de légende) à exclure."""
    W, H = page.rect.width, page.rect.height
    out = []
    for d in page.get_drawings():
        f, r = d.get('fill'), d['rect']
        if f and min(f) > 0.97 and r.height > 0.5 * H and r.width > 0.05 * W:
            out.append([r.x0, r.y0, r.x1, r.y1])
    return out


def page_to_lonlat(cal, u, v):
    ax, ay = cal['apex']; S = cal['S']
    return L93_TO_WGS.transform(X0 + (u - ax) * S, Y_APEX - (v - ay) * S)


def lonlat_to_page(cal, lon, lat):
    ax, ay = cal['apex']; S = cal['S']
    x, y = WGS_TO_L93.transform(lon, lat)
    return ax + (x - X0) / S, ay + (Y_APEX - y) / S


def tile_bounds(z, x, y):
    n = 2 ** z
    lon0 = x / n * 360 - 180; lon1 = (x + 1) / n * 360 - 180
    lat0 = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + 1) / n))))
    lat1 = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))
    return lon0, lat0, lon1, lat1


def lonlat_to_tile(lon, lat, z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def upsample(g):
    """Interpolation bilinéaire exacte d'une grille GxG (valeurs aux pixels 0..255) vers 256x256."""
    G = g.shape[0]
    t = np.arange(256) * (G - 1) / 255.0
    i0 = np.minimum(t.astype(int), G - 2); f = t - i0
    a = g[:, i0] * (1 - f) + g[:, i0 + 1] * f
    return (a[i0, :] * (1 - f)[:, None] + a[i0 + 1, :] * f[:, None]).astype(np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pdf'); ap.add_argument('out')
    ap.add_argument('--zmin', type=int, default=7); ap.add_argument('--zmax', type=int, default=12)
    ap.add_argument('--render', type=float, default=4.0, help='pixels par point PDF (4 = 288 dpi)')
    ap.add_argument('--quality', type=int, default=86)
    args = ap.parse_args()
    t0 = time.time()
    doc = fitz.open(args.pdf)
    # feuilles de carte = pages assez grandes
    sheets = []
    for i, page in enumerate(doc):
        if page.rect.width < 1000:
            continue
        cal = calibrate(page)
        ok = cal['mer_resid'] < 5 and cal['lon_err'] < 0.01 and cal['s_rel_std'] < 1e-3
        print(f"feuille p{i+1}: échelle 1/{cal['scale']:.0f}, parallèles {cal['lats']}, "
              f"résidu méridiens {cal['mer_resid']:.2f} pt, écart longitude {cal['lon_err']:.4f}°, cohérence {cal['s_rel_std']:.1e}"
              + ('' if ok else '  ⚠ CALAGE DOUTEUX'))
        if not ok:
            sys.exit(f'Calage refusé pour la page {i+1} : vérifier le PDF')
        sheets.append(dict(index=i, page=page, cal=cal, legend=legend_panels(page)))
    if not sheets:
        sys.exit('Aucune feuille de carte trouvée')

    # rendu haute résolution + masque de validité
    for sh in sheets:
        pg = sh['page']; k = args.render
        pix = pg.get_pixmap(matrix=fitz.Matrix(k, k), alpha=False)
        img = np.frombuffer(pix.samples, np.uint8).reshape(pix.h, pix.w, pix.n)[:, :, :3]
        sh['img'] = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
        mask = np.full((pix.h, pix.w), 255, np.uint8)
        for x0, y0, x1, y1 in sh['legend']:
            cv2.rectangle(mask, (int(x0 * k) - 2, int(y0 * k) - 2), (int(x1 * k) + 2, int(y1 * k) + 2), 0, -1)
        b = int(3 * k)  # liseré de bord
        mask[:b, :] = 0; mask[-b:, :] = 0; mask[:, :b] = 0; mask[:, -b:] = 0
        sh['mask'] = mask
        print(f"  rendu p{sh['index']+1}: {pix.w}x{pix.h} px ({time.time()-t0:.0f} s)")

    # emprise géographique
    lons, lats = [], []
    for sh in sheets:
        W, H = sh['page'].rect.width, sh['page'].rect.height
        for u, v in ((0, 0), (W, 0), (0, H), (W, H), (W / 2, 0), (W / 2, H)):
            lo, la = page_to_lonlat(sh['cal'], u, v); lons.append(lo); lats.append(la)
    bounds = [min(lons), min(lats), max(lons), max(lats)]

    # tuiles au zoom max par reprojection
    z = args.zmax; G = 17
    tx0, ty0 = lonlat_to_tile(bounds[0], bounds[3], z); tx1, ty1 = lonlat_to_tile(bounds[2], bounds[1], z)
    made = set(); written = 0
    for tx in range(int(tx0), int(tx1) + 1):
        for ty in range(int(ty0), int(ty1) + 1):
            lo0, la0, lo1, la1 = tile_bounds(z, tx, ty)
            gx = np.linspace(0, 255, G); gy = np.linspace(0, 255, G)
            n = 2 ** z
            LON = np.tile((tx + (gx + 0.5) / 256) / n * 360 - 180, (G, 1))
            LAT = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (ty + (gy[:, None] + 0.5) / 256) / n)))) * np.ones((1, G))
            out = np.zeros((256, 256, 4), np.uint8)
            for sh in sheets:  # la première feuille a priorité, les suivantes complètent
                U, V = lonlat_to_page(sh['cal'], LON, LAT)
                k = args.render
                mx = upsample(np.asarray(U) * k)
                my = upsample(np.asarray(V) * k)
                m = cv2.remap(sh['mask'], mx, my, cv2.INTER_NEAREST, borderValue=0)
                todo = (m > 0) & (out[:, :, 3] == 0)
                if not todo.any():
                    continue
                px = cv2.remap(sh['img'], mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
                out[todo, :3] = px[todo]; out[todo, 3] = 255
            if out[:, :, 3].any():
                d = os.path.join(args.out, str(z), str(tx)); os.makedirs(d, exist_ok=True)
                cv2.imwrite(os.path.join(d, f'{ty}.webp'), out, [cv2.IMWRITE_WEBP_QUALITY, args.quality])
                made.add((tx, ty)); written += 1
    print(f'  zoom {z}: {written} tuiles ({time.time()-t0:.0f} s)')

    # niveaux inférieurs : assemblage 2x2 puis réduction
    for z in range(args.zmax - 1, args.zmin - 1, -1):
        parents = {(x // 2, y // 2) for x, y in made}
        newmade = set()
        for px_, py_ in parents:
            canvas = np.zeros((512, 512, 4), np.uint8)
            for dx in (0, 1):
                for dy in (0, 1):
                    f = os.path.join(args.out, str(z + 1), str(px_ * 2 + dx), f'{py_ * 2 + dy}.webp')
                    if os.path.exists(f):
                        t = cv2.imread(f, cv2.IMREAD_UNCHANGED)
                        if t is not None and t.ndim == 3 and t.shape[2] == 3:  # tuile pleine écrite sans canal alpha
                            t = np.dstack([t, np.full(t.shape[:2], 255, np.uint8)])
                        if t is not None and t.ndim == 3 and t.shape[2] == 4:
                            canvas[dy * 256:(dy + 1) * 256, dx * 256:(dx + 1) * 256] = t
            # réduction en tenant compte de la transparence
            a = canvas[:, :, 3:4].astype(np.float32) / 255
            pre = canvas[:, :, :3].astype(np.float32) * a
            pre_s = cv2.resize(pre, (256, 256), interpolation=cv2.INTER_AREA)
            a_s = cv2.resize(a, (256, 256), interpolation=cv2.INTER_AREA)[:, :, None]
            rgb = np.where(a_s > 0, pre_s / np.maximum(a_s, 1e-6), 0)
            t = np.dstack([rgb, a_s * 255]).clip(0, 255).astype(np.uint8)
            t[:, :, 3] = np.where(t[:, :, 3] > 127, 255, 0)
            if t[:, :, 3].any():
                d = os.path.join(args.out, str(z), str(px_)); os.makedirs(d, exist_ok=True)
                cv2.imwrite(os.path.join(d, f'{py_}.webp'), t, [cv2.IMWRITE_WEBP_QUALITY, args.quality])
                newmade.add((px_, py_))
        made = newmade
        print(f'  zoom {z}: {len(made)} tuiles')

    # métadonnées : édition lue sur la couverture
    cover = doc[0].get_text()
    m = re.search(r'en vigueur\s*:\s*([0-9]{1,2}\s+\w+\s+[0-9]{4})', cover)
    title = ' '.join(l.strip() for l in cover.splitlines()[:2] if l.strip())
    meta = dict(title=title, in_force=m.group(1) if m else None, source=os.path.basename(args.pdf),
                bounds=[round(v, 5) for v in bounds], zmin=args.zmin, zmax=args.zmax,
                scale=round(sheets[0]['cal']['scale']), built=time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
                licence='Licence Ouverte — Service de l’information aéronautique (SIA)')
    json.dump(meta, open(os.path.join(args.out, 'meta.json'), 'w'), ensure_ascii=False, indent=1)
    print('terminé :', json.dumps(meta, ensure_ascii=False), f'({time.time()-t0:.0f} s)')


if __name__ == '__main__':
    main()
