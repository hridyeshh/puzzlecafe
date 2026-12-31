"""Makes public/space from the raw downloads listed in README.md.
python3 -I make.py <raw folder> <out folder> <site-packages> [part ...]   (parts: maps moons heights home milky stars planets galaxies)"""
import sys

RAW, OUT = sys.argv[1], sys.argv[2]
sys.path.append(sys.argv[3])
import csv, json, math, re, struct, zlib
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
only = sys.argv[4:]
R = Image.Resampling.LANCZOS


def save(im, name, q=55):
    im.save(f'{OUT}/{name}.avif', quality=q, speed=4)
    print(name, im.size)


def maps():
    def take(src, name, w, q=55, box=None):
        im = Image.open(f'{RAW}/{src}').convert('RGB')
        if box:
            im = im.crop(box)
        save(im.resize((w, w // 2), R), name, q)

    take('earth/day.jpg', 'earth', 4096, 58)
    take('earth/night.jpg', 'earthnight', 2048, 45)
    # Height, open water and clouds in one picture's red, green and blue.
    Image.open(f'{RAW}/earth/clouds3.jpg').convert('RGB').save(f'{OUT}/earthmore.avif', quality=62, speed=4, subsampling='4:4:4')
    # Ten degrees round the launch site at half a kilometre a pixel: 75.2 to 85.2 E, 8.7 to 18.7 N (the picture: 70 to 90, 4 to 24).
    p = 4096 / 20
    save(Image.open(f'{RAW}/earth/india.jpg').convert('RGB').crop((int(5.2 * p), int(5.3 * p), int(15.2 * p), int(15.3 * p))).resize((2048, 2048), R), 'india', 58)
    take('sss2/8k_moon.jpg', 'moon', 4096, 50)
    take('sss/8k_mercury.jpg', 'mercury', 2048, 55)
    take('sss/8k_mars.jpg', 'mars', 4096, 52)
    take('sss/2k_venus_surface.jpg', 'venus', 2048, 50)
    take('sss/4k_venus_atmosphere.jpg', 'venusclouds', 2048, 50)
    take('sss/8k_jupiter.jpg', 'jupiter', 4096, 55)
    take('sss/8k_saturn.jpg', 'saturn', 2048, 60)
    take('sss/2k_uranus.jpg', 'uranus', 1024, 60)
    take('sss/2k_neptune.jpg', 'neptune', 1024, 60)
    Image.open(f'{RAW}/sss/ring.png').resize((2048, 1), Image.Resampling.BOX).save(f'{OUT}/ring.png')


def moons():
    rng = np.random.default_rng(1)

    def fill(a, bad):
        """Where nobody has looked yet: the mean of what is known at that longitude's edge, roughened."""
        h, w, _ = a.shape
        known = a[~bad].mean(0)
        rough = np.zeros((h, w))
        for n in (6, 12, 24, 48, 96, 192):
            g = rng.normal(size=(n // 2 + 1, n))
            rough += np.asarray(Image.fromarray(g.astype('f4')).resize((w, h), Image.Resampling.BICUBIC)) / math.sqrt(n)
        rough *= a[~bad].std() / rough.std()
        soft = np.asarray(Image.fromarray((bad * 255).astype('u1')).resize((w // 16, h // 16), Image.Resampling.BOX).resize((w, h), Image.Resampling.BICUBIC)) / 255
        soft = np.clip(np.maximum(soft * 1.6 - 0.3, bad), 0, 1)[..., None]
        return a * (1 - soft) + (known + rough[..., None] * 0.7) * soft

    def one(src, name, colour=1.0, tint=(1, 1, 1), box=None, w=2048, turn=0.0, dark=8):
        im = Image.open(f'{RAW}/nasa/{src}.jpg').convert('RGB')
        if box:
            im = im.crop(box)
        a = np.asarray(im.resize((w, w // 2), R)).astype('f4')
        bad = a.max(2) < dark
        # Only what is black from there to a pole is unmapped; a dark plain is not.
        h = a.shape[0]
        bad = (np.cumprod(bad[::-1], 0)[::-1] | np.cumprod(bad, 0)).astype(bool) if bad.mean() > 0.01 else np.zeros_like(bad)
        if bad.any():
            a = fill(a, bad)
        grey = a.mean(2, keepdims=True)
        a = (grey + (a - grey) * colour) * np.array(tint)
        a = np.roll(a, int(turn * w), 1)
        save(Image.fromarray(np.clip(a, 0, 255).astype('u1')), name, 48)

    # Schenk's maps are of false colour (infrared to ultraviolet): most of it is taken out. They run from 0 W at the left to 360 W... see README.
    for src, name in (('PIA18434', 'dione'), ('PIA18435', 'enceladus'), ('PIA18436', 'iapetus'), ('PIA18437', 'mimas'), ('PIA18438', 'rhea'), ('PIA18439', 'tethys')):
        one(src, name, 0.12)
    one('PIA18668', 'triton', 0.35, (1.02, 0.98, 0.95))
    one('PIA11707', 'pluto', 0.8)
    one('PIA19866', 'charon', 0, (1, 0.97, 0.94))
    im = Image.open(f'{RAW}/nasa/PIA19658.jpg').convert('L')
    a = np.asarray(im)
    s = (a.shape[1] / 380, a.shape[0] / 211)  # the frame round Titan's map, from the sheet
    one('PIA19658', 'titan', 0, (1.0, 0.72, 0.42), (int(18.5 * s[0]), int(20.5 * s[1]), int(367 * s[0]), int(194 * s[1])), dark=2)


def heights():
    def out(a, name):
        h, w = 512, 1024
        im = Image.fromarray(a.astype('f4')).resize((w, h), Image.Resampling.BOX)
        b = np.asarray(im)
        print(name, 'm from', round(float(b.min())), 'to', round(float(b.max())))
        np.clip(b, -32768, 32767).astype('<i2').tofile(f'{OUT}/{name}.bin')

    # Both run from 0 E at the left to 360 E: turned so that 180 W is at the left, as in the pictures.
    out(np.roll(np.fromfile(f'{RAW}/moon/ldem4.img', '<i2').reshape(720, 1440) * 0.5, 720, 1), 'moon')
    out(np.roll(np.fromfile(f'{RAW}/mars/megt.img', '>i2').reshape(720, 1440).astype('f4'), 720, 1), 'mars')
    # Earth's come from a picture: heights in red, how rough it shines in green (the sea is smooth).
    more = np.asarray(Image.open(f'{RAW}/earth/clouds3.jpg').convert('RGB')).astype('f4')
    out(np.where(more[..., 1] > 110, 25 + more[..., 0] / 255 * 6500, -120), 'earth')


def home():
    # The country round the launch site (home.mjs made it).
    for k in (0, 1):
        save(Image.open(f'{RAW}/home/home{k}.ppm'), f'home{k}', 60 if k else 66)
    open(f'{OUT}/home.bin', 'wb').write(b''.join(open(f'{RAW}/home/home{k}.bin', 'rb').read() for k in (0, 1)))


def exr(path):
    """A scanline EXR of half floats, zip-compressed: [height, width, RGB]."""
    d = open(path, 'rb').read()
    o, head = 8, {}
    while d[o]:
        name, kind = [d[o:].split(b'\0', 2)[k].decode() for k in (0, 1)]
        o += len(name) + len(kind) + 2
        n = struct.unpack_from('<i', d, o)[0]
        head[name] = d[o + 4:o + 4 + n]
        o += 4 + n
    o += 1
    x0, y0, x1, y1 = struct.unpack('<4i', head['dataWindow'])
    w, h = x1 - x0 + 1, y1 - y0 + 1
    names = [c.decode() for c in re.findall(rb'([A-Za-z.]+)\0(?:.{16})', head['channels'], re.S)]
    lines = {3: 16, 2: 1}[head['compression'][0]]
    img = np.zeros((h, len(names), w), '<f2')
    for at in struct.unpack_from(f'<{-(-h // lines)}Q', d, o):
        y, n = struct.unpack_from('<ii', d, at)
        rows = min(lines, h - (y - y0))
        size = rows * len(names) * w * 2
        raw = d[at + 8:at + 8 + n]
        if n < size:
            b = np.frombuffer(zlib.decompress(raw), 'u1').astype('i8')
            b[1:] -= 128
            b = (np.cumsum(b) & 255).astype('u1')
            half = (len(b) + 1) // 2
            both = np.empty(len(b), 'u1')
            both[0::2], both[1::2] = b[:half], b[half:]
            raw = both.tobytes()
        img[y - y0:y - y0 + rows] = np.frombuffer(raw, '<f2').reshape(rows, len(names), w)
    return np.stack([img[:, names.index(c)] for c in 'RGB'], 2).astype('f4')


def milky():
    a = exr(f'{RAW}/milky/milkyway_4k.exr')
    top = np.percentile(a.max(2), 99.95)
    print('milky way', a.shape, 'max', a.max(), 'taken as white', top)
    b = np.clip(a / top, 0, 1)
    save(Image.fromarray((np.where(b <= 0.0031308, b * 12.92, 1.055 * b ** (1 / 2.4) - 0.055) * 255 + 0.5).astype('u1')), 'milkyway', 62)


def stars():
    rows = list(csv.DictReader(open(f'{RAW}/stars/hyg.csv')))
    rows = [r for r in rows if r['id'] != '0']
    a = np.zeros(len(rows), dtype=[('p', '<f4', 3), ('m', '<i2'), ('c', '<i2')])
    names = []
    for k, r in enumerate(rows):
        a[k] = ((float(r['x']), float(r['y']), float(r['z'])), round(float(r['absmag']) * 100), round(float(r['ci'] or 0.6) * 1000))
        title = r['proper'] or (r['bf'].strip() and re.sub(r' +', ' ', r['bf'].strip())) or ''
        if title:
            names.append([k, title, r['spect'], r['var']] if r['var'] else [k, title, r['spect']])
    a.tofile(f'{OUT}/stars.bin')
    json.dump(names, open(f'{OUT}/starnames.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    print('stars', len(a), 'named', len(names))


def planets():
    def n(s, digits=4):
        return None if not s else float(f'{float(s):.{digits}g}')

    hosts = {}
    for r in csv.DictReader(open(f'{RAW}/exo/planets.csv')):
        if not r['sy_dist']:
            continue
        h = hosts.setdefault(r['hostname'], [r['hostname'], round(float(r['ra']), 4), round(float(r['dec']), 4), n(r['sy_dist'], 5), n(r['st_teff']), n(r['st_rad']), n(r['st_mass']), []])
        for k, key in ((4, 'st_teff'), (5, 'st_rad'), (6, 'st_mass')):
            h[k] = h[k] or n(r[key])
        name = r['pl_name']
        h[7].append([name[len(r['hostname']):].strip() if name.startswith(r['hostname']) else name, n(r['pl_orbsmax']), n(r['pl_orbper']), n(r['pl_orbeccen'], 3), n(r['pl_rade']), n(r['pl_bmasse']), n(r['pl_eqt'])])
    json.dump(list(hosts.values()), open(f'{OUT}/exoplanets.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    print('planets', sum(len(h[7]) for h in hosts.values()), 'round', len(hosts), 'stars')


def galaxies():
    # Measured distances (Mpc) where the speed says nothing: the nearest move about more than space expands between us.
    near = {'M31': 0.77, 'M33': 0.86, 'M32': 0.76, 'M110': 0.82, 'M81': 3.6, 'M82': 3.5, 'M83': 4.6, 'M101': 6.4, 'M51a': 8.6, 'M51b': 8.6, 'M104': 9.6, 'M87': 16.4, 'M94': 4.7, 'M64': 5.3, 'M106': 7.6, 'M63': 8.9, 'NGC 5128': 3.8, 'NGC 253': 3.5, 'NGC 300': 1.9, 'NGC 2403': 3.2, 'NGC 55': 1.9, 'IC 342': 3.3, 'NGC 4945': 3.7, 'NGC 6822': 0.5, 'IC 10': 0.75, 'NGC 185': 0.62, 'NGC 147': 0.68, 'NGC 891': 9.8, 'NGC 4565': 12, 'NGC 1300': 18.8, 'NGC 1365': 17.2, 'NGC 6946': 7.7}
    known = {'M31': 'Andromeda (M31)', 'M33': 'Triangulum (M33)', 'M81': "Bode's Galaxy (M81)", 'M82': 'Cigar Galaxy (M82)', 'M83': 'Southern Pinwheel (M83)', 'M101': 'Pinwheel Galaxy (M101)', 'NGC 5457': 'Pinwheel Galaxy (M101)', 'M51a': 'Whirlpool Galaxy (M51)', 'M104': 'Sombrero Galaxy (M104)', 'M87': 'Virgo A (M87)', 'M64': 'Black Eye Galaxy (M64)', 'M63': 'Sunflower Galaxy (M63)', 'NGC 5128': 'Centaurus A', 'NGC 253': 'Sculptor Galaxy', 'NGC 4565': 'Needle Galaxy', 'NGC 6946': 'Fireworks Galaxy'}
    rows = [r for r in json.load(open(f'{RAW}/gal3/rows.json')) if r[6] > -2_000_000]
    # The two nearest are too wide for the catalogue.
    rows += [[80.89, -69.76, -0.4, 4.24, 0.85, '9', 0, 'Large Magellanic Cloud'], [13.19, -72.83, 1.6, 3.98, 0.6, '9', 0, 'Small Magellanic Cloud']]
    near |= {'Large Magellanic Cloud': 0.05, 'Small Magellanic Cloud': 0.062}
    a = np.zeros(len(rows), dtype=[('p', '<f4', 3), ('k', 'u1'), ('ba', 'u1'), ('t', 'i1'), ('size', 'u1')])
    names = []
    for k, (ra, dec, mag, size, ba, kind, cz, name) in enumerate(rows):
        # Two great ones go by their numbers only.
        name = {'14031253+5420561': 'M101'}.get(name, 'NGC 1365' if abs(ra - 53.4015) < 0.02 and abs(dec + 36.1404) < 0.02 else name)
        name = re.sub(r'^MESSIER_0*', 'M', name)
        name = re.sub(r'^(NGC|IC)_0*', r'\1 ', name)
        d = near.get(name) or max(2.0, cz / 70)
        al, de = math.radians(ra), math.radians(dec)
        # Its kind on Hubble's fork (−6 round, 0 lens, 1 to 9 spirals ever more open, 10 irregular); 100: nobody has said.
        t = re.match(r'-?\d+', kind or '')
        t = int(t.group(0)) if t else 100
        t = 10 if t in (11, 12, 15, 16) else 4 if t == 20 else 100 if t > 10 else max(-6, t)
        # Its radius in kiloparsecs, from the angle it covers (2MASS total semi-major axis, arcseconds).
        kpc = min(80, max(1, d * 1000 * math.radians(10 ** min(size, 4) / 3600))) if size == size else 12
        a[k] = ((d * math.cos(de) * math.cos(al), d * math.cos(de) * math.sin(al), d * math.sin(de)), min(255, max(0, round(mag * 16))) if mag == mag else 180, round(255 * (ba if ba == ba and ba > 0 else 0.6)), t, round(kpc * 3))
        if name in known or name in near or re.match(r'(NGC |IC |M)\d+$', name):
            names.append([k, known.get(name, name)])
    a.tofile(f'{OUT}/galaxies.bin')
    json.dump(names, open(f'{OUT}/galaxynames.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    print('galaxies', len(a), 'named', len(names), 'known', [n[1] for n in names if n[1][0] not in 'NIM'])


for f in (maps, moons, heights, home, milky, stars, planets, galaxies):
    if not only or f.__name__ in only:
        f()
