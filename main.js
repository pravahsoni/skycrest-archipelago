import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createWorld } from './world.js';
import { createPlayer } from './player.js';
import { createGameplay } from './gameplay.js';

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  650
);

const world = createWorld(scene);
const player = createPlayer(scene, camera, renderer.domElement);
const gameplay = createGameplay(scene);

const hudCrystalCount = document.getElementById('crystal-count');
const hudSkyPreset = document.getElementById('sky-preset');
const hudCameraMode = document.getElementById('camera-mode');
const hudSpeedValue = document.getElementById('speed-value');
const hudFlightState = document.getElementById('flight-state');
const hudVictoryBanner = document.getElementById('victory-banner');
const exportGlbBtn = document.getElementById('export-glb-btn');

if (exportGlbBtn) {
  const exporter = new GLTFExporter();
  const labelEl = exportGlbBtn.querySelector('.badge-value');

  exportGlbBtn.addEventListener('click', () => {
    exportGlbBtn.disabled = true;
    if (labelEl) labelEl.textContent = 'Exporting...';

    exporter.parse(
      world.getExportRoot(),
      (result) => {
        const blob = result instanceof ArrayBuffer
          ? new Blob([result], { type: 'model/gltf-binary' })
          : new Blob([JSON.stringify(result)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'skycrest-archipelago.glb';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);

        exportGlbBtn.disabled = false;
        if (labelEl) labelEl.textContent = 'Export .GLB';
      },
      (error) => {
        console.error('GLB export failed:', error);
        exportGlbBtn.disabled = false;
        if (labelEl) labelEl.textContent = 'Export .GLB';
      },
      { binary: true }
    );
  });
}

function updateHud() {
  if (hudCrystalCount) {
    hudCrystalCount.textContent = `${gameplay.getCollectedCount()} / ${gameplay.getTotalCount()}`;
  }
  if (hudSkyPreset) {
    hudSkyPreset.textContent = world.getPresetName();
  }
  if (hudCameraMode) {
    hudCameraMode.textContent = player.getCameraMode();
  }
  if (hudSpeedValue) {
    hudSpeedValue.textContent = `${player.getSpeed().toFixed(1)} m/s`;
  }
  if (hudFlightState) {
    const gliding = player.isGliding();
    const grounded = player.isGrounded();
    hudFlightState.textContent = gliding ? 'Gliding' : grounded ? 'Grounded' : 'Airborne';
    hudFlightState.classList.toggle('gliding', gliding);
  }
  if (hudVictoryBanner) {
    hudVictoryBanner.classList.toggle('visible', gameplay.isComplete());
  }
}

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;

  if (event.code === 'KeyT') {
    world.cyclePreset();
    gameplay.playPresetChime();
    updateHud();
  } else if (event.code === 'KeyR' && typeof player.reset === 'function') {
    player.reset();
    updateHud();
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  world.update(dt, elapsed);
  player.update(dt);
  gameplay.update(dt, elapsed, player.getPosition());
  updateHud();

  renderer.render(scene, camera);
}

updateHud();
animate();
