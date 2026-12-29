"""Restore the free source assets used by Northline Flight. Requires curl."""
import io
import json
import pathlib
import subprocess
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'assets'
ROOT.mkdir(parents=True, exist_ok=True)


def download(url):
    return subprocess.check_output(['curl', '-fsSL', '--retry', '2', url])


def save(url, destination):
    path = ROOT / destination
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(download(url))


for name in [
    'vintage-biplane', 'aircraft-hangar', 'rainbow-hot-air-balloon',
    'wooden-crate', 'alpine-mountain-range',
]:
    save(f'https://mint.gg/free-3d-models/download/{name}.glb', f'{name}.glb')

for name in [
    'airport-baggage-tug', 'airport-baggage-cart', 'airport-control-tower',
    'airport-windsock', 'airport-fuel-truck', 'airport-runway-lights',
    'survival-barrel-open', 'nature-tall-pine-tree-detailed', 'nature-tree-oak',
    'nature-stone-large', 'nature-grass-large',
]:
    save(f'https://www.getcarve.app/assets/{name}.glb', f'{name}.glb')

birds = zipfile.ZipFile(io.BytesIO(download(
    'https://www.getcarve.app/assets/collections/alderwing-birds.zip')))
(ROOT / 'animated-crow.glb').write_bytes(birds.read('alderwing-birds-midnight-crow.glb'))

boulder = json.loads(download('https://api.polyhaven.com/files/boulder_01'))
model = boulder['gltf']['1k']['gltf']
save(model['url'], 'boulder/boulder_01.gltf')
for filename, entry in model['include'].items():
    save(entry['url'], f'boulder/{filename}')

sky = json.loads(download('https://api.polyhaven.com/files/cloud_layers'))
save(sky['hdri']['1k']['hdr']['url'], 'cloud-layers.hdr')
grass = json.loads(download('https://api.polyhaven.com/files/leafy_grass'))
save(grass['Diffuse']['1k']['jpg']['url'], 'grass-diffuse.jpg')
save(grass['nor_gl']['1k']['jpg']['url'], 'grass-normal.jpg')
