import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OCEAN_LEVEL,
  ISLAND_RADIUS,
  SKY_ISLANDS,
  CRYSTAL_LOCATIONS,
  getTerrainHeight,
  getTerrainNormal,
  getSurfaceHeightAt,
} from '../src/terrain_math.js';

test('getTerrainHeight returns finite, continuous values with island > OCEAN_LEVEL and outer ocean < OCEAN_LEVEL', () => {
  const sampleCoords = [
    [0, 0],
    [10, -15],
    [-25, 30],
    [45, 20],
    [ISLAND_RADIUS + 40, 0],
    [0, -(ISLAND_RADIUS + 40)],
    [-120, -120],
  ];

  for (const [x, z] of sampleCoords) {
    const h = getTerrainHeight(x, z);
    assert.equal(Number.isFinite(h), true, `height at (${x}, ${z}) should be finite`);

    const hx = getTerrainHeight(x + 0.01, z);
    const hz = getTerrainHeight(x, z + 0.01);
    assert.ok(Math.abs(hx - h) < 0.5, `height should be continuous in x near (${x}, ${z})`);
    assert.ok(Math.abs(hz - h) < 0.5, `height should be continuous in z near (${x}, ${z})`);
  }

  const centerHeight = getTerrainHeight(0, 0);
  assert.ok(centerHeight > OCEAN_LEVEL, `spawn center height (${centerHeight}) should be > OCEAN_LEVEL (${OCEAN_LEVEL})`);

  const outerAngles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
  for (const angle of outerAngles) {
    const dist = ISLAND_RADIUS + 35;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const h = getTerrainHeight(x, z);
    assert.ok(h < OCEAN_LEVEL, `outer ocean height (${h}) at (${x.toFixed(1)}, ${z.toFixed(1)}) should be < OCEAN_LEVEL`);
  }
});

test('getTerrainNormal returns unit-length upward normals', () => {
  const sampleCoords = [
    [0, 0],
    [15, 20],
    [-30, 12],
    [40, -35],
    [-55, -20],
  ];

  for (const [x, z] of sampleCoords) {
    const n = getTerrainNormal(x, z);
    assert.equal(Number.isFinite(n.x), true);
    assert.equal(Number.isFinite(n.y), true);
    assert.equal(Number.isFinite(n.z), true);

    const len = Math.hypot(n.x, n.y, n.z);
    assert.ok(Math.abs(len - 1) < 1e-3, `normal length (${len}) at (${x}, ${z}) should be ~1`);
    assert.ok(n.y > 0, `normal.y (${n.y}) at (${x}, ${z}) should point upward (> 0)`);
  }
});

test('SKY_ISLANDS has 4 distinct elevated islands with positive radii', () => {
  assert.equal(Array.isArray(SKY_ISLANDS), true);
  assert.equal(SKY_ISLANDS.length, 4);

  const ids = new Set();
  const names = new Set();

  for (const island of SKY_ISLANDS) {
    assert.ok(island.id !== undefined && island.id !== null);
    assert.equal(typeof island.name, 'string');
    assert.ok(island.name.length > 0);
    assert.equal(Number.isFinite(island.x), true);
    assert.equal(Number.isFinite(island.y), true);
    assert.equal(Number.isFinite(island.z), true);
    assert.equal(Number.isFinite(island.radius), true);
    assert.equal(Number.isFinite(island.thickness), true);

    assert.ok(island.y > OCEAN_LEVEL + 10, `sky island ${island.name} should be elevated`);
    assert.ok(island.radius > 0, `sky island ${island.name} should have positive radius`);
    assert.ok(island.thickness > 0, `sky island ${island.name} should have positive thickness`);

    assert.equal(ids.has(island.id), false, `duplicate sky island id: ${island.id}`);
    assert.equal(names.has(island.name), false, `duplicate sky island name: ${island.name}`);
    ids.add(island.id);
    names.add(island.name);
  }
});

test('getSurfaceHeightAt lands on sky islands when above and falls through when below', () => {
  for (const island of SKY_ISLANDS) {
    const above = getSurfaceHeightAt(island.x, island.z, island.y + 5);
    assert.equal(above.onSkyIsland, true, `should land on ${island.name} when above`);
    assert.ok(above.island, 'island reference should be returned when onSkyIsland is true');
    assert.equal(above.island.id, island.id);
    assert.ok(above.y >= island.y, `surface y (${above.y}) should be >= island.y (${island.y})`);

    const below = getSurfaceHeightAt(island.x, island.z, island.y - 5);
    const terrainY = getTerrainHeight(island.x, island.z);
    assert.equal(below.onSkyIsland, false, `should fall through ${island.name} when below`);
    assert.ok(Math.abs(below.y - terrainY) < 1e-6, `below surface y (${below.y}) should match terrain (${terrainY})`);
  }

  const openTerrain = getSurfaceHeightAt(0, 0, 100);
  assert.equal(openTerrain.onSkyIsland, false);
  assert.ok(Math.abs(openTerrain.y - getTerrainHeight(0, 0)) < 1e-6);
});

test('CRYSTAL_LOCATIONS has 8 unique crystals above local surface and OCEAN_LEVEL', () => {
  assert.equal(Array.isArray(CRYSTAL_LOCATIONS), true);
  assert.equal(CRYSTAL_LOCATIONS.length, 8);

  const ids = new Set();
  const positions = new Set();

  for (const crystal of CRYSTAL_LOCATIONS) {
    assert.ok(crystal.id !== undefined && crystal.id !== null);
    assert.equal(Number.isFinite(crystal.x), true);
    assert.equal(Number.isFinite(crystal.y), true);
    assert.equal(Number.isFinite(crystal.z), true);

    assert.equal(ids.has(crystal.id), false, `duplicate crystal id: ${crystal.id}`);
    ids.add(crystal.id);

    const posKey = `${crystal.x.toFixed(2)},${crystal.y.toFixed(2)},${crystal.z.toFixed(2)}`;
    assert.equal(positions.has(posKey), false, `duplicate crystal position: ${posKey}`);
    positions.add(posKey);

    assert.ok(crystal.y > OCEAN_LEVEL, `crystal ${crystal.id} y (${crystal.y}) should be > OCEAN_LEVEL`);
    const surface = getSurfaceHeightAt(crystal.x, crystal.z, crystal.y);
    assert.ok(
      crystal.y > surface.y,
      `crystal ${crystal.id} y (${crystal.y}) should be above local surface (${surface.y})`
    );
  }
});
