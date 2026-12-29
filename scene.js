import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { addSource, instanceSource, loadBiplane, loadModel, cloneAnimated, enableSceneDetails } from './asset-models.js';

const vec = (x, y, z) => new THREE.Vector3(x, y, z);

export function createFlightScene(canvas) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x9ab7c4, 38, 145);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 180);
  const smallDevice = window.innerWidth < 700 || (navigator.hardwareConcurrency || 8) <= 4;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
  const gl = renderer.getContext();
  const debugRenderer = gl.getExtension('WEBGL_debug_renderer_info');
  const gpuName = debugRenderer ? gl.getParameter(debugRenderer.UNMASKED_RENDERER_WEBGL) : '';
  const software = /swiftshader|llvmpipe|software/i.test(gpuName);
  const lowPower = smallDevice || software;
  document.body.classList.toggle('low-power', lowPower);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, software ? 0.65 : lowPower ? 0.85 : 1.25));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  let dirty = true;
  let aircraftLoaded = false;
  const invalidate = () => { dirty = true; };
  THREE.DefaultLoadingManager.onProgress = invalidate;
  const planeModel = loadBiplane();
  planeModel.then(() => enableSceneDetails()).catch(() => {});
  const afterHero = callback => {
    planeModel.then(() => window.setTimeout(callback, 1400)).catch(() => {});
  };
  // Sample the sky portion of the CC0 panorama so the ground in the HDR
  // never appears behind the modeled landscape.
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { skyMap: { value: null }, skyReady: { value: 0 }, skyAngle: { value: 0.65 }, warmth: { value: 0 } },
    vertexShader: `
      varying vec3 worldPosition;
      void main() {
        worldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPosition, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D skyMap;
      uniform float skyReady, skyAngle, warmth;
      varying vec3 worldPosition;
      void main() {
        vec3 d = normalize(worldPosition - cameraPosition);
        float h = clamp((d.y + 0.19) * 1.8, 0.0, 1.0);
        float u = atan(d.z, d.x) * 0.15915494 + 0.5 + skyAngle;
        vec3 clouds = texture2D(skyMap, vec2(fract(u), mix(0.60, 0.88, h))).rgb;
        vec3 gradient = mix(vec3(0.53, 0.70, 0.77), vec3(0.13, 0.36, 0.59), h);
        vec3 color = mix(gradient, clouds, skyReady * 0.78);
        color = mix(color, color * vec3(1.22, 0.92, 0.75), warmth * (1.0 - h) * 0.48);
        float sunGlow = pow(max(dot(d, normalize(vec3(0.55, 0.20, -1.0))), 0.0), 24.0);
        color += vec3(1.0, 0.58, 0.27) * sunGlow * (0.18 + 0.55 * warmth);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(130, 32, 16), skyMaterial);
  skyDome.renderOrder = -1000;
  scene.add(skyDome);
  afterHero(() => new RGBELoader().load('./assets/cloud-layers.hdr', sky => {
    skyMaterial.uniforms.skyMap.value = sky;
    skyMaterial.uniforms.skyReady.value = 1;
    invalidate();
  }, undefined, error => console.warn('Cloud sky unavailable', error)));
  const pmrem = new THREE.PMREMGenerator(renderer);
  afterHero(() => new RGBELoader().load('./assets/alps-field.hdr', hdr => {
    const environment = pmrem.fromEquirectangular(hdr);
    scene.environment = environment.texture;
    scene.environmentIntensity = 0.65;
    hdr.dispose();
    pmrem.dispose();
    invalidate();
  }, undefined, () => pmrem.dispose()));
  const skyLight = new THREE.HemisphereLight(0xd4e8f5, 0x526171, 1.35);
  scene.add(skyLight);
  const sun = new THREE.DirectionalLight(0xffd3a0, 2.5);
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
  const standard = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, ...extra });

  const aircraft = new THREE.Group();
  scene.add(aircraft);
  const planeReady = planeModel.then(model => {
    aircraft.add(model);
    aircraftLoaded = true;
    invalidate();
    return model;
  }).catch(error => {
    console.error('The aircraft model could not be loaded', error);
    document.body.classList.add('scene-fallback');
    return null;
  });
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
  const terrainGeometry = new THREE.PlaneGeometry(150, 70, lowPower ? 110 : 160, lowPower ? 60 : 90);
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
  function deferredTexture(path, color) {
    const placeholder = document.createElement('canvas');
    placeholder.width = placeholder.height = 1;
    const context = placeholder.getContext('2d');
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const texture = new THREE.CanvasTexture(placeholder);
    afterHero(() => textureLoader.load(path, loaded => {
      // Reallocate GPU storage when replacing the 1×1 placeholder.
      texture.dispose();
      texture.image = loaded.image;
      texture.needsUpdate = true;
      loaded.dispose();
      invalidate();
    }, undefined, error => console.warn('Texture unavailable', path, error)));
    return texture;
  }
  const rockMap = deferredTexture('./assets/rocky-diffuse.jpg', '#ffffff');
  const rockNormal = deferredTexture('./assets/rocky-normal.jpg', '#8080ff');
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
  const mountainRange = addSource(landscape, 'alpine-mountain-range.glb',
    { size: 92, axis: 'x' }, [0, -27, -55], model => {
      // The source includes a display plinth. Hide it when placing the range.
      model.traverse(part => { if (part.name === 'Side') part.visible = false; });
    });
  mountainRange.scale.z = 0.26;

  // Place imported trees on the slopes, batching each model for performance.
  const treeMatrices = [[], []];
  const treeTransform = new THREE.Object3D();
  for (let i = 0; i < positions.count; i += 2) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    if (z > -14 || z < -53 || y < -10.05 || y > -6.6 || normals.getY(i) < 0.72) continue;
    if (Math.abs(z - riverZ(x)) < riverWidth(x) * 2.5) continue;
    if (hash(x * 3, z * 3) > noise(x * 0.24 + 4, z * 0.24) * 0.32) continue;
    treeTransform.position.set(x, y - 0.05, z);
    treeTransform.rotation.y = hash(z, x) * Math.PI * 2;
    const size = 0.48 + hash(x + 2, z) * 0.65;
    treeTransform.scale.setScalar(size);
    treeTransform.updateMatrix();
    treeMatrices[hash(x, z) > 0.77 ? 1 : 0].push(treeTransform.matrix.clone());
  }
  instanceSource(landscape, 'nature-tall-pine-tree-detailed.glb', { size: 1, axis: 'y' }, treeMatrices[0],
    material => material.color.set(0x77975c)).catch(console.warn);
  instanceSource(landscape, 'nature-tree-oak.glb', { size: 0.85, axis: 'y' }, treeMatrices[1],
    material => material.color.set(0xb49e60)).catch(console.warn);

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
      'gl_FragColor = vec4( mix( color * vec3( 0.32, 0.75, 0.74 ), base.rgb, 0.13 ) + ripple * 0.004, 1.0 );'
    )
  };
  const water = lowPower
    ? new THREE.Mesh(waterGeometry, new THREE.MeshStandardMaterial({
      color: 0x299e99, roughness: 0.25, metalness: 0.2
    }))
    : new Reflector(waterGeometry, {
      color: 0x43b5ac, textureWidth: 192, textureHeight: 128, clipBias: 0.003,
      multisample: 0, shader: waterShader
    });
  water.rotation.x = -Math.PI / 2;
  water.position.y = -9.65;
  landscape.add(water);
  if (!lowPower) {
    const reflect = water.onBeforeRender;
    let lastReflection = -Infinity;
    water.onBeforeRender = function (...args) {
      // Refresh the reflection at most once per second.
      const now = performance.now();
      if (now - lastReflection > 1000) {
        lastReflection = now;
        reflect.apply(this, args);
      }
    };
  }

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
  const grass = fieldMaterial(0x546758);
  const fieldTexture = deferredTexture('./assets/grass-diffuse.jpg', '#aab689');
  const fieldNormal = deferredTexture('./assets/grass-normal.jpg', '#8080ff');
  fieldTexture.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [fieldTexture, fieldNormal]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(32, 24);
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  grass.map = fieldTexture;
  grass.normalMap = fieldNormal;
  grass.normalScale.set(0.3, 0.3);
  // Extend the airfield into the surrounding valley. The runway and buildings
  // sit on the level center while the outer slopes descend into the terrain.
  const fieldGround = new THREE.PlaneGeometry(120, 90, 64, 48);
  fieldGround.rotateX(-Math.PI / 2);
  fieldGround.translate(0, 0, -10);
  const groundPositions = fieldGround.attributes.position;
  const groundColors = [];
  const meadow = new THREE.Color(0xa0b660);
  const dryGrass = new THREE.Color(0xbca56b);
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
        vec4 fieldBase = diffuseColor;
        #include <map_fragment>
        diffuseColor.rgb = mix(fieldBase.rgb, diffuseColor.rgb, 0.48);
        float breezeLight = sin(vMeadowPosition.x * 0.32 + vMeadowPosition.y * 0.18 - meadowTime * 0.45)
          * 0.65 + sin(vMeadowPosition.y * 0.47 + meadowTime * 0.3) * 0.35;
        diffuseColor.rgb *= 1.0 + breezeLight * 0.055;
      `);
  };
  mesh(fieldGround, grass, airfield);
  // All buildings and equipment are downloaded 3D models.
  const registerFieldModel = model => model.traverse(part => {
    if (!part.isMesh) return;
    const materials = Array.isArray(part.material) ? part.material : [part.material];
    const copies = materials.map(material => {
      const copy = material.clone();
      copy.transparent = true;
      fieldMaterials.push(copy);
      return copy;
    });
    part.material = Array.isArray(part.material) ? copies : copies[0];
  });
  const adjustedRunways = new WeakSet();
  const registerRunway = model => {
    model.traverse(part => {
      if (!part.isMesh || adjustedRunways.has(part.geometry)) return;
      adjustedRunways.add(part.geometry);
      const position = part.geometry.getAttribute('position');
      // Scale the existing edge lights down to suit the aircraft.
      for (let i = 0; i < position.count; i++) {
        const y = position.getY(i), z = position.getZ(i);
        if (y < 0.06 || Math.abs(z) < 0.28) continue;
        const x = position.getX(i);
        const centerX = Math.round((x + 1.75) / 0.5) * 0.5 - 1.75;
        position.setXYZ(i, centerX + (x - centerX) * 0.4,
          0.02 + (y - 0.02) * 0.4,
          Math.sign(z) * 0.35 + (z - Math.sign(z) * 0.35) * 0.4);
      }
      position.needsUpdate = true;
    });
    registerFieldModel(model);
  };
  for (let i = 0; i < 7; i++) {
    const segment = addSource(airfield, 'airport-runway-lights.glb',
      { size: 3.86, axis: 'x' }, [(i - 3) * 3.86, -0.04, 0], registerRunway);
    segment.scale.z = 2.55;
  }
  for (const x of [-7, -3.8, -0.6]) {
    addSource(airfield, 'aircraft-hangar.glb', { size: 2.35, axis: 'x' }, [x, -0.02, -5.3], registerFieldModel);
  }
  addSource(airfield, 'airport-control-tower.glb', { size: 1.55, axis: 'y' }, [2, -0.02, -5.5], registerFieldModel);
  addSource(airfield, 'airport-windsock.glb', { size: 1.3, axis: 'y' }, [4, -0.02, -2.3], registerFieldModel);
  addSource(airfield, 'airport-baggage-tug.glb', { size: 0.85, axis: 'x', yaw: Math.PI / 2 }, [7.2, -0.02, -3.5], registerFieldModel);
  addSource(airfield, 'airport-baggage-cart.glb', { size: 0.7, axis: 'x', yaw: Math.PI / 2 }, [5.9, -0.02, -3.5], registerFieldModel);
  addSource(airfield, 'airport-fuel-truck.glb', { size: 1.05, axis: 'x', yaw: Math.PI / 2 }, [-9.5, -0.02, -5.4], registerFieldModel);
  for (const x of [-7.8, -7.4, -4.7]) {
    addSource(airfield, 'survival-barrel-open.glb', { size: 0.35, axis: 'y' }, [x, -0.02, -3.9], registerFieldModel);
  }
  for (const x of [-6.8, -6.35, -5.9]) {
    addSource(airfield, 'wooden-crate.glb', { size: 0.38, axis: 'x' }, [x, -0.02, -3.7], registerFieldModel);
  }

  // Imported seabirds glide through the valley.
  const flock = new THREE.Group();
  scene.add(flock);
  const birdMixers = [];
  loadModel('animated-crow.glb').then(gltf => {
    for (let i = 0; i < (lowPower ? 2 : 5); i++) {
      const source = cloneAnimated(gltf.scene);
      const bounds = new THREE.Box3().setFromObject(source);
      const extent = bounds.getSize(new THREE.Vector3());
      const bird = new THREE.Group();
      const scale = 0.55 / Math.max(extent.x, extent.z);
      source.scale.setScalar(scale);
      bird.add(source);
      bird.rotation.y = Math.PI / 2;
      const mixer = new THREE.AnimationMixer(source);
      const clip = THREE.AnimationClip.findByName(gltf.animations, 'Fly');
      if (clip) {
        const action = mixer.clipAction(clip);
        action.play();
        action.time = i * 0.17;
        birdMixers.push(mixer);
      }
      bird.position.set((i % 3) * 0.85, Math.sin(i * 1.8) * 0.28, -Math.floor(i / 3) * 1.1);
      flock.add(bird);
    }
  }).catch(console.warn);

  // Reuse a downloaded grass clump as an instanced ground cover.
  const grassMatrices = [];
  const grassTransform = new THREE.Object3D();
  for (let i = 0; i < (lowPower ? 100 : 260); i++) {
    const x = -16.8 + hash(i, 42) * 33.6;
    const z = -6.8 + hash(i, 73) * 9.7;
    if (Math.abs(z) < 1.35 || (x > -8.2 && x < 0.5 && z > -6.8 && z < -3.1)) continue;
    grassTransform.position.set(x, -0.045, z);
    grassTransform.rotation.y = hash(x, z) * Math.PI * 2;
    grassTransform.scale.setScalar(0.65 + hash(z, x) * 0.7);
    grassTransform.updateMatrix();
    grassMatrices.push(grassTransform.matrix.clone());
  }
  instanceSource(airfield, 'nature-grass-large.glb', { size: 0.08, axis: 'y' }, grassMatrices, material => {
    material.vertexColors = false;
    material.color.set(0x829852);
    material.transparent = true;
    fieldMaterials.push(material);
    material.onBeforeCompile = shader => {
      shader.uniforms.meadowTime = meadowTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float meadowTime;')
        .replace('#include <begin_vertex>', `
          #include <begin_vertex>
          float gust = sin(instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.55 - meadowTime * 1.7);
          transformed.x += gust * max(position.y, 0.0) * max(position.y, 0.0) * 0.08;
        `);
    };
  }).catch(console.warn);

  // Instanced low-poly stones cover the slopes. Detailed scanned boulders
  // provide a closer foreground layer.
  const rockMatrices = [];
  const rockTransform = new THREE.Object3D();
  for (let i = 0; i < 110; i++) {
    const x = -26 + hash(i, 101) * 52;
    const z = i % 2 ? -8.5 - hash(i, 102) * 7 : 5 + hash(i, 103) * 9;
    const distance = Math.hypot(Math.max(Math.abs(x) - 17, 0), Math.max(-7 - z, z - 3, 0));
    const slope = THREE.MathUtils.smoothstep(distance, 0, 27);
    const y = -0.045 - 19 * slope + (noise(x * 0.18, z * 0.18) - 0.5) * slope * (1 - slope) * 2;
    rockTransform.position.set(x, y - 0.06, z);
    rockTransform.rotation.set(0, hash(i, 106) * Math.PI * 2, 0);
    rockTransform.scale.setScalar(0.12 + Math.pow(hash(i, 104), 2) * 0.68);
    rockTransform.updateMatrix();
    rockMatrices.push(rockTransform.matrix.clone());
  }
  const fadeMaterial = material => {
    material.transparent = true;
    fieldMaterials.push(material);
  };
  instanceSource(airfield, 'nature-stone-large.glb', { size: 1, axis: 'x' }, rockMatrices, fadeMaterial).catch(console.warn);
  for (const [x, z, size] of [[-9, -7.2, 0.8], [9, -7.6, 0.65], [-12, -7.5, 0.7]]) {
    addSource(airfield, 'nature-stone-large.glb', { size, axis: 'x' }, [x, -0.06, z], registerFieldModel);
  }

  // Distant traffic shares the imported aircraft geometry.
  const traffic = [
    { x: 3.8, y: 1.2, z: -14, scale: 0.38, speed: 0.85 },
    { x: 1.8, y: 1.9, z: -16, scale: 0.34, speed: 0.85 },
    { x: 1.8, y: 0.55, z: -12.5, scale: 0.34, speed: 0.85 }
  ].map(route => {
    const plane = new THREE.Group();
    scene.add(plane);
    planeReady.then(model => {
      if (model) plane.add(model.clone(true));
      const trail = aircraft.getObjectByName('trails')?.clone(true);
      if (trail) { trail.visible = false; plane.add(trail); }
    });
    plane.scale.setScalar(route.scale);
    return { ...route, plane };
  });

  const balloon = addSource(scene, 'rainbow-hot-air-balloon.glb',
    { size: 2.2, axis: 'y', centered: true }, [0, 0, 0]);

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
    invalidate();
  }
  function render({ flight, bank, pitch, altitude, airfieldStrength, cloudStrength, profile, time, pointerX, pointerY, motion }) {
    meadowTime.value = time;
    const mobile = window.innerWidth < 700;
    balloon.position.set((mobile ? 4.4 : -2) + Math.sin(time * 0.08) * 1.4 - flight * 5,
      2.1 + Math.sin(time * 0.22) * 0.18, -23);
    balloon.rotation.z = Math.sin(time * 0.3) * 0.025;
    const scale = mobile ? Math.min(0.8, 1.45 * window.innerWidth / window.innerHeight) : 0.88;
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
    aircraft.rotation.set(bank * 0.72, -0.82 + Math.sin(flight * Math.PI) * 0.24 * altitude, pitch, 'YXZ');
    aircraft.scale.setScalar(scale);
    const propeller = aircraft.getObjectByName('propeller');
    if (propeller) propeller.rotation.z = time * 26;
    traffic.forEach(({ plane, x, y, z, speed }, i) => {
      plane.visible = flight > 0.12 && flight < 0.9;
      // Wrap well outside the camera frustum so aircraft enter and leave naturally.
      const leader = ((3.8 + time * speed + 23) % 46) - 23;
      const travel = leader + x - 3.8;
      plane.position.set(
        travel - flight * 5,
        y + Math.sin(time * 0.6 + i * 2) * 0.12,
        z
      );
      plane.rotation.set(Math.sin(time * 0.45 + i) * 0.08, 0, Math.sin(time * 0.55 + i) * 0.025, 'YXZ');
      const prop = plane.getObjectByName('propeller');
      if (prop) prop.rotation.z = time * (23 + i * 3);
    });
    trailMaterial.opacity = 0.08 + 0.17 * Math.sin(flight * Math.PI);
    trails.visible = !mobile;
    landscape.position.x = -flight * 12;
    landscape.position.y = -3.0 * opening;
    skyMaterial.uniforms.skyAngle.value = 0.65 + flight * 0.32;
    skyMaterial.uniforms.warmth.value = 1 - daylightAmount + eveningAmount * 0.7;
    water.visible = flight > 0.12;
    flock.visible = !mobile && flight > 0.08 && flight < 0.94;
    flock.scale.setScalar(0.7);
    flock.position.set(9 - flight * 14, 0.4 + Math.sin(flight * 5) * 0.7, -7 - flight * 3);
    flock.rotation.y = -0.45;
    flock.children.forEach((bird, i) => {
      bird.rotation.z = Math.sin(time * 1.5 + i * 1.7) * 0.09;
      bird.rotation.x = Math.sin(time * 1.1 + i) * 0.13;
    });
    const birdDelta = Math.max(0, Math.min(0.05, time - previousTime));
    birdMixers.forEach(mixer => mixer.update(birdDelta));
    // Align the runway with the aircraft's heading. The wheels meet it at
    // departure/arrival, and it recedes beneath the aircraft during climb.
    const heading = aircraft.rotation.y;
    const runwayPosition = flight < 0.5
      ? -3 + 13 * THREE.MathUtils.smoothstep(flight, 0, 0.23)
      : -10 + 20 * THREE.MathUtils.smoothstep(flight, 0.77, 1);
    const groundY = -0.18 - (mobile ? 0.85 : 0) - 0.69 * scale - 0.025;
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
      1.95 + pointerY * 0.13 + Math.abs(bank) * 0.14 + Math.sin(flight * Math.PI) * 0.32,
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
    dirty = false;
    if (aircraftLoaded) document.body.classList.remove('scene-loading');
  }
  return { resize, render, invalidate, needsRender: () => dirty };
}
