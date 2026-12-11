import * as THREE from 'three';
import {
  OCEAN_LEVEL,
  ISLAND_RADIUS,
  SKY_ISLANDS,
  CRYSTAL_LOCATIONS,
  getTerrainHeight,
  getTerrainNormal,
} from './terrain_math.js';

export const SKY_PRESETS = ['Daylight', 'Golden Sunset', 'Starlight'];

const PRESET_CONFIGS = {
  Daylight: {
    zenith: 0x2b6cb0,
    horizon: 0xaedcf7,
    fogColor: 0xa8d8f0,
    fogDensity: 0.0024,
    sunColor: 0xfff5e0,
    sunIntensity: 1.65,
    sunPos: [70, 95, 45],
    hemiSky: 0x9be0ff,
    hemiGround: 0x3b6e4c,
    hemiIntensity: 0.85,
    ambientIntensity: 0.28,
    oceanColor: 0x168aad,
    cloudColor: 0xffffff,
    cloudOpacity: 0.9,
    starOpacity: 0.0,
  },
  'Golden Sunset': {
    zenith: 0x2c2255,
    horizon: 0xff8c5a,
    fogColor: 0xf4976c,
    fogDensity: 0.0029,
    sunColor: 0xff9e5e,
    sunIntensity: 1.55,
    sunPos: [-95, 28, -55],
    hemiSky: 0xffb38a,
    hemiGround: 0x4a3548,
    hemiIntensity: 0.72,
    ambientIntensity: 0.25,
    oceanColor: 0x1b5c7a,
    cloudColor: 0xffd1b3,
    cloudOpacity: 0.88,
    starOpacity: 0.25,
  },
  Starlight: {
    zenith: 0x050816,
    horizon: 0x14244a,
    fogColor: 0x0f1b38,
    fogDensity: 0.0031,
    sunColor: 0xaecbff,
    sunIntensity: 0.85,
    sunPos: [-50, 85, 65],
    hemiSky: 0x4b6cb7,
    hemiGround: 0x131d2b,
    hemiIntensity: 0.55,
    ambientIntensity: 0.24,
    oceanColor: 0x0b3954,
    cloudColor: 0x4b6584,
    cloudOpacity: 0.55,
    starOpacity: 0.95,
  },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildMainIsland() {
  const size = 240;
  const segments = 150;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const color = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const normal = getTerrainNormal(x, z);
    const slope = normal.y;

    if (y < -1.5) {
      color.setHex(0x1f4e5f);
    } else if (y < 1.8) {
      color.setHex(0xe2c792);
    } else if (y > 21.5) {
      color.setHex(0xd6dee6);
    } else if (slope < 0.77 || y > 16.5) {
      color.setHex(0x6e7880);
    } else if (y < 8.5) {
      color.setHex(0x4ca65a);
    } else {
      color.setHex(0x3a844b);
    }

    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

function buildOcean() {
  const geo = new THREE.PlaneGeometry(900, 900, 64, 64);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const baseXZ = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    baseXZ[i * 2] = pos.getX(i);
    baseXZ[i * 2 + 1] = pos.getZ(i);
  }

  const mat = new THREE.MeshStandardMaterial({
    color: PRESET_CONFIGS.Daylight.oceanColor,
    transparent: true,
    opacity: 0.82,
    roughness: 0.16,
    metalness: 0.18,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = OCEAN_LEVEL;
  mesh.receiveShadow = true;
  mesh.userData.baseXZ = baseXZ;
  return mesh;
}

function isNearCrystal(x, z, minDist) {
  for (const c of CRYSTAL_LOCATIONS) {
    if (Math.hypot(x - c.x, z - c.z) < minDist) return true;
  }
  return false;
}

function buildPineTrees(rng) {
  const group = new THREE.Group();
  const placements = [];

  for (let attempt = 0; attempt < 900 && placements.length < 165; attempt++) {
    const angle = rng() * Math.PI * 2;
    const radius = 10 + rng() * (ISLAND_RADIUS - 16);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = getTerrainHeight(x, z);
    const normal = getTerrainNormal(x, z);

    if (y > 2.2 && y < 19.5 && normal.y > 0.82 && !isNearCrystal(x, z, 4.0)) {
      placements.push({
        x,
        y,
        z,
        scale: 0.75 + rng() * 0.75,
        rotY: rng() * Math.PI * 2,
      });
    }
  }

  const count = placements.length;
  if (count === 0) return group;

  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 1.8, 7);
  trunkGeo.translate(0, 0.9, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d2e, roughness: 0.95 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  trunks.castShadow = true;
  trunks.receiveShadow = true;

  const cone1Geo = new THREE.ConeGeometry(1.45, 2.8, 7);
  cone1Geo.translate(0, 2.7, 0);
  const cone2Geo = new THREE.ConeGeometry(1.1, 2.3, 7);
  cone2Geo.translate(0, 4.1, 0);

  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x26613a, roughness: 0.85 });
  const cones1 = new THREE.InstancedMesh(cone1Geo, foliageMat, count);
  const cones2 = new THREE.InstancedMesh(cone2Geo, foliageMat, count);
  cones1.castShadow = true;
  cones1.receiveShadow = true;
  cones2.castShadow = true;
  cones2.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const p = placements[i];
    dummy.position.set(p.x, p.y - 0.15, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    cones1.setMatrixAt(i, dummy.matrix);
    cones2.setMatrixAt(i, dummy.matrix);
  }

  group.add(trunks, cones1, cones2);
  return group;
}

function buildRocks(rng) {
  const placements = [];
  for (let attempt = 0; attempt < 500 && placements.length < 85; attempt++) {
    const angle = rng() * Math.PI * 2;
    const radius = 8 + rng() * (ISLAND_RADIUS - 4);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = getTerrainHeight(x, z);

    if (y > -0.5 && !isNearCrystal(x, z, 3.0)) {
      placements.push({
        x,
        y,
        z,
        sx: 0.7 + rng() * 1.6,
        sy: 0.5 + rng() * 1.1,
        sz: 0.7 + rng() * 1.6,
        rx: rng() * Math.PI,
        ry: rng() * Math.PI,
        rz: rng() * Math.PI,
      });
    }
  }

  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x7b848c,
    roughness: 0.92,
    metalness: 0.05,
  });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, placements.length);
  rocks.castShadow = true;
  rocks.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    dummy.position.set(p.x, p.y + p.sy * 0.25, p.z);
    dummy.rotation.set(p.rx, p.ry, p.rz);
    dummy.scale.set(p.sx, p.sy, p.sz);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  return rocks;
}

