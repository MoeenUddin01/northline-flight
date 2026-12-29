import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

const loader = new GLTFLoader();
const cache = new Map();
const pending = [];
const priority = ['airport-runway-lights.glb', 'aircraft-hangar.glb',
  'alpine-mountain-range.glb', 'rainbow-hot-air-balloon.glb'];
let enabled = false;
let active = 0;

function drain() {
  if (!enabled) return;
  pending.sort((a, b) => {
    const rank = path => priority.includes(path) ? priority.indexOf(path) : priority.length;
    return rank(a.path) - rank(b.path);
  });
  while (active < 2 && pending.length) {
    const { path, resolve, reject } = pending.shift();
    active++;
    loader.loadAsync(`./assets/${path}`).then(resolve, reject).finally(() => {
      active--;
      drain();
    });
  }
}

// Keep the aircraft request ahead of background scenery on slow connections.
export function enableSceneDetails() {
  enabled = true;
  drain();
}

export function loadModel(path) {
  if (!cache.has(path)) {
    if (path === 'vintage-biplane.glb') {
      cache.set(path, loader.loadAsync(`./assets/${path}`));
    } else {
      cache.set(path, new Promise((resolve, reject) => pending.push({ path, resolve, reject })));
      drain();
    }
  }
  return cache.get(path);
}

export function loadSource(path) {
  return loadModel(path).then(gltf => gltf.scene);
}

export function cloneAnimated(source) {
  return cloneSkeleton(source);
}

// Position an imported model by its center and base, independent of authoring units.
export function fitModel(source, { size = 1, axis = 'y', yaw = 0, centered = false } = {}) {
  const oriented = new THREE.Group();
  oriented.rotation.y = yaw;
  oriented.add(source.clone(true));
  oriented.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(oriented);
  const extent = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = size / Math.max(extent[axis], 0.0001);
  const root = new THREE.Group();
  const offset = new THREE.Group();
  offset.position.set(-center.x, centered ? -center.y : -bounds.min.y, -center.z);
  offset.add(oriented);
  root.add(offset);
  root.scale.setScalar(scale);
  return root;
}

export function addSource(parent, path, options, position, onLoad) {
  const anchor = new THREE.Group();
  anchor.position.set(...position);
  parent.add(anchor);
  loadSource(path).then(source => {
    const model = fitModel(source, options);
    anchor.add(model);
    onLoad?.(model);
  }).catch(error => console.warn(`Could not load ${path}`, error));
  return anchor;
}

// The downloaded biplane is a single mesh. Separate its existing nose
// triangles so the propeller can rotate without altering the source model.
export async function loadBiplane() {
  const source = (await loadSource('vintage-biplane.glb')).clone(true);
  const body = source.getObjectByProperty('isMesh', true);
  if (body?.geometry.index) {
    const geometry = body.geometry;
    const position = geometry.getAttribute('position');
    const index = geometry.index;
    const bodyIndices = [], propIndices = [];
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      const z = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3;
      (z > 0.808 ? propIndices : bodyIndices).push(a, b, c);
    }
    const subset = indices => {
      const part = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(geometry.attributes)) part.setAttribute(name, attribute);
      part.setIndex(indices);
      return part;
    };
    body.geometry = subset(bodyIndices);
    const pivot = new THREE.Group();
    pivot.name = 'propeller';
    pivot.position.set(0, 0.060, 0.858);
    const prop = new THREE.Mesh(subset(propIndices), body.material);
    prop.position.copy(pivot.position).multiplyScalar(-1);
    pivot.add(prop);
    body.parent.add(pivot);
  }
  return fitModel(source, { size: 3.35, axis: 'z', yaw: Math.PI / 2, centered: true });
}

// Batch each part of an imported model into an instanced mesh.
export async function instanceSource(parent, path, options, matrices, onMaterial) {
  const source = fitModel(await loadSource(path), options);
  source.updateMatrixWorld(true);
  source.traverse(part => {
    if (!part.isMesh || Array.isArray(part.material)) return;
    const material = part.material.clone();
    onMaterial?.(material);
    const instances = new THREE.InstancedMesh(part.geometry, material, matrices.length);
    matrices.forEach((matrix, i) => {
      instances.setMatrixAt(i, matrix.clone().multiply(part.matrixWorld));
    });
    instances.instanceMatrix.needsUpdate = true;
    parent.add(instances);
  });
}
