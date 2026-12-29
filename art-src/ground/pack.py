# Packs the ground's CC0 PBR maps (README.md) into public/ground/<name>.avif, one image a layer, and prints the table
# src/groundmaps.ts keeps. Run from the repo root, on the folder the sources were downloaded to:
#   python3 art-src/ground/pack.py <sources>        (needs Pillow with AVIF, and numpy)
# An image is 1024 wide and 1536 tall. The top 1024 square: red the detail (luminance x ambient occlusion over its own
# mean, 128 = 1), green and blue the normal's x and y (OpenGL's way up, 128 = 0). Below it on the left, 512 square: the
# roughness. The detail carries no hue; the table does: the map's mean colour, and per channel how its hue shifts as it
# gets lighter (`warm`), so dark leaf litter stays brown and light grass yellow with one read of one texture.
import sys
import numpy as np
from PIL import Image

LAYERS = {  # name: source folder
    'grass': 'Grass004', 'straw': 'grass_ground', 'sand': 'coast_sand_01', 'rock': 'rock_face_03', 'asphalt': 'asphalt_02',
    'litter': 'leaves_forest_ground', 'moss': 'forrest_ground_01', 'scree': 'river_small_rocks', 'pebbles': 'ganges_river_pebbles',
    'mud': 'brown_mud_02', 'snow': 'snow_02', 'strata': 'cliff_side',
}
FILES = {'Grass004': ['Grass004_1K-JPG_Color.jpg', 'Grass004_1K-JPG_NormalGL.jpg', 'Grass004_1K-JPG_Roughness.jpg', 'Grass004_1K-JPG_AmbientOcclusion.jpg']}
W = np.array([0.2126, 0.7152, 0.0722])

root = sys.argv[1]
for name, folder in LAYERS.items():
    diff, nor, rough, ao = FILES.get(folder, ['diff.jpg', 'nor.jpg', 'rough.jpg', 'ao.jpg'])
    read = lambda f, mode, n=1024: np.asarray(Image.open(f'{root}/{folder}/{f}').convert(mode).resize((n, n), Image.LANCZOS), dtype=np.float64) / 255
    srgb = read(diff, 'RGB')
    colour = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)
    mean = colour.reshape(-1, 3).mean(0)
    lum = colour @ W / (mean @ W)
    # each channel over its mean is about lum x (1 + warm x (lum - 1))
    x = (lum - 1).ravel()
    warm = [float(np.clip((((colour[..., c] / mean[c]).ravel() - lum.ravel()) * lum.ravel() * x).sum() / ((lum.ravel() * x) ** 2).sum(), -0.6, 0.6)) for c in range(3)]
    detail = lum * read(ao, 'L')
    detail /= detail.mean()
    n = read(nor, 'RGB')
    r = read(rough, 'L', 512)
    if name == 'grass':
        r = 0.6 + 0.4 * r  # its map is one shiny blade's; a field of them, all ways up, is dull
    sheet = np.zeros((1536, 1024, 3))
    sheet[:1024, :, 0] = detail / 2
    sheet[:1024, :, 1:] = n[..., :2]
    sheet[1024:, :512] = r[..., None]
    im = Image.fromarray((np.clip(sheet, 0, 1) * 255 + 0.5).astype(np.uint8))
    im.save(f'public/ground/{name}.avif', quality=46, subsampling='4:4:4', speed=6)
    print(f"  {name}: {{ colour: [{', '.join(f'{v:.3f}' for v in mean)}], warm: [{', '.join(f'{v:.2f}' for v in warm)}] }}, // rough {r.mean():.2f}")
