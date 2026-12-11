import * as THREE from 'three';
import { getTerrainHeight, getSurfaceHeightAt, OCEAN_LEVEL } from './terrain_math.js';

/**
 * Builds a stylized glider + pilot mesh group.
 * Local space: +Y is up, -Z is forward, +X is right.
 * Origin (0, 0, 0) is at the pilot's feet / landing contact point.
 */
function createGliderMesh() {
  const root = new THREE.Group();

  // Materials
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0xf4a261,
    roughness: 0.45,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });

  const wingAccentMat = new THREE.MeshStandardMaterial({
    color: 0xe76f51,
    roughness: 0.4,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x264653,
    roughness: 0.5,
    metalness: 0.5,
  });

  const suitMat = new THREE.MeshStandardMaterial({
    color: 0x2a9d8f,
    roughness: 0.6,
    metalness: 0.05,
  });

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf6d5b0,
    roughness: 0.7,
  });

  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0xe63946,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });

  // Visual sub-group so we can pitch/bank the craft without affecting root yaw/position
  const craft = new THREE.Group();
  root.add(craft);

  // Pilot body (mounted around y = 0.55..1.25)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 6, 10), suitMat);
  torso.position.set(0, 0.65, 0.05);
  torso.rotation.x = 0.28;
  torso.castShadow = true;
  craft.add(torso);

  // Pilot head + helmet/goggles
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), skinMat);
  head.position.set(0, 1.05, -0.05);
  head.castShadow = true;
  craft.add(head);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.195, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    frameMat
  );
  helmet.position.set(0, 1.07, -0.04);
  helmet.rotation.x = -0.15;
  craft.add(helmet);

  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.12), wingAccentMat);
  goggles.position.set(0, 1.06, -0.18);
  craft.add(goggles);

  // Flowing scarf
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.55), scarfMat);
  scarf.position.set(0, 0.92, 0.3);
  scarf.rotation.x = 0.15;
  craft.add(scarf);

  // Glider overhead delta wing (swept back toward +Z, nose at -Z)
  const wingGroup = new THREE.Group();
  wingGroup.position.set(0, 1.38, 0.05);
  craft.add(wingGroup);

  // Left & Right swept wing panels
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -1.05);     // Nose
  wingShape.lineTo(1.95, 0.55);   // Wingtip
  wingShape.lineTo(1.65, 0.82);   // Trailing tip
  wingShape.lineTo(0, 0.25);      // Center trailing edge
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.04,
    bevelEnabled: false,
  });
  wingGeo.rotateX(Math.PI / 2);

  const rightWing = new THREE.Mesh(wingGeo, wingMat);
  rightWing.rotation.z = -0.08; // slight dihedral
  rightWing.castShadow = true;
  wingGroup.add(rightWing);

  const leftWing = new THREE.Mesh(wingGeo, wingMat);
  leftWing.scale.x = -1;
  leftWing.rotation.z = 0.08;
  leftWing.castShadow = true;
  wingGroup.add(leftWing);

  // Wingtip accent stripes
  const tipGeo = new THREE.BoxGeometry(0.32, 0.05, 0.45);
  const rightTip = new THREE.Mesh(tipGeo, wingAccentMat);
  rightTip.position.set(1.75, 0.14, 0.58);
  rightTip.rotation.y = -0.55;
  wingGroup.add(rightTip);

  const leftTip = new THREE.Mesh(tipGeo, wingAccentMat);
  leftTip.position.set(-1.75, 0.14, 0.58);
  leftTip.rotation.y = 0.55;
  wingGroup.add(leftTip);

  // Central keel & control bar
  const keel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 8), frameMat);
  keel.rotation.x = Math.PI / 2;
  keel.position.set(0, -0.02, -0.1);
  wingGroup.add(keel);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.65, 8), frameMat);
  mast.position.set(0, -0.34, -0.12);
  wingGroup.add(mast);

  const controlBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 8), frameMat);
  controlBar.rotation.z = Math.PI / 2;
  controlBar.position.set(0, -0.62, -0.18);
  wingGroup.add(controlBar);

  // Small tail fin
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 0.42), wingAccentMat);
  tailFin.position.set(0, 0.1, 0.72);
  wingGroup.add(tailFin);

  return { root, craft, scarf };
}

/**
 * Creates the player controller with stylized glider, island-aware physics,
 * and terrain-clamped Follow / Orbit cameras.
 */
