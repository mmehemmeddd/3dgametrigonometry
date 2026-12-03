import './style.css';
import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Capsule } from 'three/examples/jsm/math/Capsule.js';
import { AudioManager } from './AudioManager.js';
import { SniperRifle } from './SniperRifle.js';
import { World } from './World.js';

// --- DOM Elementləri ---
const menuOverlay = document.getElementById('menu-overlay');
const startBtn = document.getElementById('start-btn');
const hud = document.getElementById('hud');
const crosshair = document.getElementById('crosshair');
const scopeOverlay = document.getElementById('scope-overlay');
const hitmarker = document.getElementById('hitmarker');
const toastFeed = document.getElementById('toast-feed');

const hudScore = document.getElementById('hud-score');
const hudAccuracy = document.getElementById('hud-accuracy');
const hudTargets = document.getElementById('hud-targets');
const hudTrig = document.getElementById('hud-trig');
const hudAudio = document.getElementById('hud-audio');
const hudFps = document.getElementById('hud-fps');
const hudAmmo = document.getElementById('hud-ammo');
const ammoStatus = document.getElementById('ammo-status');
const scopeDistanceEl = document.getElementById('scope-distance');
const scopeAngleEl = document.getElementById('scope-angle');

// --- Səhnə, Kamera və Renderer ---
const scene = new THREE.Scene();
const skyColor = new THREE.Color(0x98bdd6);
const fogColor = new THREE.Color(0xa6c4d9);
scene.background = skyColor;
scene.fog = new THREE.FogExp2(fogColor.getHex(), 0.0048);

const NORMAL_FOV = 72;
const SCOPE_FOV = 18;

const camera = new THREE.PerspectiveCamera(
  NORMAL_FOV,
  window.innerWidth / window.innerHeight,
  0.08,
  520
);
camera.rotation.order = 'YXZ';
scene.add(camera);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
document.getElementById('app').prepend(renderer.domElement);

// --- Dinamik Günəş İşığı və Yumşaq Kölgələr ---
const hemiLight = new THREE.HemisphereLight(0xdff1ff, 0x4f4a3c, 0.88);
hemiLight.position.set(0, 80, 0);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff0d4, 2.25);
sunLight.position.set(60, 82, 42);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 320;
const d = 128;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
sunLight.shadow.bias = -0.0006;
scene.add(sunLight);

// Səmada görünən Günəş diski
const sunMesh = new THREE.Mesh(
  new THREE.SphereGeometry(7.5, 20, 20),
  new THREE.MeshBasicMaterial({ color: 0xffe8a3, fog: false })
);
scene.add(sunMesh);

function updateDynamicSun(elapsedTime) {
  // Günəşin səmada yavaş hərəkəti (kölgələr və qızılı işıq atmosferi)
  const cycle = elapsedTime * 0.035;
  const azimuth = 0.72 + Math.sin(cycle) * 0.55;
  const elevation = 0.62 + Math.cos(cycle * 0.7) * 0.24;

  const radius = 135;
  const sx = Math.cos(elevation) * Math.sin(azimuth) * radius;
  const sy = Math.sin(elevation) * radius;
  const sz = Math.cos(elevation) * Math.cos(azimuth) * radius;

  sunLight.position.set(sx, sy, sz);
  sunMesh.position.set(sx * 2.2, sy * 2.2, sz * 2.2);

  // Alçaq günəşdə daha isti qızılı rəng tonu
  const warmth = Math.max(0, Math.min(1, (elevation - 0.35) / 0.55));
  sunLight.color.setRGB(1.0, 0.86 + warmth * 0.1, 0.66 + warmth * 0.24);
  sunLight.intensity = 1.85 + warmth * 0.55;

  skyColor.setRGB(0.55 + warmth * 0.06, 0.65 + warmth * 0.1, 0.72 + warmth * 0.14);
  fogColor.copy(skyColor).offsetHSL(0, -0.04, 0.03);
  scene.background.copy(skyColor);
  scene.fog.color.copy(fogColor);
}

// --- Dünya, Octree Fizikası və Silah ---
const world = new World(scene);
const worldOctree = new Octree();
worldOctree.fromGraphNode(world.collisionGroup);

const audio = new AudioManager();
const rifle = new SniperRifle();
camera.add(rifle.root);

// --- Oyunçu Kapsulu və Fizika Parametrləri ---
const GRAVITY = 28;
const STEPS_PER_FRAME = 5;
const SPAWN_START = new THREE.Vector3(0, 0.35, 16);
const SPAWN_END = new THREE.Vector3(0, 1.55, 16);

const playerCapsule = new Capsule(SPAWN_START.clone(), SPAWN_END.clone(), 0.35);
const playerVelocity = new THREE.Vector3();
const playerDirection = new THREE.Vector3();
let playerOnFloor = false;