function buildSkyIslands(rng) {
  const group = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({
    color: 0x52ad63,
    roughness: 0.85,
  });
  const undersideMat = new THREE.MeshStandardMaterial({
    color: 0x6f7480,
    roughness: 0.92,
  });
  const rimRockMat = new THREE.MeshStandardMaterial({
    color: 0x89919c,
    roughness: 0.9,
  });

  for (const island of SKY_ISLANDS) {
    const islandGroup = new THREE.Group();
    islandGroup.position.set(island.x, island.y, island.z);

    const capHeight = 1.2;
    const topGeo = new THREE.CylinderGeometry(island.radius, island.radius * 0.92, capHeight, 24);
    // Position top face at local y = 0 so island.y matches the walkable surface.
    topGeo.translate(0, -capHeight / 2, 0);
    const topMesh = new THREE.Mesh(topGeo, topMat);
    topMesh.receiveShadow = true;
    topMesh.castShadow = true;
    islandGroup.add(topMesh);

    const coneGeo = new THREE.ConeGeometry(island.radius * 0.92, island.thickness, 12);
    coneGeo.rotateX(Math.PI);
    coneGeo.translate(0, -capHeight - island.thickness / 2, 0);
    const coneMesh = new THREE.Mesh(coneGeo, undersideMat);
    coneMesh.castShadow = true;
    coneMesh.receiveShadow = true;
    islandGroup.add(coneMesh);

    // Decorative rim boulders around the edge of each sky island.
    const rimCount = 5;
    for (let i = 0; i < rimCount; i++) {
      const a = (i / rimCount) * Math.PI * 2 + rng() * 0.5;
      const dist = island.radius * (0.72 + rng() * 0.14);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65 + rng() * 0.45, 0), rimRockMat);
      rock.position.set(Math.cos(a) * dist, 0.2, Math.sin(a) * dist);
      rock.rotation.set(rng() * 2, rng() * 2, rng() * 2);
      rock.castShadow = true;
      rock.receiveShadow = true;
      islandGroup.add(rock);
    }

    group.add(islandGroup);
  }

  return group;
}

function buildClouds(rng) {
  const group = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    transparent: true,
    opacity: 0.9,
  });

  const clouds = [];
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);

  for (let i = 0; i < 18; i++) {
    const cloud = new THREE.Group();
    const puffCount = 3 + Math.floor(rng() * 3);
    for (let j = 0; j < puffCount; j++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      const scale = 2.6 + rng() * 2.4;
      puff.scale.set(scale * 1.35, scale * 0.72, scale);
      puff.position.set((j - puffCount / 2) * 3.1, (rng() - 0.5) * 0.9, (rng() - 0.5) * 2.2);
      cloud.add(puff);
    }

    cloud.position.set(
      (rng() - 0.5) * 260,
      36 + rng() * 32,
      (rng() - 0.5) * 260
    );
    cloud.userData.speed = 1.2 + rng() * 1.6;
    clouds.push(cloud);
    group.add(cloud);
  }

  return { group, clouds, cloudMat };
}

function buildSkyDome() {
  const geo = new THREE.SphereGeometry(440, 32, 20);
  const uniforms = {
    uZenith: { value: new THREE.Color(PRESET_CONFIGS.Daylight.zenith) },
    uHorizon: { value: new THREE.Color(PRESET_CONFIGS.Daylight.horizon) },
  };

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.6));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  return { mesh: new THREE.Mesh(geo, mat), uniforms };
}

