"""Resize the downloaded scene assets for web delivery.

Requires Pillow and ffmpeg. Run after fetch-assets.py to restore the optimized
versions from the original CC0 downloads.
"""
import io
import json
import pathlib
import re
import struct
import subprocess
import tempfile

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'assets'


def resize_image(data, limit):
    with Image.open(io.BytesIO(data)) as image:
        if max(image.size) <= limit:
            return data
        image.thumbnail((limit, limit), Image.Resampling.LANCZOS)
        output = io.BytesIO()
        if image.format == 'JPEG':
            image.save(output, 'JPEG', quality=80, optimize=True, subsampling=0)
        else:
            image.save(output, image.format, optimize=True)
        return output.getvalue()


def optimize_glb(path, limit):
    data = path.read_bytes()
    json_length = struct.unpack_from('<I', data, 12)[0]
    document = json.loads(data[20:20 + json_length])
    binary = data[28 + json_length:]
    images = {image['bufferView'] for image in document.get('images', []) if 'bufferView' in image}
    if not images:
        return
    rebuilt = bytearray()
    for index, view in enumerate(document['bufferViews']):
        start = view.get('byteOffset', 0)
        payload = binary[start:start + view['byteLength']]
        if index in images:
            payload = resize_image(payload, limit)
        while len(rebuilt) % 4:
            rebuilt.append(0)
        view['byteOffset'] = len(rebuilt)
        view['byteLength'] = len(payload)
        rebuilt.extend(payload)
    document['buffers'][0]['byteLength'] = len(rebuilt)
    while len(rebuilt) % 4:
        rebuilt.append(0)
    encoded = json.dumps(document, separators=(',', ':')).encode()
    encoded += b' ' * (-len(encoded) % 4)
    result = (struct.pack('<4sII', b'glTF', 2, 28 + len(encoded) + len(rebuilt))
              + struct.pack('<I4s', len(encoded), b'JSON') + encoded
              + struct.pack('<I4s', len(rebuilt), b'BIN\0') + rebuilt)
    if len(result) < len(data):
        path.write_bytes(result)


for name, limit in {
    'vintage-biplane': 768, 'aircraft-hangar': 512,
    'rainbow-hot-air-balloon': 512, 'wooden-crate': 256,
    'alpine-mountain-range': 512,
}.items():
    optimize_glb(ROOT / (name + '.glb'), limit)

for name in ['rocky-diffuse.jpg', 'rocky-normal.jpg', 'grass-diffuse.jpg', 'grass-normal.jpg']:
    path = ROOT / name
    path.write_bytes(resize_image(path.read_bytes(), 512))

for name, width in [('cloud-layers.hdr', 512), ('alps-field.hdr', 256)]:
    path = ROOT / name
    match = re.search(rb'-Y (\d+) \+X (\d+)', path.read_bytes()[:256])
    if match and int(match.group(2)) > width:
        with tempfile.TemporaryDirectory() as directory:
            output = pathlib.Path(directory) / name
            subprocess.run([
                'ffmpeg', '-v', 'error', '-y', '-i', str(path), '-vf',
                f'scale={width}:{width // 2},format=gbrpf32le', '-c:v', 'hdr', str(output)
            ], check=True)
            path.write_bytes(output.read_bytes())
