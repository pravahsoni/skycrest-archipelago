export const OCEAN_LEVEL = 0;
export const ISLAND_RADIUS = 85;

function clamp01(t) {
  return Math.max(0, Math.min(1, t));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic continuous height function for the main archipelago island.
 * - Gentle spawnable meadow near (0, 0) around y = 6..10
 * - Scenic peaks around y = 20..28
 * - Slopes smoothly below OCEAN_LEVEL beyond ISLAND_RADIUS
 */
export function getTerrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const rn = r / ISLAND_RADIUS;

  // Base island dome: ~7.5 at center, tapering toward 0 near ISLAND_RADIUS, below 0 beyond.
  const shoreTaper = 1 - smoothstep(0.18, 1.0, rn);
  const oceanDrop = smoothstep(0.88, 1.32, rn);
  const baseElevation = 7.4 * shoreTaper - 7.5 * oceanDrop;

  // Gentle undulation in the central meadow.
  const meadowRipple =
    0.75 * Math.sin(x * 0.08 + 0.3) * Math.cos(z * 0.075 - 0.2) +
    0.45 * Math.sin((x - z) * 0.055);

  // Multi-octave scenic ridges & peaks outside the central spawn meadow.
  const meadowMask = smoothstep(8, 26, r);
  const outerMask = 1 - smoothstep(0.65, 0.96, rn);

  const oct1 = Math.sin(x * 0.052 + 0.4) * Math.cos(z * 0.048 - 0.5);
  const oct2 =
    0.55 * Math.sin((x + z) * 0.072 + 1.1) +
    0.45 * Math.cos((x - z) * 0.068 - 0.7);
  const oct3 =
    0.35 * Math.sin(x * 0.13 - z * 0.09) +
    0.25 * Math.cos(z * 0.14 + x * 0.08);

  const rawRidge = Math.max(0, 0.65 + 0.85 * oct1 + 0.65 * oct2 + 0.35 * oct3);
  const peakHeight = 9.8 * Math.pow(rawRidge, 1.25) * meadowMask * outerMask;

  // Subtle seabed undulation beyond the shore.
  const seabedDetail =
    0.6 * Math.sin(x * 0.06) * Math.cos(z * 0.06) * smoothstep(0.85, 1.15, rn);

  return baseElevation + meadowRipple * (1 - 0.5 * oceanDrop) + peakHeight + seabedDetail;
}

/**
 * Unit surface normal at (x, z) via central finite differences.
 */
export function getTerrainNormal(x, z) {
  const eps = 0.25;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);

  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;

  return {
    x: nx / len,
    y: ny / len,
    z: nz / len,
  };
}

export const SKY_ISLANDS = [
  {
    id: 'sky-breeze',
    name: 'Breeze Atoll',
    x: 34,
    y: 28,
    z: -32,
    radius: 13,
    thickness: 5.5,
  },
  {
    id: 'sky-whisper',
    name: 'Whisper Spire',
    x: -44,
    y: 36,
    z: -26,
    radius: 11.5,
    thickness: 5.0,
  },
  {
    id: 'sky-solstice',
    name: 'Solstice Terrace',
    x: -32,
    y: 44,
    z: 42,
    radius: 12.5,
    thickness: 6.0,
  },
  {
    id: 'sky-zenith',
    name: 'Zenith Crown',
    x: 42,
    y: 51,
    z: 36,
    radius: 11,
    thickness: 5.5,
  },
];

/**
 * Returns the highest walkable/landable surface at (x, z) given the player's currentY.
 * Lands on a sky island when (x, z) is within its radius and currentY >= island.y - 1.5.
 */
export function getSurfaceHeightAt(x, z, currentY) {
  const terrainY = getTerrainHeight(x, z);
  let bestY = terrainY;
  let onSkyIsland = false;
  let bestIsland = null;

  for (const island of SKY_ISLANDS) {
    const dx = x - island.x;
    const dz = z - island.z;
    if (dx * dx + dz * dz <= island.radius * island.radius && currentY >= island.y - 1.5) {
      if (island.y > bestY) {
        bestY = island.y;
        onSkyIsland = true;
        bestIsland = island;
      }
    }
  }

  return {
    y: bestY,
    onSkyIsland,
    island: bestIsland,
  };
}

const MAIN_CRYSTAL_COORDS = [
  { id: 'crystal-meadow', name: 'Sunlit Meadow', x: 9, z: 7, area: 'Main Island' },
  { id: 'crystal-north-ridge', name: 'Northwind Ridge', x: 6, z: -48, area: 'Main Island' },
  { id: 'crystal-west-grove', name: 'Pinehollow Grove', x: -46, z: 8, area: 'Main Island' },
  { id: 'crystal-south-bluff', name: 'Emerald Bluff', x: 38, z: 40, area: 'Main Island' },
];

export const CRYSTAL_LOCATIONS = [
  ...MAIN_CRYSTAL_COORDS.map((c) => ({
    id: c.id,
    name: c.name,
    x: c.x,
    y: Math.max(getTerrainHeight(c.x, c.z) + 1.8, OCEAN_LEVEL + 2.5),
    z: c.z,
    area: c.area,
  })),
  ...SKY_ISLANDS.map((island, idx) => ({
    id: `crystal-sky-${idx + 1}`,
    name: `${island.name} Crest`,
    x: island.x,
    y: island.y + 2.2,
    z: island.z,
    area: island.name,
  })),
];
