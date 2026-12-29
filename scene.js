import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const vec = (x, y, z) => new THREE.Vector3(x, y, z);

export function createFlightScene(canvas) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x465b68, 22, 100);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 180);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  // The HDR is used for physical material reflections and diffuse lighting.
  const pmrem = new THREE.PMREMGenerator(renderer);
  new RGBELoader().load('./assets/alps-field.hdr', hdr => {
    const environment = pmrem.fromEquirectangular(hdr);
    scene.environment = environment.texture;
    scene.environmentIntensity = 0.65;
    hdr.dispose();
    pmrem.dispose();
  }, undefined, () => pmrem.dispose());
  const skyLight = new THREE.HemisphereLight(0xd4e8f5, 0x526171, 2.0);
  scene.add(skyLight);
  const sun = new THREE.DirectionalLight(0xffd3a0, 3.6);
  sun.position.set(-5, 8, 5);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x8cb9d0, 1.1);
  rim.position.set(4, 3, -8);
  scene.add(rim);

  function mesh(geometry, material, parent, position = [0, 0, 0], rotation) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(...position);
    if (rotation) object.rotation.set(...rotation);
    parent.add(object);
    return object;
  }
  function rod(parent, start, end, radius, material) {
    const a = vec(...start), b = vec(...end);
    const direction = b.clone().sub(a);
    const object = mesh(new THREE.CylinderGeometry(radius, radius, direction.length(), 8), material, parent);
    object.position.copy(a).addScaledVector(direction, 0.5);
    object.quaternion.setFromUnitVectors(vec(0, 1, 0), direction.normalize());
    return object;
  }
  const standard = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, ...extra });
  const enamel = standard(0xc85132, { roughness: 0.38, metalness: 0.12 });
  const linen = standard(0xe4cda4, { roughness: 0.8 });
  const metal = standard(0x273139, { roughness: 0.32, metalness: 0.55 });
  const brass = standard(0xd3a35b, { roughness: 0.3, metalness: 0.65 });
  const rubber = standard(0x20262b);
  const white = standard(0xe9dfca);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x98c4d0, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.66 });

  const aircraft = new THREE.Group();
  scene.add(aircraft);
  // The aircraft's forward axis is +X, with wings spanning Z.
  const profile = [
    [0.025, -1.12], [0.055, -0.95], [0.11, -0.65], [0.17, -0.3],
    [0.205, 0.05], [0.215, 0.39], [0.22, 0.65], [0.19, 0.82]
  ].map(([radius, x]) => new THREE.Vector2(radius, x));
  mesh(new THREE.LatheGeometry(profile, 28), linen, aircraft, [0, 0, 0], [0, 0, -Math.PI / 2]);
  mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.27, 24), metal, aircraft, [0.78, 0, 0], [0, 0, Math.PI / 2]);
  mesh(new THREE.SphereGeometry(0.22, 20, 12), enamel, aircraft, [0.91, 0, 0]).scale.set(0.55, 1, 1);
  for (let i = 0; i < 9; i++) {
    const angle = i * Math.PI * 2 / 9;
    const y = Math.cos(angle) * 0.185, z = Math.sin(angle) * 0.185;
    rod(aircraft, [0.91, y * 0.55, z * 0.55], [0.91, y, z], 0.025, brass);
  }

  function wing(span, chord, thickness, y, x, material) {
    const half = span / 2, front = chord * 0.52, back = -chord * 0.48, tip = 0.10;
    const outline = new THREE.Shape();
    outline.moveTo(front, -half + tip);
    outline.quadraticCurveTo(front, -half, front - tip, -half);
    outline.lineTo(back + tip, -half);
    outline.quadraticCurveTo(back, -half, back, -half + tip);
    outline.lineTo(back, half - tip);
    outline.quadraticCurveTo(back, half, back + tip, half);
    outline.lineTo(front - tip, half);
    outline.quadraticCurveTo(front, half, front, half - tip);
    outline.closePath();
    const geometry = new THREE.ExtrudeGeometry(outline, { depth: thickness, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.025, bevelSegments: 3, steps: 1, curveSegments: 8 });
    return mesh(geometry, material, aircraft, [x, y, 0], [-Math.PI / 2, 0, 0]);
  }
  wing(3.35, 0.53, 0.055, 0.24, -0.08, enamel);
  wing(3.05, 0.48, 0.045, -0.48, -0.15, enamel);
  wing(0.98, 0.38, 0.035, 0.05, -0.91, linen);

  const fin = new THREE.Shape();
  fin.moveTo(-1.12, 0.02); fin.lineTo(-1.08, 0.46);
  fin.quadraticCurveTo(-1.02, 0.65, -0.89, 0.54);
  fin.lineTo(-0.64, 0.12); fin.closePath();
  mesh(new THREE.ExtrudeGeometry(fin, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 }), enamel, aircraft, [0, 0, -0.022]);
  mesh(new THREE.SphereGeometry(0.18, 16, 10), metal, aircraft, [0.12, 0.18, 0]).scale.set(1.3, 0.55, 0.84);
  mesh(new THREE.SphereGeometry(0.125, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass, aircraft, [0.23, 0.22, 0]);
  mesh(new THREE.SphereGeometry(0.085, 12, 10), brass, aircraft, [0.06, 0.28, 0]);

  for (const side of [-1, 1]) {
    const z = side * 1.12;
    rod(aircraft, [-0.31, -0.46, z], [-0.27, 0.25, z], 0.023, metal);
    rod(aircraft, [0.03, -0.46, z], [0.12, 0.25, z], 0.023, metal);
    rod(aircraft, [-0.28, -0.46, z], [0.12, 0.25, z], 0.009, brass);
    rod(aircraft, [-0.15, -0.45, side * 0.14], [-0.25, 0.25, side * 0.15], 0.021, metal);
    rod(aircraft, [0.4, -0.06, side * 0.12], [0.2, -0.65, side * 0.4], 0.025, metal);
    rod(aircraft, [-0.23, -0.08, side * 0.12], [0.2, -0.65, side * 0.4], 0.022, metal);
    mesh(new THREE.TorusGeometry(0.135, 0.042, 9, 22), rubber, aircraft, [0.2, -0.67, side * 0.41]);
    mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.065, 14), brass, aircraft, [0.2, -0.67, side * 0.41], [Math.PI / 2, 0, 0]);
    // Concentric painted markings on the upper wing.
    for (const [radius, y, material] of [[0.18, 0.315, white], [0.12, 0.318, metal], [0.065, 0.321, enamel]]) {
      mesh(new THREE.CircleGeometry(radius, 24), material, aircraft, [-0.08, y, side * 1.32], [-Math.PI / 2, 0, 0]);
    }
  }
  rod(aircraft, [0.2, -0.65, -0.43], [0.2, -0.65, 0.43], 0.026, metal);
  const seam = standard(0xb44d32, { roughness: 0.7 });
  for (const side of [-1, 1]) {
    // Fabric ribs and trailing-edge hinges catch the light at grazing angles.
    for (let z = 0.36; z < 1.57; z += 0.22) {
      rod(aircraft, [-0.31, 0.313, side * z], [0.15, 0.313, side * z], 0.006, seam);
      rod(aircraft, [-0.35, -0.418, side * z * 0.9], [0.04, -0.418, side * z * 0.9], 0.005, seam);
    }
    rod(aircraft, [-0.28, 0.315, side * 0.45], [-0.28, 0.315, side * 1.53], 0.006, seam);
    rod(aircraft, [-0.28, -0.43, side * 1.12], [0.12, 0.24, side * 0.16], 0.009, brass);
    rod(aircraft, [0.04, -0.43, side * 1.12], [-0.25, 0.24, side * 0.16], 0.009, brass);
    for (let x = -0.88; x < -0.3; x += 0.14) {
      const radius = 0.065 + (x + 0.88) * 0.13;
      mesh(new THREE.TorusGeometry(radius, 0.008, 5, 18), brass, aircraft, [x, 0, 0], [0, Math.PI / 2, 0]);
    }
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3;
      rod(aircraft, [0.2, -0.67, side * 0.45],
        [0.2 + Math.cos(a) * 0.11, -0.67 + Math.sin(a) * 0.11, side * 0.45], 0.009, brass);
    }
  }

  const propeller = new THREE.Group();
  propeller.name = 'propeller';
  propeller.position.x = 1.12;
  aircraft.add(propeller);
  const blade = mesh(new THREE.SphereGeometry(1, 14, 10), metal, propeller);
  blade.scale.set(0.045, 0.51, 0.09);
  mesh(new THREE.SphereGeometry(0.105, 16, 10), brass, propeller, [0.045, 0, 0]);
  const blurCanvas = document.createElement('canvas');
  blurCanvas.width = blurCanvas.height = 128;
  const blurContext = blurCanvas.getContext('2d');
  const sweep = blurContext.createConicGradient(0, 64, 64);
  sweep.addColorStop(0, 'rgba(218,198,159,0)');
  sweep.addColorStop(0.22, 'rgba(218,198,159,0.34)');
  sweep.addColorStop(0.48, 'rgba(218,198,159,0.02)');
  sweep.addColorStop(0.72, 'rgba(218,198,159,0.34)');
  sweep.addColorStop(1, 'rgba(218,198,159,0)');
  blurContext.fillStyle = sweep;
  blurContext.fillRect(0, 0, 128, 128);
  blurContext.globalCompositeOperation = 'destination-in';
  const fade = blurContext.createRadialGradient(64, 64, 8, 64, 64, 64);
  fade.addColorStop(0, 'transparent');
  fade.addColorStop(0.45, '#fff');
  fade.addColorStop(0.88, '#fff');
  fade.addColorStop(1, 'transparent');
  blurContext.fillStyle = fade;
  blurContext.fillRect(0, 0, 128, 128);
  const blurTexture = new THREE.CanvasTexture(blurCanvas);
  blurTexture.colorSpace = THREE.SRGBColorSpace;
  const propBlur = mesh(new THREE.CircleGeometry(0.5, 48),
    new THREE.MeshBasicMaterial({ map: blurTexture, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }),
    aircraft, [1.125, 0, 0], [0, Math.PI / 2, 0]);

  const trails = new THREE.Group();
  trails.name = 'trails';
  aircraft.add(trails);
  const trailMaterial = new THREE.MeshBasicMaterial({ color: 0xf1d0a3, transparent: true, opacity: 0.18, depthWrite: false });
  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      vec(-0.18, 0.23, side * 1.55), vec(-0.9, 0.23, side * 1.57),
      vec(-1.8, 0.27, side * 1.62), vec(-2.8, 0.34, side * 1.7)
    ]);
    mesh(new THREE.TubeGeometry(curve, 24, 0.009, 5, false), trailMaterial, trails);
  }

  // Deterministic terrain keeps the landscape stable across reloads.
  function hash(x, y) {
    const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return v - Math.floor(v);
  }
  function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = THREE.MathUtils.lerp(hash(ix, iy), hash(ix + 1, iy), fx);
    const b = THREE.MathUtils.lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), fx);
    return THREE.MathUtils.lerp(a, b, fy);
  }
  function fractal(x, y) {
    return noise(x, y) * 0.56 + noise(x * 2.1, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3) * 0.16;
  }
  const landscape = new THREE.Group();
  scene.add(landscape);
  const riverZ = x => -27 + Math.sin(x * 0.115) * 4 + Math.sin(x * 0.27) * 1.1;
  function riverWidth(x) {
    const lake = Math.exp(-Math.pow((x - 15) / 6.5, 2));
    return 0.8 + 0.3 * Math.sin(x * 0.24) + lake * 3.8;
  }
  const terrainGeometry = new THREE.PlaneGeometry(150, 70, 230, 130);
  terrainGeometry.rotateX(-Math.PI / 2);
  terrainGeometry.translate(0, 0, -46);
  const positions = terrainGeometry.attributes.position;
  const colors = [];
  const low = new THREE.Color(0x286453), mid = new THREE.Color(0x718650), rock = new THREE.Color(0xa59a83), snow = new THREE.Color(0xe8edf0);
  const autumn = new THREE.Color(0xba8542);
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), z = positions.getZ(i);
    const depth = THREE.MathUtils.clamp((-z - 11) / 70, 0, 1);
    const ridge = 1 - Math.abs(fractal(x * 0.062, z * 0.065) * 2 - 1);
    const crags = fractal(x * 0.37, z * 0.37) - 0.5;
    let height = -11.4 + (3.5 + depth * 6.0) * Math.pow(ridge, 2.6) + crags * (0.55 + depth * 1.7);
    // Carve a continuous valley for the river and its wider lake basin.
    const shore = Math.abs(z - riverZ(x)) / riverWidth(x);
    const channel = 1 - THREE.MathUtils.smoothstep(shore, 0.75, 2.5);
    height = THREE.MathUtils.lerp(height, -10.35, channel);
    positions.setY(i, height);
    const color = low.clone().lerp(mid, THREE.MathUtils.clamp((height + 10.5) / 5, 0, 1));
    color.lerp(autumn, THREE.MathUtils.smoothstep(noise(x * 0.13 + 8, z * 0.13), 0.48, 0.8)
      * (1 - THREE.MathUtils.smoothstep(height, -7.5, -5.5)) * 0.7);
    color.lerp(rock, THREE.MathUtils.clamp((height + 6) / 2.8, 0, 1));
    color.lerp(snow, THREE.MathUtils.clamp((height + 3.5) / 1.5, 0, 1));
    color.multiplyScalar(0.87 + noise(x * 0.7, z * 0.7) * 0.24);
    colors.push(color.r, color.g, color.b);
  }
  terrainGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrainGeometry.computeVertexNormals();
  const normals = terrainGeometry.attributes.normal;
  const terrainColors = terrainGeometry.attributes.color;
  const shade = new THREE.Color();
  for (let i = 0; i < positions.count; i++) {
    const snowLine = -5.8 + noise(positions.getX(i) * 0.36, positions.getZ(i) * 0.36) * 1.3;
    const snowAmount = THREE.MathUtils.clamp((positions.getY(i) - snowLine) / 2.1, 0, 1)
      * THREE.MathUtils.clamp((normals.getY(i) - 0.38) / 0.5, 0, 1);
    shade.fromBufferAttribute(terrainColors, i).lerp(snow, snowAmount * 0.8);
    terrainColors.setXYZ(i, shade.r, shade.g, shade.b);
  }
  const textureLoader = new THREE.TextureLoader();
  const rockMap = textureLoader.load('./assets/rocky-diffuse.jpg');
  const rockNormal = textureLoader.load('./assets/rocky-normal.jpg');
  rockMap.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [rockMap, rockNormal]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(22, 11);
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.95, map: rockMap, normalMap: rockNormal,
    normalScale: new THREE.Vector2(0.6, 0.6)
  });
  terrainMaterial.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
      'vec4 terrainBase = diffuseColor;\n#include <map_fragment>\ndiffuseColor = mix(terrainBase, diffuseColor, 0.48);');
  };
  mesh(terrainGeometry, terrainMaterial, landscape);

  // Instanced, tiered conifers follow the lower slopes and leave the shores open.
  const treeTiers = [];
  for (const [radius, height, y] of [[0.27, 0.48, 0.31], [0.21, 0.43, 0.55], [0.14, 0.37, 0.76]]) {
    const tier = new THREE.ConeGeometry(radius, height, 6);
    tier.translate(0, y, 0);
    treeTiers.push(tier);
  }
  const treeGeometry = mergeGeometries(treeTiers);
  treeTiers.forEach(tier => tier.dispose());
  const treeSites = [];
  for (let i = 0; i < positions.count; i += 2) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    if (z > -14 || z < -53 || y < -10.05 || y > -6.6 || normals.getY(i) < 0.72) continue;
    if (Math.abs(z - riverZ(x)) < riverWidth(x) * 2.5) continue;
    const density = noise(x * 0.24 + 4, z * 0.24);
    if (hash(x * 3, z * 3) > density * 0.78) continue;
    treeSites.push({ x, y, z, density });
  }
  const forest = new THREE.InstancedMesh(treeGeometry,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), treeSites.length);
  const treeTransform = new THREE.Object3D();
  const spruce = new THREE.Color(0x287451), fir = new THREE.Color(0x57905b);
  const gold = new THREE.Color(0xd8993e), copper = new THREE.Color(0xb65e35);
  treeSites.forEach(({ x, y, z, density }, i) => {
    const size = 0.48 + hash(x + 2, z) * 0.65;
    treeTransform.position.set(x, y - 0.05, z);
    treeTransform.rotation.y = hash(z, x) * Math.PI * 2;
    treeTransform.scale.set(size * (0.8 + density * 0.3), size, size * (0.8 + density * 0.3));
    treeTransform.updateMatrix();
    forest.setMatrixAt(i, treeTransform.matrix);
    const patch = noise(x * 0.13 + 8, z * 0.13);
    const color = patch > 0.6
      ? gold.clone().lerp(copper, hash(x, z))
      : spruce.clone().lerp(fir, hash(x, z));
    forest.setColorAt(i, color);
  });
  landscape.add(forest);

  // A single planar reflection covers both the river and the lake.
  const waterVertices = [], waterIndices = [];
  for (let i = 0; i <= 240; i++) {
    const x = -74 + i * 148 / 240;
    const z = riverZ(x), width = riverWidth(x) * 1.15;
    // Reflector geometry is in local XY and is rotated onto the ground.
    waterVertices.push(x, -(z - width), 0, x, -(z + width), 0);
    if (i < 240) {
      const a = i * 2;
      waterIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const waterGeometry = new THREE.BufferGeometry();
  waterGeometry.setAttribute('position', new THREE.Float32BufferAttribute(waterVertices, 3));
  waterGeometry.setIndex(waterIndices);
  waterGeometry.computeVertexNormals();
  const waterShader = {
    ...Reflector.ReflectorShader,
    vertexShader: Reflector.ReflectorShader.vertexShader
      .replace('varying vec4 vUv;', 'varying vec4 vUv; varying vec3 waterWorld;')
      .replace('vUv = textureMatrix', 'waterWorld = (modelMatrix * vec4(position, 1.0)).xyz; vUv = textureMatrix'),
    fragmentShader: Reflector.ReflectorShader.fragmentShader
      .replace('varying vec4 vUv;', 'varying vec4 vUv; varying vec3 waterWorld;')
      .replace('vec4 base = texture2DProj( tDiffuse, vUv );', `
        vec2 uv = vUv.xy / vUv.w;
        float ripple = sin(waterWorld.z * 5.0 + sin(waterWorld.x * 1.3))
          * 0.6 + sin(waterWorld.z * 8.0 + waterWorld.x * 2.1) * 0.4;
        vec4 base = texture2D(tDiffuse, uv + vec2(ripple * 0.0008, ripple * 0.0015));
      `).replace(
      'gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );',
      'gl_FragColor = vec4( mix( color * 0.85, base.rgb, 0.55 ) + ripple * 0.004, 1.0 );'
    )
  };
  const water = new Reflector(waterGeometry, {
    color: 0x43b5ac, textureWidth: 384, textureHeight: 256, clipBias: 0.003,
    multisample: 0, shader: waterShader
  });
  water.rotation.x = -Math.PI / 2;
  water.position.y = -9.65;
  landscape.add(water);
  const reflect = water.onBeforeRender;
  let reflectionFrame = 0;
  water.onBeforeRender = function (...args) {
    // Reuse the reflection between updates to limit the second scene render.
    if (reflectionFrame++ % 4 === 0) reflect.apply(this, args);
  };

  // A small airfield, with runway markings, hangars and a control tower.
  const airfield = new THREE.Group();
  scene.add(airfield);
  const meadowTime = { value: 0 };
  const fieldMaterials = [];
  function fieldMaterial(color) {
    const m = standard(color, { transparent: true });
    fieldMaterials.push(m);
    return m;
  }
  const grass = fieldMaterial(0x546758), asphalt = fieldMaterial(0x35434b);
  const markings = fieldMaterial(0xd8cbb2), walls = fieldMaterial(0x79898c), roof = fieldMaterial(0x43545c), doors = fieldMaterial(0x33434b);
  const meadowCanvas = document.createElement('canvas');
  meadowCanvas.width = meadowCanvas.height = 256;
  const meadowContext = meadowCanvas.getContext('2d');
  const meadowPixels = meadowContext.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      const value = 190 + hash(x, y) * 45 + noise(x * 0.08, y * 0.08) * 15;
      meadowPixels.data.set([value, value, value, 255], i);
    }
  }
  meadowContext.putImageData(meadowPixels, 0, 0);
  for (let i = 0; i < 9000; i++) {
    const x = hash(i, 8) * 256, y = hash(i, 19) * 256;
    meadowContext.strokeStyle = i % 3 ? 'rgba(85,100,72,0.23)' : 'rgba(255,244,205,0.35)';
    meadowContext.beginPath();
    meadowContext.moveTo(x, y);
    meadowContext.lineTo(x + 1, y - 2 - hash(i, 31) * 3);
    meadowContext.stroke();
  }
  const fieldTexture = new THREE.CanvasTexture(meadowCanvas);
  fieldTexture.colorSpace = THREE.SRGBColorSpace;
  fieldTexture.wrapS = fieldTexture.wrapT = THREE.RepeatWrapping;
  fieldTexture.repeat.set(32, 24);
  grass.map = fieldTexture;
  // Extend the airfield into the surrounding valley. The runway and buildings
  // sit on the level center while the outer slopes descend into the terrain.
  const fieldGround = new THREE.PlaneGeometry(120, 90, 120, 90);
  fieldGround.rotateX(-Math.PI / 2);
  fieldGround.translate(0, 0, -10);
  const groundPositions = fieldGround.attributes.position;
  const groundColors = [];
  const meadow = new THREE.Color(0x789250);
  const dryGrass = new THREE.Color(0xa78c56);
  const valley = new THREE.Color(0x496650);
  for (let i = 0; i < groundPositions.count; i++) {
    const x = groundPositions.getX(i), z = groundPositions.getZ(i);
    const dx = Math.max(Math.abs(x) - 17, 0);
    const dz = Math.max(-7 - z, z - 3, 0);
    const distance = Math.hypot(dx, dz);
    const slope = THREE.MathUtils.smoothstep(distance, 0, 27);
    const variation = noise(x * 0.18, z * 0.18);
    groundPositions.setY(i, -0.045 - 19 * slope + (variation - 0.5) * slope * (1 - slope) * 2);
    const color = meadow.clone().lerp(dryGrass, noise(x * 0.09 + 3, z * 0.09) * 0.7)
      .lerp(valley, slope * 0.7).multiplyScalar(0.85 + variation * 0.25);
    groundColors.push(color.r, color.g, color.b);
  }
  fieldGround.setAttribute('color', new THREE.Float32BufferAttribute(groundColors, 3));
  fieldGround.computeVertexNormals();
  grass.color.set(0xffffff);
  grass.vertexColors = true;
  grass.onBeforeCompile = shader => {
    shader.uniforms.meadowTime = meadowTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMeadowPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMeadowPosition = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float meadowTime; varying vec2 vMeadowPosition;')
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        float breezeLight = sin(vMeadowPosition.x * 0.32 + vMeadowPosition.y * 0.18 - meadowTime * 0.45)
          * 0.65 + sin(vMeadowPosition.y * 0.47 + meadowTime * 0.3) * 0.35;
        diffuseColor.rgb *= 1.0 + breezeLight * 0.055;
      `);
  };
  mesh(fieldGround, grass, airfield);
  mesh(new THREE.BoxGeometry(27, 0.045, 2.05), asphalt, airfield, [0, 0, 0]);
  for (let x = -12; x <= 12; x += 1.8) mesh(new THREE.BoxGeometry(0.85, 0.012, 0.06), markings, airfield, [x, 0.03, 0]);
  for (const z of [-0.91, 0.91]) mesh(new THREE.BoxGeometry(26, 0.012, 0.035), markings, airfield, [0, 0.03, z]);
  for (const x of [-7, -3.8, -0.6]) {
    const hangar = new THREE.Group();
    hangar.position.set(x, 0, -5.3);
    hangar.scale.setScalar(0.72);
    airfield.add(hangar);
    mesh(new THREE.BoxGeometry(2.2, 1.1, 1.55), walls, hangar, [0, 0.53, 0]);
    mesh(new THREE.BoxGeometry(1.6, 0.85, 0.035), doors, hangar, [0, 0.43, 0.79]);
    mesh(new THREE.BoxGeometry(2.38, 0.09, 0.98), roof, hangar, [0, 1.25, 0.43], [0.34, 0, 0]);
    mesh(new THREE.BoxGeometry(2.38, 0.09, 0.98), roof, hangar, [0, 1.25, -0.43], [-0.34, 0, 0]);
    mesh(new THREE.BoxGeometry(0.035, 0.85, 0.04), walls, hangar, [0, 0.43, 0.82]);
  }
  const tower = new THREE.Group();
  tower.position.set(2, 0, -5.5); tower.scale.setScalar(0.7); airfield.add(tower);
  mesh(new THREE.BoxGeometry(0.48, 1.8, 0.48), walls, tower, [0, 0.86, 0]);
  mesh(new THREE.BoxGeometry(0.85, 0.42, 0.8), doors, tower, [0, 1.8, 0]);
  mesh(new THREE.BoxGeometry(1, 0.1, 0.95), roof, tower, [0, 2.05, 0]);
  const lamp = fieldMaterial(0xffd397);
  lamp.emissive.set(0xffa54b);
  lamp.emissiveIntensity = 1.8;
  for (let x = -12.5; x <= 12.5; x += 1.25) {
    for (const z of [-1.14, 1.14]) {
      mesh(new THREE.CylinderGeometry(0.035, 0.055, 0.1, 6), doors, airfield, [x, 0.035, z]);
      mesh(new THREE.SphereGeometry(0.035, 6, 5), lamp, airfield, [x, 0.1, z]);
    }
  }
  for (const x of [-7, -3.8, -0.6]) {
    for (let k = -2; k <= 2; k++) {
      mesh(new THREE.BoxGeometry(0.025, 0.64, 0.025), walls, airfield, [x + k * 0.21, 0.31, -4.72]);
    }
  }
  const windsock = new THREE.Group();
  windsock.position.set(4, 0, -2.3);
  airfield.add(windsock);
  mesh(new THREE.CylinderGeometry(0.022, 0.032, 1.3, 8), doors, windsock, [0, 0.65, 0]);
  for (let i = 0; i < 5; i++) {
    mesh(new THREE.CylinderGeometry(0.16 - i * 0.019, 0.14 - i * 0.019, 0.16, 12),
      i % 2 ? markings : lamp, windsock, [0.11 + i * 0.145, 1.29 - i * 0.024, 0], [0, 0, -Math.PI / 2 - 0.16]);
  }

  // A compact airfield tug and supply carts give the apron a sense of scale.
  const tractorPaint = fieldMaterial(0xd98b39);
  const crateWood = fieldMaterial(0x97683e);
  const tug = new THREE.Group();
  tug.position.set(7.2, -0.035, -3.5);
  tug.rotation.y = -0.18;
  airfield.add(tug);
  mesh(new THREE.BoxGeometry(0.92, 0.2, 0.47), doors, tug, [0, 0.22, 0]);
  mesh(new THREE.BoxGeometry(0.46, 0.27, 0.45), tractorPaint, tug, [0.22, 0.42, 0]);
  mesh(new THREE.BoxGeometry(0.18, 0.12, 0.29), doors, tug, [-0.27, 0.37, 0]);
  mesh(new THREE.BoxGeometry(0.07, 0.18, 0.29), doors, tug, [-0.35, 0.46, 0]);
  mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.25, 7), doors, tug, [-0.05, 0.46, 0], [0, 0, -0.35]);
  mesh(new THREE.SphereGeometry(0.045, 8, 6), lamp, tug, [0.46, 0.44, 0.14]);
  mesh(new THREE.SphereGeometry(0.045, 8, 6), lamp, tug, [0.46, 0.44, -0.14]);
  for (const x of [-0.3, 0.29]) {
    for (const z of [-0.27, 0.27]) {
      mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.095, 12), doors, tug, [x, 0.14, z], [Math.PI / 2, 0, 0]);
      mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.101, 10), tractorPaint, tug, [x, 0.14, z], [Math.PI / 2, 0, 0]);
    }
  }
  mesh(new THREE.BoxGeometry(0.5, 0.045, 0.07), doors, tug, [-0.66, 0.16, 0]);
  mesh(new THREE.BoxGeometry(0.76, 0.12, 0.49), tractorPaint, tug, [-1.18, 0.19, 0]);
  for (const z of [-0.27, 0.27]) {
    mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 12), doors, tug, [-1.18, 0.13, z], [Math.PI / 2, 0, 0]);
  }
  mesh(new THREE.BoxGeometry(0.32, 0.27, 0.38), crateWood, tug, [-1.36, 0.38, 0]);
  mesh(new THREE.BoxGeometry(0.27, 0.2, 0.31), crateWood, tug, [-1.03, 0.35, 0]);
  for (const x of [-7.8, -7.4, -4.7]) {
    mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.37, 12), tractorPaint, airfield, [x, 0.15, -3.9]);
    for (const y of [0.04, 0.27]) {
      mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.025, 12), doors, airfield, [x, y, -3.9]);
    }
  }

  // Small articulated birds travel in a loose formation in the middle distance.
  const flock = new THREE.Group();
  scene.add(flock);
  const birds = [];
  const birdMaterial = standard(0x424c50);
  for (let i = 0; i < 7; i++) {
    const bird = new THREE.Group();
    flock.add(bird);
    bird.position.set((i % 4) * 0.85, Math.sin(i * 1.8) * 0.28, -Math.floor(i / 4) * 1.1);
    mesh(new THREE.SphereGeometry(0.09, 8, 6), birdMaterial, bird).scale.set(1.5, 0.65, 0.65);
    const wings = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      bird.add(pivot);
      const wingGeometry = new THREE.BufferGeometry();
      wingGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
        0.07, 0, 0, -0.09, 0, 0,
        0.045, 0.025, side * 0.22, -0.12, 0.025, side * 0.22,
        -0.11, 0.045, side * 0.43
      ], 3));
      wingGeometry.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
      wingGeometry.computeVertexNormals();
      const wingMaterial = birdMaterial.clone();
      wingMaterial.side = THREE.DoubleSide;
      mesh(wingGeometry, wingMaterial, pivot);
      wings.push(pivot);
    }
    birds.push({ bird, wings });
  }

  // Batch stationary parts by material. Moving propeller and bird groups stay separate.
  function batchParts(group, recursive = false) {
    group.updateMatrixWorld(true);
    const inverse = group.matrixWorld.clone().invert();
    const batches = new Map();
    const collect = object => {
      if (!object.isMesh || Array.isArray(object.material)) return;
      const list = batches.get(object.material) || [];
      list.push(object);
      batches.set(object.material, list);
    };
    if (recursive) group.traverse(collect);
    else group.children.forEach(collect);
    for (const [material, parts] of batches) {
      if (parts.length < 2) continue;
      const geometries = parts.map(part => {
        const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
        geometry.applyMatrix4(inverse.clone().multiply(part.matrixWorld));
        return geometry;
      });
      const merged = mergeGeometries(geometries);
      geometries.forEach(geometry => geometry.dispose());
      if (!merged) continue;
      parts.forEach(part => {
        part.removeFromParent();
        part.geometry.dispose();
      });
      mesh(merged, material, group);
    }
  }
  batchParts(aircraft);
  batchParts(airfield, true);

  // Short meadow tufts bend from their roots in a slow passing breeze.
  const bladePositions = [];
  for (let blade = 0; blade < 7; blade++) {
    const angle = blade * Math.PI * 2 / 7;
    const x = Math.cos(angle) * 0.035, z = Math.sin(angle) * 0.035;
    const dx = Math.cos(angle + 1.57) * 0.012, dz = Math.sin(angle + 1.57) * 0.012;
    bladePositions.push(x - dx, 0, z - dz, x + dx, 0, z + dz,
      x * 2.2, 0.11 + hash(blade, 12) * 0.08, z * 2.2);
  }
  const tuftGeometry = new THREE.BufferGeometry();
  tuftGeometry.setAttribute('position', new THREE.Float32BufferAttribute(bladePositions, 3));
  tuftGeometry.computeVertexNormals();
  const tuftMaterial = fieldMaterial(0xffffff);
  tuftMaterial.side = THREE.DoubleSide;
  tuftMaterial.onBeforeCompile = shader => {
    shader.uniforms.meadowTime = meadowTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float meadowTime;')
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float gust = sin(instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.55 - meadowTime * 1.7);
        transformed.x += (0.45 + gust * 0.55) * position.y * position.y * 2.0;
      `);
  };
  const tuftSites = [];
  for (let i = 0; i < 6500; i++) {
    const x = -16.8 + hash(i, 42) * 33.6;
    const z = -6.8 + hash(i, 73) * 9.7;
    if (Math.abs(z) < 1.35 || (x > -8.2 && x < 0.5 && z > -6.2 && z < -4.4)) continue;
    tuftSites.push([x, z]);
  }
  const tufts = new THREE.InstancedMesh(tuftGeometry, tuftMaterial, tuftSites.length);
  const tuftTransform = new THREE.Object3D();
  const tuftGreen = new THREE.Color(0x719447), tuftGold = new THREE.Color(0xb0a05c);
  tuftSites.forEach(([x, z], i) => {
    tuftTransform.position.set(x, -0.046, z);
    tuftTransform.rotation.y = hash(x, z) * Math.PI * 2;
    tuftTransform.scale.setScalar(0.65 + hash(z, x) * 0.7);
    tuftTransform.updateMatrix();
    tufts.setMatrixAt(i, tuftTransform.matrix);
    tufts.setColorAt(i, tuftGreen.clone().lerp(tuftGold, noise(x * 0.3, z * 0.3)));
  });
  airfield.add(tufts);

  // Weathered outcrops on the slopes beyond the mown airfield.
  const rockShape = new THREE.DodecahedronGeometry(1, 1);
  const rockPositions = rockShape.attributes.position;
  for (let i = 0; i < rockPositions.count; i++) {
    const x = rockPositions.getX(i), y = rockPositions.getY(i), z = rockPositions.getZ(i);
    const roughness = 0.84 + hash(x * 8 + y, z * 8) * 0.24;
    rockPositions.setXYZ(i, x * roughness, y * roughness, z * roughness);
  }
  rockShape.computeVertexNormals();
  const outcropMaterial = fieldMaterial(0xffffff);
  outcropMaterial.flatShading = true;
  const outcrops = new THREE.InstancedMesh(rockShape, outcropMaterial, 110);
  const rockTransform = new THREE.Object3D();
  const granite = new THREE.Color(0x78796c), moss = new THREE.Color(0x68794e);
  for (let i = 0; i < outcrops.count; i++) {
    const x = -26 + hash(i, 101) * 52;
    const z = i % 2 ? -8.5 - hash(i, 102) * 7 : 5 + hash(i, 103) * 9;
    const distance = Math.hypot(Math.max(Math.abs(x) - 17, 0), Math.max(-7 - z, z - 3, 0));
    const slope = THREE.MathUtils.smoothstep(distance, 0, 27);
    const y = -0.045 - 19 * slope + (noise(x * 0.18, z * 0.18) - 0.5) * slope * (1 - slope) * 2;
    const size = 0.12 + Math.pow(hash(i, 104), 2) * 0.68;
    rockTransform.position.set(x, y - size * 0.16, z);
    rockTransform.rotation.set(hash(i, 105) * 0.4, hash(i, 106) * Math.PI * 2, hash(i, 107) * 0.3);
    rockTransform.scale.set(size * 1.4, size * 0.7, size);
    rockTransform.updateMatrix();
    outcrops.setMatrixAt(i, rockTransform.matrix);
    outcrops.setColorAt(i, granite.clone().lerp(moss, hash(i, 108) * 0.65));
  }
  airfield.add(outcrops);

  // Distant traffic shares the hero's geometry, with softer atmospheric colors.
  const trafficMaterials = new Map();
  function distantMaterial(material) {
    if (!trafficMaterials.has(material)) {
      const copy = material.clone();
      if (copy.color) copy.color.lerp(new THREE.Color(0x879ca7), 0.38);
      trafficMaterials.set(material, copy);
    }
    return trafficMaterials.get(material);
  }
  const traffic = [
    { x: 3.8, y: 1.2, z: -14, scale: 0.38, speed: 0.85 },
    { x: 1.8, y: 1.9, z: -16, scale: 0.34, speed: 0.85 },
    { x: 1.8, y: 0.55, z: -12.5, scale: 0.34, speed: 0.85 }
  ].map(route => {
    const plane = aircraft.clone(true);
    plane.traverse(part => {
      if (part.isMesh) part.material = distantMaterial(part.material);
    });
    plane.getObjectByName('trails').visible = false;
    plane.scale.setScalar(route.scale);
    scene.add(plane);
    return { ...route, plane, prop: plane.getObjectByName('propeller') };
  });

  // A fully modeled balloon drifts well behind the aircraft.
  const balloon = new THREE.Group();
  scene.add(balloon);
  const envelopeProfile = [
    [0.11, 0], [0.20, 0.18], [0.43, 0.4], [0.66, 0.68],
    [0.75, 0.94], [0.70, 1.22], [0.50, 1.45], [0.23, 1.56], [0.01, 1.58]
  ].map(([radius, y]) => new THREE.Vector2(radius, y));
  const envelope = new THREE.LatheGeometry(envelopeProfile, 72);
  const panelColors = [];
  const panelPalette = [0xd65b37, 0xf1b64d, 0x328f95, 0xf1b64d].map(c => new THREE.Color(c));
  for (let i = 0; i < envelope.attributes.position.count; i++) {
    const panel = Math.floor(envelope.attributes.uv.getX(i) * 12) % panelPalette.length;
    const color = panelPalette[panel];
    panelColors.push(color.r, color.g, color.b);
  }
  envelope.setAttribute('color', new THREE.Float32BufferAttribute(panelColors, 3));
  mesh(envelope, standard(0xffffff, { vertexColors: true, roughness: 0.8 }), balloon);
  const wicker = standard(0x9d6940);
  const rope = standard(0x6e5336);
  mesh(new THREE.BoxGeometry(0.36, 0.26, 0.32), wicker, balloon, [0, -0.55, 0]);
  mesh(new THREE.BoxGeometry(0.39, 0.045, 0.35), rope, balloon, [0, -0.42, 0]);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      rod(balloon, [x * 0.15, -0.41, z * 0.13], [x * 0.09, 0.06, z * 0.09], 0.012, rope);
    }
  }
  balloon.scale.setScalar(0.9);

  // Soft sprite clouds, drawn locally and reused at different depths.
  let seed = 19;
  function random() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 256; cloudCanvas.height = 128;
  const ctx = cloudCanvas.getContext('2d');
  const cloudPixels = ctx.createImageData(cloudCanvas.width, cloudCanvas.height);
  for (let y = 0; y < cloudCanvas.height; y++) {
    for (let x = 0; x < cloudCanvas.width; x++) {
      const u = x / cloudCanvas.width, v = y / cloudCanvas.height;
      const dx = (u - 0.5) * 2, dy = (v - 0.5) * 2;
      const edge = Math.max(0, 1 - dx * dx - dy * dy * 2.3);
      const billows = fractal(u * 6 + 12, v * 5 + 8);
      const alpha = THREE.MathUtils.clamp((edge + billows * 0.85 - 0.65) * 1.8, 0, 1) * edge;
      const i = (y * cloudCanvas.width + x) * 4;
      const light = 1 - v * 0.19;
      cloudPixels.data[i] = 230 * light;
      cloudPixels.data[i + 1] = 240 * light;
      cloudPixels.data[i + 2] = 245 * light;
      cloudPixels.data[i + 3] = alpha * 210;
    }
  }
  ctx.putImageData(cloudPixels, 0, 0);
  const cloudTexture = new THREE.CanvasTexture(cloudCanvas);
  cloudTexture.colorSpace = THREE.SRGBColorSpace;
  const cloudGroup = new THREE.Group();
  scene.add(cloudGroup);
  const cloudSprites = [];
  for (let i = 0; i < 20; i++) {
    const material = new THREE.SpriteMaterial({ map: cloudTexture, transparent: true, depthWrite: false, fog: false });
    const cloud = new THREE.Sprite(material);
    cloud.position.set((random() - 0.5) * 58, -3.5 + random() * 10, -8 - random() * 34);
    const size = 3 + random() * 6;
    cloud.scale.set(size, size * 0.5, 1);
    cloudGroup.add(cloud);
    cloudSprites.push(cloud);
  }
  for (let i = 0; i < 7; i++) {
    const material = new THREE.SpriteMaterial({ map: cloudTexture, transparent: true, depthWrite: false, fog: false });
    const cloud = new THREE.Sprite(material);
    cloud.position.set(-9 + i * 4, -1.8 + random() * 1.8, -4.5 - random() * 3);
    cloud.scale.set(5 + random() * 2, 2 + random(), 1);
    cloudGroup.add(cloud);
    cloudSprites.push(cloud);
  }
  // Layer smaller sunlit cloudlets over the larger distant cloud banks.
  for (let cluster = 0; cluster < 9; cluster++) {
    const x = -25 + cluster * 6.3;
    const y = -4 + random() * 7;
    const z = -13 - random() * 23;
    for (let puff = 0; puff < 4; puff++) {
      const cloud = new THREE.Sprite(new THREE.SpriteMaterial({
        map: cloudTexture, transparent: true, depthWrite: false, fog: false,
        color: new THREE.Color().setHSL(0.56, 0.09, 0.85 + random() * 0.12)
      }));
      cloud.position.set(x + puff * 0.85, y + random() * 0.6, z + random() * 1.5);
      const size = 1.8 + random() * 2.1;
      cloud.scale.set(size, size * (0.52 + random() * 0.23), 1);
      cloudGroup.add(cloud);
      cloudSprites.push(cloud);
    }
  }

  const chaseTarget = new THREE.Vector3();
  const desiredCamera = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  let previousTime = 0;
  let cameraReady = false;
  const sunrise = new THREE.Color(0xffb56d);
  const daylight = new THREE.Color(0xffe8c8);
  const sunset = new THREE.Color(0xff9465);
  const skyMorning = new THREE.Color(0xffe1c1);
  const skyDay = new THREE.Color(0xc8e8ff);
  const skyEvening = new THREE.Color(0xf1b5bc);
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  const shadowContext = shadowCanvas.getContext('2d');
  const shadowGradient = shadowContext.createRadialGradient(64, 64, 4, 64, 64, 62);
  shadowGradient.addColorStop(0, 'rgba(15,22,26,0.55)');
  shadowGradient.addColorStop(0.55, 'rgba(15,22,26,0.25)');
  shadowGradient.addColorStop(1, 'rgba(15,22,26,0)');
  shadowContext.fillStyle = shadowGradient;
  shadowContext.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 3.6),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false }));
  scene.add(contactShadow);
  function resize() {
    const width = canvas.clientWidth || window.innerWidth, height = canvas.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  function render({ flight, bank, pitch, altitude, airfieldStrength, cloudStrength, profile, time, pointerX, pointerY, motion }) {
    meadowTime.value = time;
    balloon.position.set(-2 + Math.sin(time * 0.08) * 1.4 - flight * 5,
      2.1 + Math.sin(time * 0.22) * 0.18, -23);
    balloon.rotation.z = Math.sin(time * 0.3) * 0.025;
    const mobile = window.innerWidth < 700;
    const scale = mobile ? Math.min(0.66, 0.95 * window.innerWidth / window.innerHeight) : 0.88;
    const opening = 1 - THREE.MathUtils.smoothstep(flight, 0.02, 0.85);
    const daylightAmount = THREE.MathUtils.smoothstep(flight, 0.02, 0.4);
    const eveningAmount = THREE.MathUtils.smoothstep(flight, 0.68, 1);
    sun.color.copy(sunrise).lerp(daylight, daylightAmount).lerp(sunset, eveningAmount);
    sun.position.set(-5 + flight * 8, 5 + Math.sin(flight * Math.PI) * 4, 5 - flight * 3);
    skyLight.color.copy(skyMorning).lerp(skyDay, daylightAmount).lerp(skyEvening, eveningAmount);
    aircraft.position.set(
      THREE.MathUtils.lerp(mobile ? -0.12 : 1.3, mobile ? 0.18 : 2.35, flight),
      -0.18 + altitude * 1.35 - (mobile ? 0.85 : 0),
      -0.45 + flight * 0.22
    );
    aircraft.rotation.order = 'YXZ';
    aircraft.rotation.set(bank * 0.72, -0.68 + Math.sin(flight * Math.PI) * 0.24 * altitude, pitch, 'YXZ');
    aircraft.scale.setScalar(scale);
    propeller.rotation.x = time * 26;
    propBlur.visible = motion;
    traffic.forEach(({ plane, prop, x, y, z, speed }, i) => {
      // Wrap well outside the camera frustum so aircraft enter and leave naturally.
      const leader = ((3.8 + time * speed + 23) % 46) - 23;
      const travel = leader + x - 3.8;
      plane.position.set(
        travel - flight * 5,
        y + Math.sin(time * 0.6 + i * 2) * 0.12,
        z
      );
      plane.rotation.set(Math.sin(time * 0.45 + i) * 0.08, 0, Math.sin(time * 0.55 + i) * 0.025, 'YXZ');
      prop.rotation.x = time * (23 + i * 3);
    });
    trailMaterial.opacity = 0.08 + 0.17 * Math.sin(flight * Math.PI);
    trails.visible = !mobile;
    landscape.position.x = -flight * 12;
    landscape.position.y = -3.0 * opening;
    cloudGroup.position.x = -flight * 9;
    cloudSprites.forEach((cloud, i) => { cloud.material.opacity = cloudStrength * (0.28 + (i % 4) * 0.08); });
    flock.visible = !mobile && flight > 0.08 && flight < 0.94;
    flock.scale.setScalar(0.7);
    flock.position.set(9 - flight * 14, 0.4 + Math.sin(flight * 5) * 0.7, -7 - flight * 3);
    flock.rotation.y = -0.45;
    birds.forEach(({ wings }, i) => {
      const flap = Math.sin(time * 5.5 + i * 1.7) * 0.55;
      wings[0].rotation.x = flap;
      wings[1].rotation.x = -flap;
    });
    // Align the runway with the aircraft's heading. The wheels meet it at
    // departure/arrival, and it recedes beneath the aircraft during climb.
    const heading = aircraft.rotation.y;
    const runwayPosition = flight < 0.5
      ? -7 + 17 * THREE.MathUtils.smoothstep(flight, 0, 0.23)
      : -10 + 20 * THREE.MathUtils.smoothstep(flight, 0.77, 1);
    const groundY = -0.18 - (mobile ? 0.85 : 0) - 0.845 * scale - 0.025;
    airfield.position.set(
      aircraft.position.x - Math.cos(heading) * runwayPosition,
      groundY,
      aircraft.position.z + Math.sin(heading) * runwayPosition
    );
    airfield.rotation.y = heading;
    airfield.visible = airfieldStrength > 0.025;
    fieldMaterials.forEach(m => { m.opacity = airfieldStrength; m.depthWrite = airfieldStrength > 0.95; });
    contactShadow.visible = airfieldStrength > 0.025;
    contactShadow.position.set(aircraft.position.x, groundY + 0.041, aircraft.position.z);
    contactShadow.rotation.order = 'YXZ';
    contactShadow.rotation.set(-Math.PI / 2, heading, 0, 'YXZ');
    contactShadow.scale.setScalar(scale * (1 + altitude * 0.2));
    contactShadow.material.opacity = airfieldStrength * (1 - altitude * 0.65);
    desiredCamera.set(
      pointerX * 0.2 + flight * 0.12 + profile * 0.55 - bank * 0.28
        + Math.sin(flight * Math.PI * 2) * (mobile ? 0.15 : 0.8),
      1.45 + pointerY * 0.13 + Math.abs(bank) * 0.14 + Math.sin(flight * Math.PI) * 0.32,
      9.5 - Math.sin(flight * Math.PI) * 0.55 - profile * (mobile ? 0 : 1.35)
    );
    desiredLook.set(mobile ? 0 : profile * 0.4, bank * 0.09, 0);
    const dt = Math.max(0, Math.min(0.05, time - previousTime));
    const smoothing = !cameraReady || !motion ? 1 : 1 - Math.exp(-dt * 4);
    camera.position.lerp(desiredCamera, smoothing);
    chaseTarget.lerp(desiredLook, smoothing);
    camera.lookAt(chaseTarget);
    camera.rotateZ(-bank * 0.065);
    previousTime = time;
    cameraReady = true;
    renderer.render(scene, camera);
  }
  return { resize, render };
}