// --- İdarəetmə (PointerLockControls) ---
const controls = new PointerLockControls(camera, renderer.domElement);
const keyStates = {};

// --- Oyun Vəziyyəti ---
let isAiming = false;
let adsFactor = 0;
let ammo = 5;
const MAX_AMMO = 5;
let isReloading = false;
let fireCooldown = 0;
let recoilKickAngle = 0;

let score = 0;
let shotsFired = 0;
let shotsHit = 0;

const raycaster = new THREE.Raycaster();
const centerNDC = new THREE.Vector2(0, 0);

// FPS hesablayıcı
let fpsFrames = 0;
let fpsLastTime = performance.now();
let hitmarkerTimer = 0;

// --- Köməkçi UI funksiyaları ---
function showToast(text) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  toastFeed.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 1900);
}

function updateHUD() {
  hudScore.textContent = String(score);
  const acc = shotsFired === 0 ? 100 : Math.round((shotsHit / shotsFired) * 100);
  hudAccuracy.textContent = `${acc}%`;
  hudTargets.textContent = `${world.getActiveDroneCount()} / ${world.getActiveTargetCount()}`;
  hudAmmo.textContent = String(ammo);

  if (isReloading) {
    ammoStatus.textContent = 'YENİLƏNİR...';
    ammoStatus.className = 'ammo-status warn';
  } else if (ammo === 0) {
    ammoStatus.textContent = 'BOŞDUR — [R] BASIN';
    ammoStatus.className = 'ammo-status empty';
  } else if (fireCooldown > 0) {
    ammoStatus.textContent = 'ÇAXMAQ ÇƏKİLİR...';
    ammoStatus.className = 'ammo-status warn';
  } else {
    ammoStatus.textContent = 'HAZIRDIR';
    ammoStatus.className = 'ammo-status';
  }

  hudAudio.textContent = audio.muted ? 'Bağlı (M)' : 'Açıq (M)';
}

function flashHitmarker() {
  hitmarkerTimer = 0.16;
  hitmarker.classList.remove('hidden');
}

// --- Fizika & Hərəkət ---
function getForwardVector() {
  camera.getWorldDirection(playerDirection);
  playerDirection.y = 0;
  playerDirection.normalize();
  return playerDirection;
}

function getSideVector() {
  camera.getWorldDirection(playerDirection);
  playerDirection.y = 0;
  playerDirection.normalize();
  playerDirection.cross(camera.up);
  return playerDirection;
}

function handleMovementInput(deltaTime) {
  const isSprinting = (keyStates['ShiftLeft'] || keyStates['ShiftRight']) && !isAiming;
  const speedMultiplier = isAiming ? 0.48 : isSprinting ? 1.55 : 1.0;
  const speedDelta = deltaTime * (playerOnFloor ? 26 : 9) * speedMultiplier;

  let moving = false;

  if (keyStates['KeyW'] || keyStates['ArrowUp']) {
    playerVelocity.add(getForwardVector().multiplyScalar(speedDelta));
    moving = true;
  }
  if (keyStates['KeyS'] || keyStates['ArrowDown']) {
    playerVelocity.add(getForwardVector().multiplyScalar(-speedDelta));
    moving = true;
  }
  if (keyStates['KeyA'] || keyStates['ArrowLeft']) {
    playerVelocity.add(getSideVector().multiplyScalar(-speedDelta));
    moving = true;
  }
  if (keyStates['KeyD'] || keyStates['ArrowRight']) {
    playerVelocity.add(getSideVector().multiplyScalar(speedDelta));
    moving = true;
  }

  return { moving, isSprinting };
}

function playerCollisions() {
  const result = worldOctree.capsuleIntersect(playerCapsule);
  const wasOnFloor = playerOnFloor;
  playerOnFloor = false;

  if (result) {
    playerOnFloor = result.normal.y > 0.15;

    if (playerOnFloor && !wasOnFloor && playerVelocity.y < -3.5) {
      audio.playLand(Math.abs(playerVelocity.y));
    }

    if (!playerOnFloor) {
      playerVelocity.addScaledVector(result.normal, -result.normal.dot(playerVelocity));
    }

    if (result.depth >= 1e-10) {
      playerCapsule.translate(result.normal.multiplyScalar(result.depth));
    }
  }
}

