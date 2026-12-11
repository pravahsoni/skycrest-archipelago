import * as THREE from 'three';
import { CRYSTAL_LOCATIONS } from './terrain_math.js';

const PICKUP_RADIUS = 3.2;

/**
 * Creates a Web Audio API synthesizer for crystal pickups, preset toggles, and victory fanfare.
 * AudioContext is lazily created and unlocked on the first user key or pointer gesture.
 */
function createAudioSynth() {
  let ctx = null;
  let unlocked = false;

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function unlock() {
    if (unlocked) return;
    const audio = ensureContext();
    if (audio && audio.state !== 'suspended') {
      unlocked = true;
    }
  }

  window.addEventListener('keydown', unlock, { passive: true });
  window.addEventListener('pointerdown', unlock, { passive: true });

  function playTone(freq, startTime, duration, type = 'sine', peakGain = 0.14) {
    const audio = ensureContext();
    if (!audio) return;

    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  function playPickupChime(collectedCount) {
    const audio = ensureContext();
    if (!audio) return;

    // Ascending pentatonic-inspired root progression as more crystals are collected
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 987.77, 1046.5, 1174.66];
    const base = scale[Math.min(Math.max(collectedCount - 1, 0), scale.length - 1)];
    const now = audio.currentTime;

    playTone(base, now, 0.28, 'triangle', 0.16);
    playTone(base * 1.25, now + 0.07, 0.34, 'sine', 0.14);
    playTone(base * 1.5, now + 0.14, 0.45, 'sine', 0.12);
  }

  function playCompletionFanfare() {
    const audio = ensureContext();
    if (!audio) return;

    const now = audio.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, idx) => {
      playTone(freq, now + idx * 0.1, 0.65, 'triangle', 0.14);
    });
    // Warm harmonic sustain
    playTone(523.25, now + 0.42, 1.1, 'sine', 0.11);
    playTone(783.99, now + 0.42, 1.1, 'sine', 0.1);
    playTone(1046.5, now + 0.42, 1.1, 'sine', 0.12);
  }

  function playPresetChime() {
    const audio = ensureContext();
    if (!audio) return;

    const now = audio.currentTime;
    playTone(440.0, now, 0.2, 'sine', 0.09);
    playTone(659.25, now + 0.06, 0.28, 'triangle', 0.08);
  }

  return {
    playPickupChime,
    playCompletionFanfare,
    playPresetChime,
  };
}

/**
 * Creates the 8 collectible Skycrest crystals, animations, pickup detection, and audio feedback.
 * @param {THREE.Scene} scene
 */
export function createGameplay(scene) {
  const synth = createAudioSynth();

  const crystalGeom = new THREE.OctahedronGeometry(0.9, 0);
  const ringGeom = new THREE.TorusGeometry(1.4, 0.05, 10, 36);
  const coreGeom = new THREE.OctahedronGeometry(0.42, 0);

  const crystals = CRYSTAL_LOCATIONS.map((loc, index) => {
    const isSky = loc.area && loc.area.toLowerCase().includes('sky');
    const colorHex = isSky ? 0xffd966 : 0x5ef2ff;

    const group = new THREE.Group();
    group.position.set(loc.x, loc.y, loc.z);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.75,
      roughness: 0.15,
      metalness: 0.25,
      transparent: true,
      opacity: 0.92,
    });
    const crystalMesh = new THREE.Mesh(crystalGeom, crystalMat);
    crystalMesh.scale.set(0.78, 1.38, 0.78);
    group.add(crystalMesh);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
    });
    const coreMesh = new THREE.Mesh(coreGeom, coreMat);
    coreMesh.scale.set(0.75, 1.3, 0.75);
    group.add(coreMesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.65,
    });
    const ringMesh = new THREE.Mesh(ringGeom, ringMat);
    ringMesh.rotation.x = Math.PI * 0.35;
    group.add(ringMesh);

    const light = new THREE.PointLight(colorHex, 2.4, 16, 1.6);
    light.position.set(0, 0.2, 0);
    group.add(light);

    scene.add(group);

    return {
      loc,
      group,
      crystalMesh,
      crystalMat,
      coreMat,
      ringMesh,
      ringMat,
      light,
      baseY: loc.y,
      phase: index * 0.85,
      collected: false,
      collectTimer: 0,
    };
  });

  let collectedCount = 0;
  const totalCount = crystals.length;

  function update(dt, elapsed, playerPos) {
    const radiusSq = PICKUP_RADIUS * PICKUP_RADIUS;

    for (const item of crystals) {
      if (!item.collected) {
        item.group.position.y = item.baseY + Math.sin(elapsed * 2.2 + item.phase) * 0.35;
        item.crystalMesh.rotation.y = elapsed * 1.4 + item.phase;
        item.ringMesh.rotation.z = elapsed * 1.1 + item.phase;
        item.ringMesh.rotation.y = Math.sin(elapsed * 0.9 + item.phase) * 0.4;

        if (playerPos) {
          const dx = playerPos.x - item.group.position.x;
          const dy = playerPos.y - item.group.position.y;
          const dz = playerPos.z - item.group.position.z;

          if (dx * dx + dy * dy + dz * dz <= radiusSq) {
            item.collected = true;
            collectedCount += 1;
            synth.playPickupChime(collectedCount);
            if (collectedCount === totalCount) {
              synth.playCompletionFanfare();
            }
          }
        }
      } else if (item.group.visible) {
        item.collectTimer += dt;
        const t = Math.min(item.collectTimer / 0.45, 1);
        const scale = 1 + t * 1.4;
        item.group.scale.setScalar(scale);
        item.group.position.y += dt * 3.5;

        const fade = Math.max(0, 1 - t);
        item.crystalMat.opacity = 0.92 * fade;
        item.coreMat.opacity = 0.85 * fade;
        item.ringMat.opacity = 0.65 * fade;
        item.light.intensity = 2.4 * fade;

        if (t >= 1) {
          item.group.visible = false;
        }
      }
    }
  }

  return {
    update,
    getCollectedCount: () => collectedCount,
    getTotalCount: () => totalCount,
    isComplete: () => collectedCount >= totalCount,
    playPresetChime: () => synth.playPresetChime(),
  };
}
