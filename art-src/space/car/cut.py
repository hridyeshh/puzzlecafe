# The ship's car for the web: art-src/space/car/wedge.glb (Tripo H3.1 detailed, in Figma Weave, from wedge.jpg, 1.9 M
# triangles; kept here at 30% of them) → public/space/car.glb. Its solid tyres are cut away, as space/roverview.ts makes
# wire-mesh wheels; of the body only the left half is kept (the model's right front arch is broken), which the game draws
# twice, the second time mirrored. Out in metres: +z the nose, +x its left, +y up, the wheels' centres at y 0 and the
# origin halfway between the axles. Run: python3 art-src/space/car/cut.py
import io
import json
import struct
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).parent
LONG = 4.5  # m, nose to tail
FRONT, REAR, AXLE, WHEEL = 0.253, -0.339, -0.0493, 0.0905  # the wheels' centres and radius, in the model's units
KEEP = '0.12'  # of the half's triangles

data = (HERE / 'wedge.glb').read_bytes()
size = struct.unpack_from('<I', data, 12)[0]
gltf = json.loads(data[20:20 + size])
blob = data[20 + size + 8:]


def view(i):
    v = gltf['bufferViews'][i]
    return blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]


def read(i):
    a = gltf['accessors'][i]
    kind = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]
    wide = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
    return np.frombuffer(view(a['bufferView']), kind, a['count'] * wide, a.get('byteOffset', 0)).reshape(-1, wide)


part = gltf['meshes'][0]['primitives'][0]
at, normal, uv = (read(part['attributes'][k]).copy() for k in ('POSITION', 'NORMAL', 'TEXCOORD_0'))
faces = read(part['indices']).reshape(-1, 3).astype(np.uint32)
mid = at[faces].mean(1)
half = mid[:, 2] < 0.001  # the good side, and 5 mm more: the two halves lap over each other, so no gap shows between them
tyre = np.zeros(len(faces), bool)
for x in (FRONT, REAR):
    tyre |= (np.hypot(mid[:, 0] - x, mid[:, 1] - AXLE) < WHEEL + 0.004) & (mid[:, 2] < -0.186)
faces = faces[half & ~tyre]
at[:, 2] = np.minimum(at[:, 2], 0.001)  # a straight cut
k = LONG / (at[:, 0].max() - at[:, 0].min())
turned = lambda v: np.c_[-v[:, 2], v[:, 1], v[:, 0]]  # its nose from +x to +z
at = (turned(at) - [0, AXLE, (FRONT + REAR) / 2]) * k
used, faces = np.unique(faces, return_inverse=True)
at, normal, uv = at[used].astype('<f4'), turned(normal)[used].astype('<f4'), uv[used].astype('<f4')
faces = faces.reshape(-1).astype('<u4')

views, chunks, here = [], [], 0


def put(raw):
    global here
    views.append({'buffer': 0, 'byteOffset': here, 'byteLength': len(raw)})
    raw += b'\0' * (-len(raw) % 4)
    chunks.append(raw)
    here += len(raw)
    return len(views) - 1


accessors = [
    {'bufferView': put(at.tobytes()), 'componentType': 5126, 'count': len(at), 'type': 'VEC3', 'min': at.min(0).tolist(), 'max': at.max(0).tolist()},
    {'bufferView': put(normal.tobytes()), 'componentType': 5126, 'count': len(at), 'type': 'VEC3'},
    {'bufferView': put(uv.tobytes()), 'componentType': 5126, 'count': len(at), 'type': 'VEC2'},
    {'bufferView': put(faces.tobytes()), 'componentType': 5125, 'count': len(faces), 'type': 'SCALAR'},
]
paint = gltf['materials'][0]
base = paint['pbrMetallicRoughness']['baseColorTexture']['index']
images = []
for i, t in enumerate(gltf['textures']):
    picture = Image.open(io.BytesIO(view(gltf['images'][t['source']]['bufferView']))).convert('RGB')
    wide = 2048 if i == base else 1024
    out = io.BytesIO()
    picture.resize((wide, wide), Image.LANCZOS).save(out, 'JPEG', quality=88, optimize=True)
    images.append({'bufferView': put(out.getvalue()), 'mimeType': 'image/jpeg'})
text = json.dumps({
    'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0}],
    'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'TEXCOORD_0': 2}, 'indices': 3, 'material': 0}]}],
    'materials': [paint], 'textures': [{'source': i} for i in range(len(images))], 'images': images,
    'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': here}],
}).encode()
text += b' ' * (-len(text) % 4)
body = b''.join(chunks)
with tempfile.TemporaryDirectory() as folder:
    whole = Path(folder) / 'half.glb'
    whole.write_bytes(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + here) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', here, 0x004E4942) + body)
    out = HERE.parent.parent.parent / 'public' / 'space' / 'car.glb'
    subprocess.run(['npx', '-y', 'gltfpack@1.3.0', '-i', whole, '-o', out, '-cc', '-vtf', '-si', KEEP], check=True)
print(f'{len(faces) // 3} triangles kept of the half, {out.stat().st_size / 1e6:.2f} MB; {at.min(0).round(3)} to {at.max(0).round(3)} m')