export function createPlayer(scene, camera, domElement) {
  const { root: mesh, craft, scarf } = createGliderMesh();
  scene.add(mesh);

  // Physics constants
  const GRAVITY = 24.0;
  const GLIDE_GRAVITY = 4.2;
  const JUMP_VELOCITY = 12.5;
  const GROUND_ACCEL = 38.0;
  const AIR_ACCEL = 22.0;
  const MAX_GROUND_SPEED = 14.0;
  const MAX_BOOST_SPEED = 26.0;
  const MAX_GLIDE_SPEED = 22.0;
  const MAX_GLIDE_BOOST_SPEED = 32.0;
  const TURN_SPEED = 2.4;
  const WORLD_LIMIT = 240.0;

  // Player state
  const pos = new THREE.Vector3();
  const vel = new THREE.Vector3();
  let yaw = 0;
  let grounded = false;
  let gliding = false;
  let airTime = 0;
  let elapsed = 0;

  // Camera state
  let cameraMode = 'Follow'; // 'Follow' | 'Orbit'
  const camPos = new THREE.Vector3();
  const camLookAt = new THREE.Vector3();
  let orbitYaw = 0;
  let orbitPitch = 0.35;
  let orbitDistance = 13.0;
  let isDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;

  // Input state
  const keys = new Set();
  const touchMove = { x: 0, y: 0 };
  let touchSprint = false;
  let touchJump = false;

  function isBoostPressed() {
    return keys.has('ShiftLeft') || keys.has('ShiftRight') || touchSprint;
  }

  function isJumpPressed() {
    return keys.has('Space') || touchJump;
  }

  function getForwardInput() {
    let f = -touchMove.y;
    if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
    return THREE.MathUtils.clamp(f, -1, 1);
  }

  function getTurnInput() {
    let t = -touchMove.x;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) t += 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) t -= 1;
    return THREE.MathUtils.clamp(t, -1, 1);
  }

  function clampCameraY(targetCamPos) {
    const floor = Math.max(getTerrainHeight(targetCamPos.x, targetCamPos.z), OCEAN_LEVEL) + 1.5;
    if (targetCamPos.y < floor) {
      targetCamPos.y = floor;
    }
  }

  function snapCameraImmediate() {
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    camPos.set(
      pos.x - forwardX * 11,
      pos.y + 4.5,
      pos.z - forwardZ * 11
    );
    clampCameraY(camPos);
    camLookAt.set(pos.x, pos.y + 1.4, pos.z);
    camera.position.copy(camPos);
    camera.lookAt(camLookAt);
  }

  function reset() {
    const startY = getTerrainHeight(0, 0) + 2;
    pos.set(0, startY, 0);
    vel.set(0, 0, 0);
    yaw = 0;
    grounded = false;
    gliding = false;
    airTime = 0;

    orbitYaw = 0;
    orbitPitch = 0.35;
    orbitDistance = 13.0;

    mesh.position.copy(pos);
    mesh.rotation.set(0, yaw, 0);
    craft.rotation.set(0, 0, 0);
    snapCameraImmediate();
  }

  // Event listeners
  function onKeyDown(e) {
    if (e.code === 'KeyC' && !e.repeat) {
      cameraMode = cameraMode === 'Follow' ? 'Orbit' : 'Follow';
      if (cameraMode === 'Orbit') {
        orbitYaw = yaw;
        orbitPitch = 0.35;
      }
    }
    if (e.code === 'Space' && !e.repeat) {
      if (grounded) {
        vel.y = JUMP_VELOCITY;
        grounded = false;
        airTime = 0;
      }
    }
    keys.add(e.code);
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  function onWindowBlur() {
    keys.clear();
    isDragging = false;
    touchMove.x = 0;
    touchMove.y = 0;
    touchJump = false;
  }

  function onPointerDown(e) {
    if (cameraMode !== 'Orbit') return;
    isDragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  }

  function onPointerMove(e) {
    if (!isDragging || cameraMode !== 'Orbit') return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;

    orbitYaw -= dx * 0.007;
    orbitPitch = THREE.MathUtils.clamp(orbitPitch + dy * 0.006, -0.25, 1.25);
  }

  function onPointerUp() {
    isDragging = false;
  }

  function onWheel(e) {
    if (cameraMode !== 'Orbit') return;
    e.preventDefault();
    orbitDistance = THREE.MathUtils.clamp(orbitDistance + e.deltaY * 0.015, 5.0, 42.0);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);

  if (domElement) {
    domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    domElement.addEventListener('wheel', onWheel, { passive: false });
  }

  // Mobile touch controls
  const joyZone = document.getElementById('joystick-zone');
  const joyKnob = document.getElementById('joystick-knob');
  const jumpBtn = document.getElementById('touch-jump-btn');
  const sprintBtn = document.getElementById('touch-sprint-btn');

  let joyPointerId = null;
  const maxJoyRadius = 42;

  if (joyZone && joyKnob) {
    const updateJoystick = (e) => {
      const rect = joyZone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxJoyRadius) {
        dx = (dx / dist) * maxJoyRadius;
        dy = (dy / dist) * maxJoyRadius;
      }
      joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      touchMove.x = dx / maxJoyRadius;
      touchMove.y = dy / maxJoyRadius;
    };

    const resetJoystick = (e) => {
      if (e.pointerId !== joyPointerId) return;
      joyPointerId = null;
      touchMove.x = 0;
      touchMove.y = 0;
      joyKnob.style.transform = 'translate(0px, 0px)';
    };

    joyZone.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      joyPointerId = e.pointerId;
      joyZone.setPointerCapture(e.pointerId);
      updateJoystick(e);
    });

    joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.stopPropagation();
      updateJoystick(e);
    });

    joyZone.addEventListener('pointerup', resetJoystick);
    joyZone.addEventListener('pointercancel', resetJoystick);
  }

  if (jumpBtn) {
    jumpBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      touchJump = true;
      if (grounded) {
        vel.y = JUMP_VELOCITY;
        grounded = false;
        airTime = 0;
      }
    });

    const releaseJump = (e) => {
      e.stopPropagation();
      touchJump = false;
    };

    jumpBtn.addEventListener('pointerup', releaseJump);
    jumpBtn.addEventListener('pointercancel', releaseJump);
  }

  if (sprintBtn) {
    sprintBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      touchSprint = !touchSprint;
      sprintBtn.style.borderColor = touchSprint ? '#38bdf8' : 'rgba(148, 163, 184, 0.4)';
    });
  }

  // Initial spawn
  reset();

  function update(rawDt) {
    const dt = Math.min(rawDt, 0.05);
    if (dt <= 0) return;
    elapsed += dt;

    const forwardInput = getForwardInput();
    const turnInput = getTurnInput();
    const boosting = isBoostPressed();
    const jumpHeld = isJumpPressed();

    // Steering
    const turnRate = grounded ? TURN_SPEED : TURN_SPEED * 0.85;
    yaw += turnInput * turnRate * dt;

    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);

    // Determine glide state when airborne
    if (!grounded) {
      airTime += dt;
      // Engage glide if Space/Jump is held after jump apex or while falling
      gliding = jumpHeld && (airTime > 0.14 || vel.y <= 0.5);
    } else {
      airTime = 0;
      gliding = false;
    }

    // Horizontal movement
    const horizSpeed = Math.hypot(vel.x, vel.z);
    let maxSpeed = boosting ? MAX_BOOST_SPEED : MAX_GROUND_SPEED;
    if (gliding) {
      maxSpeed = boosting ? MAX_GLIDE_BOOST_SPEED : MAX_GLIDE_SPEED;
    }

    const accel = grounded ? GROUND_ACCEL : AIR_ACCEL;

    if (gliding) {
      // Glider maintains forward airspeed and steers smoothly into heading
      const targetGlideSpeed =
        forwardInput < 0
          ? Math.max(4.0, horizSpeed - 12.0 * dt)
          : Math.max(horizSpeed, boosting ? 24.0 : 14.0);
      const desiredSpeed = Math.min(
        forwardInput > 0 ? maxSpeed : targetGlideSpeed,
        maxSpeed
      );
      const nextSpeed = THREE.MathUtils.lerp(horizSpeed, desiredSpeed, Math.min(1, dt * 3.0));
      vel.x = forwardX * nextSpeed;
      vel.z = forwardZ * nextSpeed;
    } else if (forwardInput !== 0) {
      const targetSpeed = forwardInput > 0 ? maxSpeed : -maxSpeed * 0.45;
      const targetVx = forwardX * targetSpeed;
      const targetVz = forwardZ * targetSpeed;
      const blend = Math.min(1, (accel * dt) / Math.max(1, maxSpeed));
      vel.x = THREE.MathUtils.lerp(vel.x, targetVx, blend);
      vel.z = THREE.MathUtils.lerp(vel.z, targetVz, blend);
    } else {
      // Friction / air drag
      const drag = grounded ? Math.exp(-8.0 * dt) : Math.exp(-1.5 * dt);
      vel.x *= drag;
      vel.z *= drag;
    }

    // Vertical physics & lift
    if (grounded) {
      vel.y = 0;
    } else if (gliding) {
      const currentHorizSpeed = Math.hypot(vel.x, vel.z);
      // Aerodynamic lift from forward airspeed + boost climb capability
      const aeroLift = currentHorizSpeed * 0.16;
      const boostLift = boosting ? 7.5 : 0;
      const netGravity = GLIDE_GRAVITY - aeroLift - boostLift;

      vel.y -= netGravity * dt;

      // Soft vertical speed limits while gliding
      const maxClimb = boosting && pos.y < 72 ? 7.0 : 1.5;
      const maxSink = -4.2;
      vel.y = THREE.MathUtils.clamp(vel.y, maxSink, maxClimb);
    } else {
      vel.y -= GRAVITY * dt;
      vel.y = Math.max(vel.y, -45.0);
    }

    // Integrate position
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    pos.y += vel.y * dt;

    // Soft horizontal world boundary
    const distFromOrigin = Math.hypot(pos.x, pos.z);
    if (distFromOrigin > WORLD_LIMIT) {
      const scale = WORLD_LIMIT / distFromOrigin;
      pos.x *= scale;
      pos.z *= scale;
    }

    // Surface & ocean collision
    const surface = getSurfaceHeightAt(pos.x, pos.z, pos.y);
    const minOceanY = OCEAN_LEVEL - 0.5;
    const floorY = Math.max(surface.y, minOceanY);

    if (pos.y <= floorY && vel.y <= 0) {
      pos.y = floorY;
      vel.y = 0;
      grounded = true;
      gliding = false;
    } else if (grounded && pos.y - floorY < 0.35 && vel.y <= 0) {
      // Keep grounded when walking down gentle slopes
      pos.y = floorY;
      vel.y = 0;
    } else {
      grounded = false;
    }

    // Update glider mesh transform & expressive tilt
    mesh.position.copy(pos);
    mesh.rotation.y = yaw;

    const targetBank = turnInput * (gliding ? 0.42 : 0.18);
    const targetPitch = gliding
      ? THREE.MathUtils.clamp(vel.y * 0.045, -0.3, 0.35)
      : grounded
        ? 0
        : THREE.MathUtils.clamp(vel.y * 0.02, -0.25, 0.25);

    craft.rotation.z = THREE.MathUtils.lerp(craft.rotation.z, targetBank, Math.min(1, dt * 8));
    craft.rotation.x = THREE.MathUtils.lerp(craft.rotation.x, targetPitch, Math.min(1, dt * 8));

    // Subtle scarf flutter
    const speedNorm = Math.min(1, Math.hypot(vel.x, vel.z) / MAX_BOOST_SPEED);
    scarf.rotation.x = 0.12 + speedNorm * 0.35 + Math.sin(elapsed * (8 + speedNorm * 12)) * 0.08;

    // Camera update
    if (cameraMode === 'Follow') {
      const followDist = gliding ? 12.5 : 10.0;
      const followHeight = gliding ? 4.2 : 4.6;
      const desiredCam = new THREE.Vector3(
        pos.x - forwardX * followDist,
        pos.y + followHeight,
        pos.z - forwardZ * followDist
      );
      clampCameraY(desiredCam);

      const camLerp = 1 - Math.exp(-7.5 * dt);
      camPos.lerp(desiredCam, camLerp);
      clampCameraY(camPos);

      const desiredLook = new THREE.Vector3(
        pos.x + forwardX * 2.5,
        pos.y + 1.4,
        pos.z + forwardZ * 2.5
      );
      camLookAt.lerp(desiredLook, 1 - Math.exp(-10.0 * dt));
    } else {
      // Orbit mode
      const horizDist = Math.cos(orbitPitch) * orbitDistance;
      const vertOffset = Math.sin(orbitPitch) * orbitDistance;
      const desiredCam = new THREE.Vector3(
        pos.x + Math.sin(orbitYaw) * horizDist,
        pos.y + 1.3 + vertOffset,
        pos.z + Math.cos(orbitYaw) * horizDist
      );
      clampCameraY(desiredCam);

      camPos.lerp(desiredCam, 1 - Math.exp(-14.0 * dt));
      clampCameraY(camPos);
      camLookAt.set(pos.x, pos.y + 1.2, pos.z);
    }

    camera.position.copy(camPos);
    camera.lookAt(camLookAt);
  }

  return {
    update,
    getPosition: () => pos.clone(),
    getSpeed: () => Math.hypot(vel.x, vel.z, vel.y),
    isGliding: () => gliding,
    getCameraMode: () => cameraMode,
    isGrounded: () => grounded,
    reset,
  };
}