function updatePlayerPhysics(deltaTime) {
  let damping = Math.exp(-8 * deltaTime) - 1;

  if (!playerOnFloor) {
    playerVelocity.y -= GRAVITY * deltaTime;
    damping *= 0.12;
  }

  playerVelocity.addScaledVector(playerVelocity, damping);

  const deltaPosition = playerVelocity.clone().multiplyScalar(deltaTime);
  playerCapsule.translate(deltaPosition);

  playerCollisions();

  // Təhlükəsizlik: xəritədən düşmə halında başlanğıc nöqtəsinə qaytar
  if (playerCapsule.end.y < -15) {
    playerCapsule.start.copy(SPAWN_START);
    playerCapsule.end.copy(SPAWN_END);
    playerVelocity.set(0, 0, 0);
  }

  camera.position.copy(playerCapsule.end);
}

// --- Atəş və Yeniləmə Mexanikası ---
function reloadWeapon() {
  if (isReloading || ammo === MAX_AMMO) return;
  isReloading = true;
  isAiming = false;
  audio.playReload();
  rifle.triggerReload();
  showToast('DARAQ YENİLƏNİR...');
  updateHUD();

  setTimeout(() => {
    ammo = MAX_AMMO;
    isReloading = false;
    updateHUD();
  }, 1080);
}

function fireShot() {
  if (!controls.isLocked || isReloading || fireCooldown > 0) return;

  if (ammo <= 0) {
    audio.playDryFire();
    showToast('DARAQ BOŞDUR — [R] İLƏ DOLDURUN');
    updateHUD();
    return;
  }

  ammo -= 1;
  shotsFired += 1;
  fireCooldown = 0.85;

  audio.playGunshot();
  rifle.triggerShot();

  // Kamera geri təpməsi (recoil kick)
  recoilKickAngle = isAiming ? 0.025 : 0.04;

  // Raycast hesablanması
  raycaster.setFromCamera(centerNDC, camera);
  const hits = raycaster.intersectObjects(world.shootableMeshes, false);

  const muzzlePos = rifle.getMuzzleWorldPosition();
  let endPoint = new THREE.Vector3();

  if (hits.length > 0) {
    const firstHit = hits[0];
    endPoint.copy(firstHit.point);
    const targetRef = firstHit.object.userData.targetRef;

    if (targetRef && targetRef.alive) {
      shotsHit += 1;
      const isBullseye = Boolean(firstHit.object.userData.isHeadshot);
      const outcome = world.hitTarget(targetRef, firstHit.point, isBullseye);

      if (outcome.hit) {
        score += outcome.points;
        flashHitmarker();

        if (outcome.exploded) {
          audio.playExplosion(firstHit.distance);
          if (outcome.type === 'drone') {
            showToast(`DÜŞMƏN DRONU MƏHV EDİLDİ! +${outcome.points} XAL`);
          } else if (outcome.type === 'radar') {
            showToast(`RADAR MODULU ZƏRƏRSİZLƏŞDİRİLDİ! +${outcome.points} XAL`);
          } else {
            showToast(`PARTLAYIŞ! +${outcome.points} XAL`);
          }
        } else if (outcome.bullseye) {
          audio.playHitMarker();
          showToast(`MƏRKƏZİ DƏQİQ ZƏRBƏ! +${outcome.points} XAL`);
        } else {
          audio.playHitMarker();
          showToast(`HƏDƏF VURULDU! +${outcome.points} XAL`);
        }
      }
    } else {
      world.spawnImpactSparks(firstHit.point, 0xffd080, 10);
    }
  } else {
    raycaster.ray.at(260, endPoint);
  }

  world.spawnTracer(muzzlePos, endPoint);
  updateHUD();

  if (ammo === 0) {
    setTimeout(() => {
      if (ammo === 0 && !isReloading) {
        reloadWeapon();
      }
    }, 600);
  }
}

// --- Triqonometrik Məsafə və Bucaq Ölçən ---
function updateRangefinder() {
  raycaster.setFromCamera(centerNDC, camera);
  const hits = raycaster.intersectObjects(world.shootableMeshes, false);

  if (hits.length > 0) {
    const hit = hits[0];
    const dist = hit.distance;
    const dy = hit.point.y - camera.position.y;
    const dx = hit.point.x - camera.position.x;
    const dz = hit.point.z - camera.position.z;
    const horizDist = Math.hypot(dx, dz);
    const angleDeg = (Math.atan2(dy, horizDist) * 180) / Math.PI;

    const sign = angleDeg >= 0 ? '+' : '';
    hudTrig.textContent = `${dist.toFixed(1)} m | ${sign}${angleDeg.toFixed(1)}°`;
    scopeDistanceEl.textContent = `Məsafə: ${dist.toFixed(1)} m`;
    scopeAngleEl.textContent = `Bucaq: ${sign}${angleDeg.toFixed(1)}°`;
  } else {
    hudTrig.textContent = '260+ m | 0.0°';
    scopeDistanceEl.textContent = 'Məsafə: >260 m';
    scopeAngleEl.textContent = 'Bucaq: 0.0°';
  }
}