function buildStars(rng) {
  const count = 900;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(0.1 + rng() * 0.9);
    const r = 390;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 1.6,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });

  return new THREE.Points(geo, mat);
}

export function createWorld(scene) {
  const rng = mulberry32(42071);

  const mainIsland = buildMainIsland();
  const ocean = buildOcean();
  const trees = buildPineTrees(rng);
  const rocks = buildRocks(rng);
  const skyIslands = buildSkyIslands(rng);
  const { group: cloudGroup, clouds, cloudMat } = buildClouds(rng);
  const { mesh: skyDome, uniforms: skyUniforms } = buildSkyDome();
  const stars = buildStars(rng);

  const ambientLight = new THREE.AmbientLight(0xffffff, PRESET_CONFIGS.Daylight.ambientIntensity);
  const hemiLight = new THREE.HemisphereLight(
    PRESET_CONFIGS.Daylight.hemiSky,
    PRESET_CONFIGS.Daylight.hemiGround,
    PRESET_CONFIGS.Daylight.hemiIntensity
  );
  const sunLight = new THREE.DirectionalLight(
    PRESET_CONFIGS.Daylight.sunColor,
    PRESET_CONFIGS.Daylight.sunIntensity
  );
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.camera.left = -105;
  sunLight.shadow.camera.right = 105;
  sunLight.shadow.camera.top = 105;
  sunLight.shadow.camera.bottom = -105;
  sunLight.shadow.bias = -0.0006;

  scene.fog = new THREE.FogExp2(
    PRESET_CONFIGS.Daylight.fogColor,
    PRESET_CONFIGS.Daylight.fogDensity
  );

  const islandGroup = new THREE.Group();
  islandGroup.name = 'SkycrestArchipelago';
  islandGroup.add(
    mainIsland,
    ocean,
    trees,
    rocks,
    skyIslands,
    cloudGroup
  );

  scene.add(
    skyDome,
    stars,
    ambientLight,
    hemiLight,
    sunLight,
    islandGroup
  );

  let currentIndex = 0;
  let baseStarOpacity = PRESET_CONFIGS.Daylight.starOpacity;

  function applyPreset(nameOrIndex) {
    let idx = currentIndex;
    if (typeof nameOrIndex === 'number') {
      idx = ((Math.floor(nameOrIndex) % SKY_PRESETS.length) + SKY_PRESETS.length) % SKY_PRESETS.length;
    } else if (typeof nameOrIndex === 'string') {
      const found = SKY_PRESETS.indexOf(nameOrIndex);
      if (found !== -1) idx = found;
    }

    currentIndex = idx;
    const presetName = SKY_PRESETS[currentIndex];
    const cfg = PRESET_CONFIGS[presetName];

    skyUniforms.uZenith.value.setHex(cfg.zenith);
    skyUniforms.uHorizon.value.setHex(cfg.horizon);
    scene.fog.color.setHex(cfg.fogColor);
    scene.fog.density = cfg.fogDensity;

    sunLight.color.setHex(cfg.sunColor);
    sunLight.intensity = cfg.sunIntensity;
    sunLight.position.set(cfg.sunPos[0], cfg.sunPos[1], cfg.sunPos[2]);

    hemiLight.color.setHex(cfg.hemiSky);
    hemiLight.groundColor.setHex(cfg.hemiGround);
    hemiLight.intensity = cfg.hemiIntensity;
    ambientLight.intensity = cfg.ambientIntensity;

    ocean.material.color.setHex(cfg.oceanColor);
    cloudMat.color.setHex(cfg.cloudColor);
    cloudMat.opacity = cfg.cloudOpacity;

    baseStarOpacity = cfg.starOpacity;
    stars.material.opacity = baseStarOpacity;

    return presetName;
  }

  function cyclePreset() {
    return applyPreset((currentIndex + 1) % SKY_PRESETS.length);
  }

  function getPresetName() {
    return SKY_PRESETS[currentIndex];
  }

  function update(dt, elapsed) {
    // Animate ocean surface waves
    const pos = ocean.geometry.attributes.position;
    const baseXZ = ocean.userData.baseXZ;
    for (let i = 0; i < pos.count; i++) {
      const x = baseXZ[i * 2];
      const z = baseXZ[i * 2 + 1];
      const wave =
        Math.sin(x * 0.06 + elapsed * 1.4) * 0.28 +
        Math.cos(z * 0.05 + elapsed * 1.1) * 0.22;
      pos.setY(i, wave);
    }
    pos.needsUpdate = true;

    // Drift clouds gently across the archipelago
    for (const cloud of clouds) {
      cloud.position.x += cloud.userData.speed * dt;
      if (cloud.position.x > 140) {
        cloud.position.x = -140;
      }
    }

    // Subtle star twinkle when visible
    if (baseStarOpacity > 0) {
      stars.material.opacity = baseStarOpacity * (0.88 + 0.12 * Math.sin(elapsed * 1.8));
    }
  }

  applyPreset(0);

  return {
    applyPreset,
    cyclePreset,
    getPresetName,
    getExportRoot: () => islandGroup,
    update,
  };
}