// --- Hadisə Dinləyiciləri ---
startBtn.addEventListener('click', () => {
  audio.init();
  controls.lock();
});

controls.addEventListener('lock', () => {
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  crosshair.classList.remove('hidden');
  startBtn.textContent = 'DAVAM ET';
  updateHUD();
});

controls.addEventListener('unlock', () => {
  isAiming = false;
  scopeOverlay.classList.add('hidden');
  crosshair.classList.add('hidden');
  hud.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
  Object.keys(keyStates).forEach((k) => {
    keyStates[k] = false;
  });
});

document.addEventListener('keydown', (e) => {
  keyStates[e.code] = true;

  if (!controls.isLocked) return;

  if (e.code === 'Space' && playerOnFloor) {
    playerVelocity.y = 11.4;
    playerOnFloor = false;
    audio.playJump();
  }

  if (e.code === 'KeyR') {
    reloadWeapon();
  }

  if (e.code === 'KeyQ') {
    isAiming = !isAiming;
  }

  if (e.code === 'KeyM') {
    const muted = audio.toggleMute();
    showToast(muted ? 'SƏS SÖNDÜRÜLDÜ' : 'SƏS AÇILDI');
    updateHUD();
  }
});

document.addEventListener('keyup', (e) => {
  keyStates[e.code] = false;
});

window.addEventListener('mousedown', (e) => {
  if (!controls.isLocked) return;
  if (e.button === 0) {
    fireShot();
  } else if (e.button === 2) {
    isAiming = true;
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 2) {
    isAiming = false;
  }
});

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Əsas Oyun Dövrü ---
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);

  const deltaTime = Math.min(0.05, clock.getDelta());
  const elapsedTime = clock.elapsedTime;

  if (fireCooldown > 0) {
    fireCooldown = Math.max(0, fireCooldown - deltaTime);
    if (fireCooldown === 0) updateHUD();
  }

  if (hitmarkerTimer > 0) {
    hitmarkerTimer -= deltaTime;
    if (hitmarkerTimer <= 0) {
      hitmarker.classList.add('hidden');
    }
  }

  // Kamera geri təpməsinin yumşaq tətbiqi
  if (recoilKickAngle > 0.0005) {
    const step = recoilKickAngle * Math.min(1, deltaTime * 16);
    camera.rotation.x = Math.min(Math.PI / 2 - 0.05, camera.rotation.x + step);
    recoilKickAngle -= step;
  }

  let isMoving = false;
  let isSprinting = false;

  if (controls.isLocked) {
    const moveState = handleMovementInput(deltaTime);
    isMoving = moveState.moving;
    isSprinting = moveState.isSprinting;

    for (let i = 0; i < STEPS_PER_FRAME; i++) {
      updatePlayerPhysics(deltaTime / STEPS_PER_FRAME);
    }

    const horizontalSpeed = Math.hypot(playerVelocity.x, playerVelocity.z);
    if (playerOnFloor && horizontalSpeed > 2.2) {
      audio.playFootstep(isSprinting);
    }
    audio.setWindIntensity(Math.min(1, horizontalSpeed / 12));

    updateRangefinder();
  }

  // ADS (Optik Nişangah) hamar keçidi
  const targetAds = isAiming && controls.isLocked && !isReloading ? 1 : 0;
  adsFactor = THREE.MathUtils.lerp(adsFactor, targetAds, Math.min(1, deltaTime * 12));

  const targetFov = THREE.MathUtils.lerp(NORMAL_FOV, SCOPE_FOV, adsFactor);
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = targetFov;
    camera.updateProjectionMatrix();
  }

  // Optik zoom zamanı siçan həssaslığını azalt
  controls.pointerSpeed = THREE.MathUtils.lerp(1.0, 0.28, adsFactor);

  if (controls.isLocked) {
    const scopeActive = adsFactor > 0.72;
    scopeOverlay.classList.toggle('hidden', !scopeActive);
    crosshair.classList.toggle('hidden', scopeActive);
  }

  rifle.update(deltaTime, {
    isAiming,
    isMoving,
    isSprinting,
    onFloor: playerOnFloor,
    adsFactor,
  });

  updateDynamicSun(elapsedTime);
  world.update(deltaTime, elapsedTime);
  renderer.render(scene, camera);

  // FPS yeniləməsi
  fpsFrames += 1;
  const now = performance.now();
  if (now - fpsLastTime >= 500) {
    const fps = Math.round((fpsFrames * 1000) / (now - fpsLastTime));
    hudFps.textContent = String(fps);
    hudTargets.textContent = `${world.getActiveDroneCount()} / ${world.getActiveTargetCount()}`;
    fpsFrames = 0;
    fpsLastTime = now;
  }
}

animate();
