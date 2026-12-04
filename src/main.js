import './style.css';
import * as THREE from 'three';
import { Octree } from 'three/examples/jsm/math/Octree.js';
import { Capsule } from 'three/examples/jsm/math/Capsule.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { SniperRifle } from './SniperRifle.js';
import { World } from './World.js';
import { TrigonometryVisualizer } from './TrigonometryVisualizer.js';
import { BallisticPanel } from './BallisticPanel.js';
import { BulletSystem } from './BulletSystem.js';
import { UnitCircleRadar, UNIT_CIRCLE_ANGLES } from './UnitCircleRadar.js';
import { GamificationManager } from './GamificationManager.js';
import { MissionManager } from './MissionManager.js';
import { PostProcessingManager } from './PostProcessing.js';
import { loadGameAssets } from './AssetLoader.js';
import { PlayerAvatar } from './PlayerAvatar.js';
import { MiniMap } from './MiniMap.js';
import { ArsenalManager } from './ArsenalManager.js';
import { SkillTracker } from './SkillTracker.js';
import { ScoreManager } from './ScoreManager.js';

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
const scopeAzimuthEl = document.getElementById('scope-azimuth');
const lockReticleEl = document.getElementById('lock-reticle');
const scopeLockStatusEl = document.getElementById('scope-lock-status');
const bulletCamBanner = document.getElementById('bulletcam-banner');
const hudWindVal = document.getElementById('hud-wind-val');
const aiAlertBanner = document.getElementById('ai-alert-banner');
const aiAlertText = document.getElementById('ai-alert-text');
const killBanner = document.getElementById('kill-banner');
const killBannerSub = document.getElementById('kill-banner-sub');
const hudMinScoreEl = document.getElementById('hud-min-score');
const hudMinComboEl = document.getElementById('hud-min-combo');
const rankBannerEl = document.getElementById('rank-banner');

// --- Səhnə, Kamera və Renderer (Dərin Kosmik Bənövşəyi-Göy Səma #0F0C29 -> #1E1B4B & FogExp2) ---
const scene = new THREE.Scene();
const skyColor = new THREE.Color(0x0f0c29);
const fogColor = new THREE.Color(0x18143e);
scene.background = skyColor;
scene.fog = new THREE.FogExp2(fogColor.getHex(), 0.0044);

const NORMAL_FOV = 75;
const SCOPE_FOV = 20;

const camera = new THREE.PerspectiveCamera(
  NORMAL_FOV,
  window.innerWidth / Math.max(1, window.innerHeight),
  0.08,
  560
);
camera.rotation.order = 'YXZ';
scene.add(camera);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch {
  renderer = new THREE.WebGLRenderer({ antialias: false });
}
renderer.setSize(window.innerWidth, Math.max(1, window.innerHeight));
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.getElementById('app')?.prepend(renderer.domElement);

const postFX = new PostProcessingManager(renderer, scene, camera);

// Dərin kosmik bənövşəyi-göy atmosferik səma qübbəsi (#0F0C29 -> #1E1B4B)
const skyDomeMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  uniforms: {
    uTopColor: { value: new THREE.Color(0x0f0c29) },
    uHorizonColor: { value: new THREE.Color(0x1e1b4b) },
    uBottomColor: { value: new THREE.Color(0x09071a) },
  },
  vertexShader: /* glsl */ `
    varying vec3 vWorldDir;
    void main() {
      vWorldDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uTopColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uBottomColor;
    varying vec3 vWorldDir;

    float starHash(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    void main() {
      float h = vWorldDir.y;
      vec3 col = h >= 0.0
        ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.6))
        : mix(uHorizonColor, uBottomColor, clamp(-h * 3.0, 0.0, 1.0));

      // Yüksək kosmik səmada incə ulduz parıltısı
      if (h > 0.06) {
        vec3 grid = floor(vWorldDir * 170.0);
        float s = starHash(grid);
        if (s > 0.9965) {
          float tw = smoothstep(0.06, 0.35, h) * ((s - 0.9965) / 0.0035);
          col += vec3(0.55, 0.72, 1.0) * tw * 0.65;
        }
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(290, 24, 16), skyDomeMat);
scene.add(skyDome);

// --- Dinamik Kosmik İşıqlandırma və Yumşaq Kölgələr ---
const hemiLight = new THREE.HemisphereLight(0xa5b4fc, 0x1e1b4b, 1.05);
hemiLight.position.set(0, 80, 0);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xe0e7ff, 2.25);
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
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);

// Səmada parlayan Kosmik Günəş/Ay diski (HDR Bloom)
const sunMesh = new THREE.Mesh(
  new THREE.SphereGeometry(7.8, 20, 20),
  new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xa855f7).multiplyScalar(2.3),
    fog: false,
    toneMapped: false,
  })
);
scene.add(sunMesh);

function updateDynamicSun(elapsedTime) {
  const cycle = elapsedTime * 0.035;
  const azimuth = 0.72 + Math.sin(cycle) * 0.55;
  const elevation = 0.58 + Math.cos(cycle * 0.7) * 0.24;

  const radius = 135;
  const sx = Math.cos(elevation) * Math.sin(azimuth) * radius;
  const sy = Math.sin(elevation) * radius;
  const sz = Math.cos(elevation) * Math.cos(azimuth) * radius;

  sunLight.position.set(sx, sy, sz);
  sunMesh.position.set(sx * 1.95, sy * 1.95, sz * 1.95);

  const warmth = Math.max(0, Math.min(1, (elevation - 0.32) / 0.55));
  sunLight.color.setRGB(0.84 + warmth * 0.14, 0.85 + warmth * 0.1, 1.0);
  sunLight.intensity = 2.0 + warmth * 0.45;

  // Dərin kosmik bənövşəyi-göy gradient (#0F0C29 -> #1E1B4B) və yumşaq FogExp2 sinxronu
  skyDomeMat.uniforms.uTopColor.value.setHex(0x0f0c29);
  skyDomeMat.uniforms.uHorizonColor.value.setHex(0x1e1b4b);
  fogColor.copy(skyDomeMat.uniforms.uHorizonColor.value).lerp(
    skyDomeMat.uniforms.uTopColor.value,
    0.35
  );
  scene.fog.color.copy(fogColor);
}

// --- Dünya, Octree Fizikası, 3D Modellər və Silah ---
let world = null;
let worldOctree = null;
let playerAvatar = null;
let bulletSystem = null;
let assetsReady = false;

const audio = new SoundEngine();

// Bütün UI düymələrinə hover və klik mikro-səslərini avtomatik qoş
document.addEventListener('mouseover', (e) => {
  if (e.target instanceof Element && e.target.closest('button')) {
    audio.uiHover();
  }
});
document.addEventListener('click', (e) => {
  if (e.target instanceof Element && e.target.closest('button')) {
    audio.uiClick();
  }
});
const rifle = new SniperRifle();
const trigVisualizer = new TrigonometryVisualizer(scene);
const ballisticPanel = new BallisticPanel(
  audio,
  (deg, isCorrect) => {
    rifle.setElevationAngle(deg);
    if (isCorrect && ballisticCursorMode) {
      showToast('DÜZGÜN! LÜLƏ BUCAĞI TƏNZİMLƏNDİ — ATƏŞ AÇIN!');
      safeLockPointer();
    }
  },
  () => {
    fireShot();
  },
  (msg) => {
    showToast(msg);
  }
);
const unitCircleRadar = new UnitCircleRadar(scene);
const miniMap = new MiniMap('minimap-canvas');
const bigMiniMap = new MiniMap('big-map-canvas');
bigMiniMap.rangeMeters = 105;
const skillTracker = new SkillTracker();
const scoreManager = new ScoreManager();
let rankBannerTimerId = null;

function showRankBanner(rankName) {
  if (!rankBannerEl || !rankName) return;
  rankBannerEl.textContent = `YENİ RÜTBƏ: ${rankName.toUpperCase()}`;
  rankBannerEl.classList.remove('hidden');
  audio.playRankUp();
  if (rankBannerTimerId) clearTimeout(rankBannerTimerId);
  rankBannerTimerId = setTimeout(() => {
    rankBannerTimerId = null;
    rankBannerEl.classList.add('hidden');
  }, 2000);
}

const missionMapModal = document.getElementById('mission-map-modal');
const mapOpenBtn = document.getElementById('map-open-btn');
const mapCloseBtn = document.getElementById('map-close-btn');
const soundToggleBtn = document.getElementById('sound-toggle-btn');
const hudSoundGlyph = document.getElementById('hud-sound-glyph');
const camResetBtn = document.getElementById('cam-reset-btn');
const victoryOverlay = document.getElementById('victory-overlay');
const voStarsEl = document.getElementById('vo-stars');
const voComboEl = document.getElementById('vo-combo');
const voAccuracyEl = document.getElementById('vo-accuracy');
const voNextBtn = document.getElementById('vo-next-btn');
const gameoverOverlay = document.getElementById('gameover-overlay');
const goMistakeLineEl = document.getElementById('go-mistake-line');
const goRetryBtn = document.getElementById('go-retry-btn');

let missionGenerationId = 0;
let isVictoryOpen = false;
let isGameOverOpen = false;
let victoryTimerId = null;
let missionShotsFired = 0;
let missionShotsHit = 0;
let missionBestCombo = 1;
let missionBonusXP = 0;
let lastMistakeFormula = 'Səhv düstur: tan(θ) = Qarşı / Bitişik';

let isMapModalOpen = false;
function toggleMissionMap(forceState = null) {
  const next = forceState === null ? !isMapModalOpen : Boolean(forceState);
  if (next !== isMapModalOpen) {
    if (next) audio.modalOpen();
    else audio.modalClose();
  }
  isMapModalOpen = next;
  missionMapModal?.classList.toggle('hidden', !next);
  if (next) {
    ballisticCursorMode = true;
    safeExitPointerLock();
  } else {
    ballisticCursorMode = false;
  }
}

mapOpenBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleMissionMap();
});
mapCloseBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleMissionMap(false);
  safeLockPointer();
});

skillTracker.openBtnEl?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (skillTracker.isOpen) {
    audio.modalClose();
    skillTracker.close();
    ballisticCursorMode = false;
    safeLockPointer();
  } else {
    audio.modalOpen();
    ballisticCursorMode = true;
    skillTracker.open();
    safeExitPointerLock();
  }
});
skillTracker.closeBtnEl?.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.modalClose();
  skillTracker.close();
  ballisticCursorMode = false;
  safeLockPointer();
});
skillTracker.resetBtnEl?.addEventListener('click', (e) => {
  e.stopPropagation();
  skillTracker.resetStats();
  showToast('BACARIQ PROFİLİ SIFIRLANDI');
});

soundToggleBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.init();
  const muted = audio.toggleMute();
  showToast(muted ? 'SƏS SÖNDÜRÜLDÜ' : 'SƏS AÇILDI');
  updateHUD();
});

camResetBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  resetCameraToTargetOrForward();
});

const windInfo = {
  active: false,
  speed: 0,
  angleObj: UNIT_CIRCLE_ANGLES[0],
};

function rollWindForMission(missionNum) {
  if (missionNum < 2) {
    windInfo.active = false;
    windInfo.speed = 0;
    if (hudWindVal) hudWindVal.textContent = '0.0 m/s (Sakit)';
    return;
  }
  const pick = UNIT_CIRCLE_ANGLES[Math.floor(Math.random() * UNIT_CIRCLE_ANGLES.length)];
  windInfo.active = true;
  windInfo.speed = 6.2 + missionNum * 2.1 + Math.random() * 1.8;
  windInfo.angleObj = pick;
  if (hudWindVal) {
    hudWindVal.textContent = `${windInfo.speed.toFixed(1)} m/s · ${pick.quadrant} (${pick.radLabel})`;
  }
}

const gamification = new GamificationManager(audio, {
  onToast: showToast,
  onShieldBreakReset: () => {
    score = Math.max(0, score - 50);
    updateHUD();
  },
});

let maxAmmo = 5;
let ammo = 5;
let heartbeatTimer = 0;
let killBannerTimer = 0;
let camShakeTimer = 0;
let camShakeAmp = 0;

function showKillBanner(titleText, subText) {
  if (!killBanner) return;
  const kicker = killBanner.querySelector('.kb-kicker');
  if (kicker) kicker.textContent = titleText;
  if (killBannerSub) killBannerSub.textContent = subText;
  killBanner.classList.remove('hidden');
  killBannerTimer = 2.3;
  audio.playHeadshotBanner();
}

const arsenal = new ArsenalManager(audio, gamification, {
  onToast: showToast,
  onEquipWeapon: (spec) => {
    maxAmmo = spec.maxAmmo;
    ammo = maxAmmo;
    updateHUD();
  },
  onHealthZero: () => {
    missionGenerationId += 1;
    if (victoryTimerId) {
      clearTimeout(victoryTimerId);
      victoryTimerId = null;
    }
    world?.resetAlerts();
    gamification.hideHint();
    setAiming(false);
    resetLockOn();
    suppressPauseMenu = true;
    ballisticCursorMode = true;
    isGameOverOpen = true;
    safeExitPointerLock();
    if (goMistakeLineEl) {
      goMistakeLineEl.textContent = lastMistakeFormula;
    }
    gameoverOverlay?.classList.remove('hidden');
  },
  onCloseRequest: () => {
    ballisticCursorMode = false;
    safeLockPointer();
  },
});

let missionStartedOnce = false;
let suppressPauseMenu = false;

let cameraPresetMode = 1; // 1: Standart Taktiki, 2: Tam Yandan (2D), 3: Yuxarıdan (Top-Down)
let tacticalOverviewActive = true;
let camAutoLerpActive = true;
const camOrbitPivot = new THREE.Vector3(0, 1.5, 0);
const camPresetTargetPivot = new THREE.Vector3(0, 1.5, 0);
let camOrbitAzimuth = 0.62;
let camOrbitPolar = 1.24;
let camOrbitDist = 22;
let camPresetTargetAzimuth = 0.62;
let camPresetTargetPolar = 1.24;
let camPresetTargetDist = 22;
const _camDesiredPos = new THREE.Vector3();
const _camLookMat = new THREE.Matrix4();
const _camLookQuat = new THREE.Quaternion();
const _camFwdXZ = new THREE.Vector3();
const _camRightXZ = new THREE.Vector3();
const _camUnitUp = new THREE.Vector3(0, 1, 0);

function lerpAngleRad(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function computeTacticalPreset(mode, playerBasePos, targetObj) {
  const pPos = _camFwdXZ.copy(playerBasePos); // müvəqqəti olaraq yalnız A və T vektorları üçün helper istifadə edirik
  const ax = playerBasePos.x;
  const ay = playerBasePos.y + 1.0;
  const az = playerBasePos.z;

  let tx = ax;
  let ty = ay + 2.0;
  let tz = az - 24;
  if (targetObj && targetObj.hitMesh) {
    targetObj.hitMesh.getWorldPosition(_vizTargetPos);
    tx = _vizTargetPos.x;
    ty = _vizTargetPos.y;
    tz = _vizTargetPos.z;
  }

  const dx = tx - ax;
  const dy = ty - ay;
  const dz = tz - az;
  const horizDist = Math.max(4, Math.hypot(dx, dz));
  const span3D = Math.max(10, Math.hypot(dx, dy, dz));
  const targetAzm = Math.atan2(dx, dz); // A -> T istiqamət bucağı (YXZ/spherical +Z = 0)

  const vFovHalf = THREE.MathUtils.degToRad(NORMAL_FOV * 0.5);
  const hFovHalf = Math.atan(Math.tan(vFovHalf) * (camera.aspect || 1.6));
  const vFit = (span3D * 0.68) / Math.max(0.4, Math.tan(vFovHalf));
  const hFit = (span3D * 0.60) / Math.max(0.45, Math.tan(hFovHalf));
  const fitDist = Math.max(vFit, hFit);

  if (mode === 2) {
    // 2: Tam Yandan Görünüş (2D üçbucaq kimi dəqiq oxumaq üçün 90° yan bucaq)
    camPresetTargetPivot.set((ax + tx) * 0.5, (ay + ty) * 0.5, (az + tz) * 0.5);
    camPresetTargetAzimuth = targetAzm + Math.PI / 2;
    camPresetTargetPolar = 1.46; // ~84° üfüqə yaxın tam yandan görünüş
    camPresetTargetDist = THREE.MathUtils.clamp(Math.max(18, fitDist * 1.15), 18, 92);
  } else if (mode === 3) {
    // 3: Yuxarıdan Görünüş (Top-Down)
    camPresetTargetPivot.set((ax + tx) * 0.5, Math.min(ay, ty) + 0.5, (az + tz) * 0.5);
    camPresetTargetAzimuth = targetAzm + Math.PI;
    camPresetTargetPolar = 0.22; // Yuxarıdan ~78° eniş bucağı
    camPresetTargetDist = THREE.MathUtils.clamp(Math.max(24, fitDist * 1.25), 20, 96);
  } else {
    // 1: Standart Taktiki Perspektiv (Əsgər sol-aşağıda tam boyda, üçbucaq diaqonal açıq və aydın)
    camPresetTargetPivot.set(ax + dx * 0.48, ay + dy * 0.36 - 0.4, az + dz * 0.48);
    camPresetTargetAzimuth = targetAzm + Math.PI + 0.98;
    camPresetTargetPolar = 1.24;
    camPresetTargetDist = THREE.MathUtils.clamp(Math.max(20, fitDist * 0.96), 20, 48);
  }
  void pPos;
}

function triggerCameraPreset(mode = 1, announce = true, withWhoosh = true, immediate = false) {
  cameraPresetMode = mode;
  tacticalOverviewActive = true;
  camAutoLerpActive = true;
  if (withWhoosh) audio.cameraWhoosh();
  computeTacticalPreset(mode, _playerBasePos, world?.getSelectedTarget());

  if (immediate) {
    camOrbitPivot.copy(camPresetTargetPivot);
    camOrbitAzimuth = camPresetTargetAzimuth;
    camOrbitPolar = camPresetTargetPolar;
    camOrbitDist = camPresetTargetDist;
    const sinP = Math.sin(camOrbitPolar);
    camera.position.set(
      camOrbitPivot.x + camOrbitDist * sinP * Math.sin(camOrbitAzimuth),
      camOrbitPivot.y + camOrbitDist * Math.cos(camOrbitPolar),
      camOrbitPivot.z + camOrbitDist * sinP * Math.cos(camOrbitAzimuth)
    );
    const groundY = world ? world.getTerrainHeight(camera.position.x, camera.position.z) : 0;
    if (camera.position.y < groundY + 1.8) camera.position.y = groundY + 1.8;
    camera.lookAt(camOrbitPivot);
  }

  if (announce) {
    const names = {
      1: '1: STANDART TAKTİKİ PERSPEKTİV',
      2: '2: TAM YANDAN GÖRÜNÜŞ (2D ÜÇBUCAQ)',
      3: '3: YUXARIDAN GÖRÜNÜŞ (TOP-DOWN)',
    };
    showToast(`KAMERA · ${names[mode] || names[1]}`);
  }
}

function selectActiveTarget(targetObj) {
  if (!targetObj || !targetObj.alive || !world) return;
  const changed = world.selectedTargetId !== targetObj.id;
  world.setSelectedTarget(targetObj.id);
  if (changed) {
    audio.targetLock();
  }
  missionManager.updateProceduralHUD({
    missionData: missionManager.currentMissionData,
    progress: world.getProceduralProgress(),
    activeTarget: targetObj,
  });
  if (!isAiming) {
    triggerCameraPreset(cameraPresetMode, false, changed);
  }
  showToast(`AKTİV HƏDƏF: ${targetObj.name || getTargetLabel(targetObj)}`);
}

miniMap.setTargetClickHandler((t) => {
  audio.cameraWhoosh();
  selectActiveTarget(t);
});
bigMiniMap.setTargetClickHandler((t) => {
  audio.cameraWhoosh();
  selectActiveTarget(t);
  toggleMissionMap(false);
  safeLockPointer();
});

function selectNextTarget() {
  if (!world || !world.proceduralTargets || world.proceduralTargets.length === 0) return;
  const aliveList = world.proceduralTargets.filter((t) => t.alive);
  if (aliveList.length === 0) return;
  const curIdx = aliveList.findIndex((t) => t.id === world.selectedTargetId);
  const next = aliveList[(curIdx + 1) % aliveList.length];
  selectActiveTarget(next);
}

function resetCameraToTargetOrForward() {
  triggerCameraPreset(1, false, true);
  showToast('KAMERA SIFIRLANDI · STANDART TAKTİKİ BAXIŞ [1/2/3]');
}

const missionManager = new MissionManager({
  onStartMission: (missionNum, isFreshRestart = false, missionData = null) => {
    missionGenerationId += 1;
    audio.init();
    arsenal.close(false);
    skillTracker.close();
    toggleMissionMap(false);
    gamification.resetMissionHintFlag();

    // Həm yeni başlanğıc, həm də Game Over retry zamanı mövqe/hərəkət/lülə qalıqlarını tam sıfırla
    playerCapsule.start.copy(SPAWN_START);
    playerCapsule.end.copy(SPAWN_END);
    camera.position.copy(SPAWN_END);
    playerVelocity.set(0, 0, 0);
    fireCooldown = 0;
    recoilKickAngle = 0;
    camShakeTimer = 0;
    isReloading = false;
    Object.keys(keyStates).forEach((k) => {
      keyStates[k] = false;
    });

    if (isFreshRestart) {
      score = scoreManager.totalScore;
      shotsFired = 0;
      shotsHit = 0;
      gamification.reset();
      scoreManager.resetStreak();
      arsenal.resetAll();
    } else {
      if (arsenal.hp <= 0) {
        scoreManager.resetStreak();
      }
      arsenal.resetHealth();
    }

    _playerBasePos.set(
      playerCapsule.start.x,
      playerCapsule.start.y - 0.35,
      playerCapsule.start.z
    );

    const weakCat = skillTracker.getWeakestCategory()?.key || null;
    const activeData =
      missionData || missionManager.prepareMission(missionNum, _playerBasePos, weakCat);
    world.loadProceduralMission(activeData, _playerBasePos);
    world.resetAlerts();

    if (activeData.wind) {
      windInfo.active = activeData.wind.active;
      windInfo.speed = activeData.wind.speed;
      windInfo.angleObj = activeData.wind.angleObj;
      if (hudWindVal) {
        hudWindVal.textContent = windInfo.active
          ? `${windInfo.speed.toFixed(1)} m/s (${windInfo.angleObj.radLabel})`
          : '0.0 m/s (Sakit)';
      }
    } else {
      rollWindForMission(missionNum);
    }

    missionManager.updateProceduralHUD({
      missionData: activeData,
      progress: world.getProceduralProgress(),
      activeTarget: world.getSelectedTarget(),
    });
    maxAmmo = arsenal.getActiveWeaponSpec().maxAmmo;
    ammo = maxAmmo;
    isReloading = false;
    isVictoryOpen = false;
    isGameOverOpen = false;
    missionShotsFired = 0;
    missionShotsHit = 0;
    missionBestCombo = 1;
    missionBonusXP = 0;
    if (victoryTimerId) {
      clearTimeout(victoryTimerId);
      victoryTimerId = null;
    }
    victoryOverlay?.classList.add('hidden');
    gameoverOverlay?.classList.add('hidden');
    lastMistakeFormula = `Səhv düstur: ${activeData.reminderFormula || 'tan(θ) = Qarşı / Bitişik'}`;
    _queuedPanelFire = false;
    bulletSystem?.reset();
    resetLockOn();
    triggerCameraPreset(1, false, false, true);
    updateHUD();
    safeLockPointer();
    showToast(`${activeData.badgeText} BAŞLADI!`);
  },
});
const _playerBasePos = new THREE.Vector3();
const _vizTargetPos = new THREE.Vector3();

// --- Oyunçu Kapsulu və Fizika Parametrləri ---
const GRAVITY = 28;
const STEPS_PER_FRAME = 5;
const SPAWN_START = new THREE.Vector3(0, 0.35, 16);
const SPAWN_END = new THREE.Vector3(0, 1.55, 16);

const playerCapsule = new Capsule(SPAWN_START.clone(), SPAWN_END.clone(), 0.35);
camera.position.copy(SPAWN_END);
const playerVelocity = new THREE.Vector3();
const playerDirection = new THREE.Vector3();
let playerOnFloor = false;

// --- İdarəetmə (Səssiz PointerLock + Fallback Drag-Look) ---
class PointerAimController {
  constructor(cam, domElement) {
    this.camera = cam;
    this.domElement = domElement;
    this.isLocked = false;
    this.pointerSpeed = 1.0;
    this._listeners = { lock: [], unlock: [] };
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._isDragging = false;

    document.addEventListener('pointerlockchange', () => {
      const nowLocked = document.pointerLockElement === this.domElement;
      if (nowLocked !== this.isLocked) {
        this.isLocked = nowLocked;
        const list = this._listeners[nowLocked ? 'lock' : 'unlock'];
        list.forEach((fn) => fn());
      }
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.isLocked && !this._isDragging) return;
      // Mövcud əllə fırlatma (Orbit) + FPS baxışı hamar kamera keçidləri ilə birləşdirilir
      if (tacticalOverviewActive && !isAiming && !bulletSystem?.isBulletCamActive()) {
        camAutoLerpActive = false;
        const rotSpeed = 0.0055;
        camOrbitAzimuth -= (e.movementX || 0) * rotSpeed;
        camOrbitPolar = THREE.MathUtils.clamp(
          camOrbitPolar - (e.movementY || 0) * rotSpeed,
          0.14,
          Math.PI / 2 - 0.06
        );
        return;
      }
      const sensitivity = 0.002 * this.pointerSpeed;
      this._euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
      this._euler.y -= (e.movementX || 0) * sensitivity;
      this._euler.x -= (e.movementY || 0) * sensitivity;
      const halfPi = Math.PI / 2 - 0.05;
      this._euler.x = Math.max(-halfPi, Math.min(halfPi, this._euler.x));
      this.camera.quaternion.setFromEuler(this._euler);
    });

    this.domElement.addEventListener(
      'wheel',
      (e) => {
        if (tacticalOverviewActive && !isAiming && isGameplayActive()) {
          camAutoLerpActive = false;
          camOrbitDist = THREE.MathUtils.clamp(camOrbitDist + e.deltaY * 0.02, 7, 98);
        }
      },
      { passive: true }
    );

    this.domElement.addEventListener('mousedown', (e) => {
      if (!this.isLocked && e.button === 0) this._isDragging = true;
    });
    window.addEventListener('mouseup', () => {
      this._isDragging = false;
    });
  }

  addEventListener(type, fn) {
    if (this._listeners[type]) this._listeners[type].push(fn);
  }
}

const controls = new PointerAimController(camera, renderer.domElement);
const keyStates = {};

function isGameplayActive() {
  return (
    !hud.classList.contains('hidden') &&
    menuOverlay.classList.contains('hidden') &&
    !missionManager.isBriefingOpen &&
    !isVictoryOpen &&
    !isGameOverOpen &&
    !arsenal.isOpen &&
    !skillTracker.isOpen &&
    !isMapModalOpen
  );
}

function safeLockPointer() {
  // Real brauzerdə siçan kursorunu kilidləmə (PointerLock) istifadəçinin alt kapsula və ikonlara klikləməsinə mane olmasın;
  // bunun əvəzinə kursor sərbəst qalır və səhnəni sürüşdürərək fırlatmaq mümkündür.
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  if (!isAiming) crosshair.classList.remove('hidden');
  updateHUD();
}

// --- Oyun Vəziyyəti ---
let isAiming = false;
let scopeToggleActive = false;
let ballisticCursorMode = false;
let rightMouseDownAt = 0;
let rightWasCancel = false;
let adsFactor = 0;
let timeScale = 1.0;
let worldElapsedTime = 0;

let isReloading = false;
let fireCooldown = 0;
let recoilKickAngle = 0;

let score = 0;
let shotsFired = 0;
let shotsHit = 0;

// Lock-on (Kilidlənmə) vəziyyəti
let candidateTarget = null;
let lockedTarget = null;
let lockProgress = 0;
let lockSoundPlayed = false;

const raycaster = new THREE.Raycaster();
const centerNDC = new THREE.Vector2(0, 0);
const _camDir = new THREE.Vector3();
const _targetWorldPos = new THREE.Vector3();

// PUBG TPS Kamera köməkçi vektorları
const _tpsPivot = new THREE.Vector3();
const _tpsCamOffset = new THREE.Vector3();
const _tpsCamPos = new THREE.Vector3();
const _tpsRayDir = new THREE.Vector3();
const _tpsRaycaster = new THREE.Raycaster();
const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _toTargetDir = new THREE.Vector3();

// FPS hesablayıcı
let fpsFrames = 0;
let fpsLastTime = performance.now();
let hitmarkerTimer = 0;

// --- Köməkçi UI funksiyaları (1 saniyəlik yığcam toast) ---
function showToast(text) {
  if (!toastFeed) return;
  toastFeed.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  toastFeed.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 1000);
}

function safeExitPointerLock() {
  try {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  } catch {
    /* PointerLock çıxışı bloklanarsa ötür */
  }
}

function updateHUD() {
  if (!world) return;
  if (hudScore) hudScore.textContent = String(score);
  const acc = shotsFired === 0 ? 100 : Math.round((shotsHit / shotsFired) * 100);
  if (hudAccuracy) hudAccuracy.textContent = `${acc}%`;
  const prog = world.getMissionProgress(missionManager.currentMission);
  if (hudTargets) hudTargets.textContent = `${prog.remaining} / ${prog.total}`;
  if (hudAmmo) hudAmmo.textContent = String(ammo);

  if (ammoStatus) {
    if (isReloading) {
      ammoStatus.textContent = 'YENİLƏNİR...';
      ammoStatus.className = 'ammo-status warn';
    } else if (ammo === 0) {
      ammoStatus.textContent = 'BOŞDUR — [F] DOLDUR';
      ammoStatus.className = 'ammo-status empty';
    } else if (fireCooldown > 0) {
      ammoStatus.textContent = 'ÇAXMAQ ÇƏKİLİR...';
      ammoStatus.className = 'ammo-status warn';
    } else {
      ammoStatus.textContent = 'HAZIRDIR';
      ammoStatus.className = 'ammo-status';
    }
  }

  if (hudAudio) hudAudio.textContent = audio.muted ? 'Bağlı' : 'Açıq';
  if (hudSoundGlyph) hudSoundGlyph.textContent = audio.muted ? '🔇' : '🔊';

  if (hudMinScoreEl) {
    hudMinScoreEl.textContent = `${scoreManager.totalScore.toLocaleString('en-US')} XAL`;
  }
  if (hudMinComboEl) {
    const mult = scoreManager.getMultiplier();
    if (scoreManager.overchargeReady) {
      hudMinComboEl.textContent = '5x ⚡ KRİTİK LAZER';
      hudMinComboEl.classList.remove('hidden');
    } else if (mult > 1) {
      hudMinComboEl.textContent = `${mult}x KOMBO`;
      hudMinComboEl.classList.remove('hidden');
    } else {
      hudMinComboEl.classList.add('hidden');
    }
  }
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

function setAiming(nextAiming) {
  if (isAiming === nextAiming) return;
  isAiming = nextAiming;
  if (controls.isLocked) {
    audio.playScopeToggle(nextAiming);
  }
  if (nextAiming) {
    // Taktiki görünüşdən dürbünə keçdikdə kameranı aktiv hədəf istiqamətinə yönəlt
    if (tacticalOverviewActive) {
      const target = world?.getSelectedTarget();
      if (target && target.hitMesh) {
        target.hitMesh.getWorldPosition(_vizTargetPos);
        _camLookMat.lookAt(playerCapsule.end, _vizTargetPos, _camUnitUp);
        camera.quaternion.setFromRotationMatrix(_camLookMat);
      }
      tacticalOverviewActive = false;
    }
  } else {
    scopeToggleActive = false;
    resetLockOn();
    triggerCameraPreset(cameraPresetMode, false, false);
  }
}

function resetLockOn(closePanel = false) {
  candidateTarget = null;
  lockedTarget = null;
  lockProgress = 0;
  lockSoundPlayed = false;
  if (closePanel) ballisticPanel.close();
  rifle.setElevationAngle(0);
  lockReticleEl.className = 'lock-idle';
  scopeLockStatusEl.className = 'scope-lock-status';
  scopeLockStatusEl.textContent = 'HƏDƏF AXTARILIR';
}

function getTargetLabel(targetObj) {
  if (targetObj.name) return targetObj.name.toUpperCase();
  switch (targetObj.type) {
    case 'training':
      return `TƏLİM (${targetObj.fixedAngleDeg}°)`;
    case 'towerRadar':
      return 'QÜLLƏ RADARI';
    case 'bossGen':
      return 'DİRİJABL GENERATORU';
    case 'orbit':
      return 'ORBİT HƏDƏFİ';
    case 'drone':
      return 'DRON';
    case 'radar':
      return 'RADAR';
    case 'barrel':
      return 'ÇƏLLƏK';
    default:
      return 'HƏDƏF';
  }
}

function updateLockOn(deltaTime, scopeActive) {
  if (!scopeActive) {
    if (candidateTarget || lockedTarget || lockProgress > 0) {
      resetLockOn();
    }
    return;
  }

  raycaster.setFromCamera(centerNDC, camera);
  const hits = raycaster.intersectObjects(world.shootableMeshes, false);

  let foundTarget = null;
  let foundDist = 0;

  if (hits.length > 0 && hits[0].object.userData.targetRef?.alive) {
    foundTarget = hits[0].object.userData.targetRef;
    foundDist = hits[0].distance;
  } else {
    // Hərəkətli dron və ya nazik hədəflər üçün mərkəzi dar konus yoxlaması
    camera.getWorldDirection(_camDir);
    let bestDot = 0.9985;

    for (const t of world.targets) {
      if (!t.alive) continue;
      t.hitMesh.getWorldPosition(_targetWorldPos);
      const dist = camera.position.distanceTo(_targetWorldPos);
      _toTargetDir.subVectors(_targetWorldPos, camera.position).normalize();
      const dot = _camDir.dot(_toTargetDir);

      if (dot > bestDot) {
        // Maneə arxasında olub-olmadığını yoxla
        const blockingDist = hits.length > 0 ? hits[0].distance : Infinity;
        if (blockingDist >= dist - 1.8) {
          bestDot = dot;
          foundTarget = t;
          foundDist = dist;
        }
      }
    }
  }

  if (foundTarget) {
    if (foundTarget.id && world.selectedTargetId !== foundTarget.id) {
      world.setSelectedTarget(foundTarget.id);
      missionManager.updateProceduralHUD({
        missionData: missionManager.currentMissionData,
        progress: world.getProceduralProgress(),
        activeTarget: foundTarget,
      });
    }

    if (foundTarget.shieldLocked) {
      if (candidateTarget !== foundTarget) {
        candidateTarget = foundTarget;
        audio.shieldBlock();
      }
      lockedTarget = null;
      ballisticPanel.close();
      lockReticleEl.className = 'lock-acquiring';
      scopeLockStatusEl.className = 'scope-lock-status acquiring';
      scopeLockStatusEl.textContent = `QALXAN AKTİVDİR (${getTargetLabel(foundTarget)}) — ƏVVƏLCƏ YAN DÜŞMƏNİ VURUN!`;
      return;
    }

    if (foundTarget !== candidateTarget) {
      candidateTarget = foundTarget;
      lockedTarget = null;
      lockProgress = 0;
      lockSoundPlayed = false;
    }

    const weaponSpec = arsenal.getActiveWeaponSpec();
    lockProgress = Math.min(1, lockProgress + (deltaTime / 0.42) * weaponSpec.lockSpeedMult);
    const label = getTargetLabel(foundTarget);

    if (lockProgress >= 1) {
      lockedTarget = foundTarget;
      if (!lockSoundPlayed) {
        audio.playLockConfirmed();
        lockSoundPlayed = true;
      }
      lockReticleEl.className = 'lock-locked';
      scopeLockStatusEl.className = 'scope-lock-status locked';
      scopeLockStatusEl.textContent = `KİLİDLƏNDİ: ${label} · ${foundDist.toFixed(1)} m`;

      // Ballistik Hesablama Panelini kilidlənmiş hədəfin üçbucağı ilə aç
      _playerBasePos.set(
        playerCapsule.start.x,
        playerCapsule.start.y - 0.35,
        playerCapsule.start.z
      );
      foundTarget.hitMesh.getWorldPosition(_vizTargetPos);
      const horizDist = Math.hypot(
        _vizTargetPos.x - _playerBasePos.x,
        _vizTargetPos.z - _playerBasePos.z
      );
      const heightDiff = _vizTargetPos.y - _playerBasePos.y;
      const absHeight = Math.abs(heightDiff);
      const hypDist = _playerBasePos.distanceTo(_vizTargetPos);
      const angleDeg = (Math.atan2(heightDiff, Math.max(0.001, horizDist)) * 180) / Math.PI;
      const unitCircleInfo =
        foundTarget.type === 'orbit' || foundTarget.type === 'bossGen'
          ? unitCircleRadar.getUnitCircleInfo(_playerBasePos, _vizTargetPos)
          : null;

      ballisticPanel.openForTarget(foundTarget.id, {
        horizDist,
        absHeight,
        hypDist,
        angleDeg,
        targetType: foundTarget.type,
        unitCircleInfo,
        missionNumber: missionManager.currentMission,
        fixedAngleDeg: foundTarget.fixedAngleDeg ?? null,
        windInfo,
        laserRangefinder: weaponSpec.laserRangefinder,
        trigMode: foundTarget.trigMode || null,
        mathSpec: foundTarget.mathSpec || null,
      });
    } else {
      lockedTarget = null;
      ballisticPanel.close();
      lockReticleEl.className = 'lock-acquiring';
      scopeLockStatusEl.className = 'scope-lock-status acquiring';
      scopeLockStatusEl.textContent = `KİLİDLƏNİR (${label})... ${Math.round(lockProgress * 100)}%`;
    }
  } else {
    lockProgress = Math.max(0, lockProgress - deltaTime * 2.8);
    if (lockProgress === 0) {
      resetLockOn();
    } else {
      lockedTarget = null;
      ballisticPanel.close();
      lockReticleEl.className = 'lock-acquiring';
      scopeLockStatusEl.className = 'scope-lock-status acquiring';
      scopeLockStatusEl.textContent = 'KİLİD İTİRİLİR...';
    }
  }
}

// --- Atəş və Yeniləmə Mexanikası ---
function reloadWeapon() {
  if (isReloading || ammo === maxAmmo) return;
  isReloading = true;
  setAiming(false);
  audio.playReload();
  rifle.triggerReload();
  showToast('DARAQ YENİLƏNİR...');
  updateHUD();

  setTimeout(() => {
    ammo = maxAmmo;
    isReloading = false;
    updateHUD();
  }, 1080);
}

let _queuedPanelFire = false;
function fireShot() {
  if (!(controls.isLocked || isGameplayActive())) {
    return;
  }
  if (isReloading || fireCooldown > 0 || bulletSystem.isBulletCamActive()) {
    if (ballisticPanel.hasSelectedAnswer && !_queuedPanelFire) {
      _queuedPanelFire = true;
      setTimeout(() => {
        _queuedPanelFire = false;
        fireShot();
      }, 220);
    }
    return;
  }

  if (ammo <= 0) {
    audio.playDryFire();
    showToast('DARAQ BOŞDUR — [R] İLƏ DOLDURUN');
    updateHUD();
    return;
  }

  ammo -= 1;
  shotsFired += 1;
  missionShotsFired += 1;
  fireCooldown = 0.85;

  audio.playGunshot();
  rifle.triggerShot();
  postFX.triggerAberration(0.0045);

  const scopeActive = adsFactor > 0.72;
  recoilKickAngle = scopeActive ? 0.022 : 0.04;

  // Raycast hesablanması
  raycaster.setFromCamera(centerNDC, camera);
  const hits = raycaster.intersectObjects(world.shootableMeshes, false);

  const muzzlePos = rifle.getMuzzleWorldPosition();
  let endPoint = new THREE.Vector3();

  if (hits.length > 0) {
    endPoint.copy(hits[0].point);
  } else {
    raycaster.ray.at(260, endPoint);
  }

  // Kapsuldan (VUR) və ya 8x dürbündən cavab göndərilirsə birbaşa aktiv hədəfə atəş aç
  const activeShotTarget =
    (lockedTarget && lockedTarget.alive ? lockedTarget : null) || world?.getSelectedTarget();

  // QAYDA: Dürbünsüz (və kapsulda cavab yazılmayıbsa) atəş hədəfi məhv etmir
  if (!scopeActive && !ballisticPanel.hasSelectedAnswer) {
    if (hits.length > 0) {
      world.spawnImpactSparks(hits[0].point, 0x9aa5b1, 8);
    }
    showToast('CAVAB DAXİL EDİN VƏ VUR BASIN');
    world.spawnTracer(muzzlePos, endPoint);
    updateHUD();
    if (ammo === 0) {
      setTimeout(() => {
        if (ammo === 0 && !isReloading) reloadWeapon();
      }, 600);
    }
    return;
  }

  if (!activeShotTarget || !activeShotTarget.alive) {
    showToast('AKTİV HƏDƏF TAPILMADI');
    return;
  }

  if (activeShotTarget.shieldLocked) {
    audio.shieldBlock();
    showToast('QALXAN AKTİVDİR — ƏVVƏLCƏ YAN DÜŞMƏNİ VURUN!');
    return;
  }

  if (!ballisticPanel.hasSelectedAnswer) {
    showToast('BUCAĞI YAZIN VƏ [VUR] BASIN');
    updateHUD();
    return;
  }

  // SƏHV CAVAB: 0.8s Action Cam + 1 saniyə sonra düşmənin əks-hücumu (-25 HP, Camera Shake + Qırmızı Zərbə)
  if (!ballisticPanel.solvedCorrectly) {
    skillTracker.recordAttempt(ballisticPanel.currentMode, false);
    const formulaMap = {
      angle: 'tan(θ) = Qarşı / Bitişik',
      side: 'Qarşı = Bitişik · tan(θ)',
      sin: 'sin(θ) = Qarşı / Hipotenuz',
      cos: 'cos(θ) = Bitişik / Hipotenuz',
      tan: 'tan(θ) = Qarşı / Bitişik',
      radian: 'Radian = dərəcə · π / 180',
      law_sin: 'a / sin(A) = b / sin(B)',
      law_cos: 'c² = a² + b² - 2ab·cos(C)',
    };
    const usedFormula =
      activeShotTarget?.mathSpec?.formulaHint ||
      formulaMap[ballisticPanel.currentMode] ||
      missionManager.currentMissionData?.reminderFormula ||
      'tan(θ) = Qarşı / Bitişik';
    lastMistakeFormula = `Səhv düstur: ${usedFormula}`;
    const attackerTarget = activeShotTarget;
    const shotMissionGen = missionGenerationId;
    attackerTarget.hitMesh.getWorldPosition(_vizTargetPos);

    // 1 saniyə sonra aktiv və ya yan düşmənin #FF2A6D cavab atəşi (köhnəlmiş missiya taymerini blokla)
    setTimeout(() => {
      if (!world || missionGenerationId !== shotMissionGen || !isGameplayActive()) return;
      const shooter =
        (attackerTarget && attackerTarget.alive ? attackerTarget : null) ||
        world.proceduralTargets.find((t) => t.alive) ||
        world.getSelectedTarget();
      if (!shooter || !shooter.alive) return;

      const sPos = new THREE.Vector3();
      shooter.hitMesh.getWorldPosition(sPos);
      world.spawnCounterLaser(sPos, playerCapsule.end);
      arsenal.applyCounterDamage(25);
      camShakeTimer = 0.4;
      camShakeAmp = 0.24;
      postFX.triggerAberration(0.015);
      showToast('DÜŞMƏN ƏKS-HÜCUMU! -25 HP');
    }, 1000);

    bulletSystem.launchMissedBullet({
      startPos: muzzlePos,
      targetWorldPos: _vizTargetPos,
      selectedAngleDeg: ballisticPanel.selectedOption?.angleDeg ?? 0,
      trueAngleDeg: ballisticPanel.trueAngleDeg,
      camera,
      onGroundImpact: (_endPos, overshoot, missDistM) => {
        gamification.recordMiss();
        scoreManager.recordMiss();
        updateHUD();
        const mText = Number.isFinite(missDistM) ? ` (${missDistM.toFixed(1)} m yayınma)` : '';
        showToast(
          overshoot
            ? `SƏHV BUCAQ${mText} · -20 XAL`
            : `SƏHV BUCAQ${mText} · -20 XAL`
        );
      },
      onMissCamFinish: () => {
        if (ammo === 0 && !isReloading) reloadWeapon();
      },
    });
    updateHUD();
    return;
  }

  // DÜZGÜN CAVAB: Bullet Cam (0.8s Action Cam + Fırlanan Güllə + Partlayış)
  skillTracker.recordAttempt(activeShotTarget.mathSpec?.mode || ballisticPanel.currentMode, true);
  const hitTargetObj = activeShotTarget;
  scopeOverlay.classList.add('hidden');
  crosshair.classList.add('hidden');
  ballisticPanel.close();
  trigVisualizer.hide();
  playerAvatar?.setVisible(false);
  bulletCamBanner.classList.remove('hidden');

  bulletSystem.launchBulletCam({
    startPos: muzzlePos,
    targetObj: hitTargetObj,
    camera,
    onHitStopStart: () => {
      postFX.triggerAberration(0.016);
    },
    onImpact: (targetObj, impactPos) => {
      shotsHit += 1;
      missionShotsHit += 1;
      const outcome = world.hitTarget(targetObj, impactPos, true);
      if (outcome.blockedByShield) {
        audio.shieldBlock();
        showToast('QALXAN AKTİVDİR — ƏVVƏLCƏ YAN DÜŞMƏNLƏRİ MƏHV EDİN!');
        return;
      }
      if (!outcome.exploded) {
        world.spawnExplosion(impactPos, 1.45);
      }
      if (outcome.role === 'side') {
        audio.enemyHit();
      } else {
        audio.mainTargetExplosion();
      }
      audio.playHitMarker();
      postFX.triggerAberration(0.011);

      const { gainedXP, mult: gamifMult } = gamification.recordAccurateHit(100);
      const scoreRes = scoreManager.recordHit({
        role: outcome.role || (targetObj.role === 'side' ? 'side' : 'primary'),
        isPerfect: ballisticPanel.isPerfectAnswer,
        answerTimeSec: ballisticPanel.lastAnswerTimeSec,
      });

      // 3x Kombo Mükafatı: +15 HP bərpası
      if (scoreRes.healTrigger) {
        const healed = arsenal.healHp(15);
        if (healed > 0) {
          showToast(`3x KOMBO MÜKAFATI! +${healed} HP`);
        }
      }

      // 5x Kombo: "Kritik Lazer" (Overcharge) aktivləşməsi və ya icrası (yan + əsas hədəfi eyni anda vurur)
      if (scoreRes.overchargeArmed) {
        showToast('5x KOMBO! KRİTİK LAZER HAZIRDIR (NÖVBƏTİ ATIŞ x2)');
      }

      if (scoreRes.usedOvercharge && world.proceduralTargets) {
        const companionRole = outcome.role === 'primary' ? 'side' : 'primary';
        let companion = world.proceduralTargets.find(
          (t) => t.alive && t.role === companionRole
        ) || world.proceduralTargets.find((t) => t.alive && t.id !== targetObj.id);

        if (companion && companion.alive) {
          if (companion.shieldLocked) {
            companion.shieldLocked = false;
            if (companion.shieldDome) companion.shieldDome.visible = false;
          }
          const cPos = new THREE.Vector3();
          companion.hitMesh.getWorldPosition(cPos);
          world.spawnCriticalChainLaser(impactPos, cPos);
          world.hitTarget(companion, cPos, true);
          world.spawnFloatingScorePopup(cPos, `KRİTİK +${scoreRes.gained}`, '#ffb703');
        }
      }

      // 3D Səhnədə Üzən Xal Animasiyası (+150 / MÜKƏMMƏL +200)
      const popupPrefix = scoreRes.usedOvercharge
        ? 'KRİTİK '
        : scoreRes.perfectBonus > 0
          ? 'MÜKƏMMƏL '
          : '';
      const popupColor = scoreRes.perfectBonus > 0 || scoreRes.usedOvercharge ? '#ffb703' : '#00f5d4';
      world.spawnFloatingScorePopup(impactPos, `${popupPrefix}+${scoreRes.gained}`, popupColor);

      if (scoreRes.rankUpName) {
        showRankBanner(scoreRes.rankUpName);
      }

      const mult = Math.max(gamifMult, scoreRes.mult);
      missionBestCombo = Math.max(missionBestCombo, scoreRes.mult);
      missionBonusXP += gainedXP;
      score = scoreRes.totalScore;
      flashHitmarker();

      const multTag = scoreRes.mult > 1 ? ` [${scoreRes.mult}x KOMBO]` : '';
      const bannerTitle =
        outcome.role === 'side'
          ? `${targetObj.name?.toUpperCase() || 'YAN DÜŞMƏN'} MƏHV EDİLDİ!`
          : 'HEADSHOT · DƏQİQ HESABLAMA!';
      showKillBanner(bannerTitle, `+${scoreRes.gained} XAL${multTag}`);

      if (outcome.unlockedPrimaryShield) {
        audio.playRankUp();
        showToast('QALXAN SÖNDÜ!');
      } else if (scoreRes.speedBonus > 0 && scoreRes.perfectBonus > 0) {
        showToast(`MÜKƏMMƏL + SÜRƏT! +${scoreRes.gained} XAL`);
      } else if (scoreRes.perfectBonus > 0) {
        showToast(`MÜKƏMMƏL DƏQİQLİK! +${scoreRes.gained} XAL`);
      } else if (scoreRes.speedBonus > 0) {
        showToast(`SÜRƏT BONUSU! +${scoreRes.gained} XAL`);
      }

      missionManager.updateProceduralHUD({
        missionData: missionManager.currentMissionData,
        progress: world.getProceduralProgress(),
        activeTarget: world.getSelectedTarget(),
      });
      arsenal.refreshUI();
      updateHUD();
    },
    onFinish: () => {
      bulletCamBanner.classList.add('hidden');
      playerAvatar?.setVisible(true);
      setAiming(false);
      resetLockOn();
      updateHUD();

      const procProg = world.getProceduralProgress();
      missionManager.updateProceduralHUD({
        missionData: missionManager.currentMissionData,
        progress: procProg,
        activeTarget: world.getSelectedTarget(),
      });

      if (procProg.missionComplete) {
        missionGenerationId += 1;
        if (missionManager.currentMissionData?.isBossMission) {
          audio.bossDefeated();
        } else {
          audio.missionComplete();
        }
        const pure = gamification.checkPureMathematicianBonus();
        if (pure.awarded) {
          const noHintRes = scoreManager.recordNoHintBonus();
          score = noHintRes.totalScore;
          missionBonusXP += pure.bonusXP;
          skillTracker.recordPureMathematician();
          if (noHintRes.rankUpName) showRankBanner(noHintRes.rankUpName);
          showToast(`İPUCUSUZ HƏLL! +${noHintRes.gained} XAL`);
          updateHUD();
        }
        suppressPauseMenu = true;
        ballisticCursorMode = true;
        gamification.hideHint();
        safeExitPointerLock();

        // Hədəf məhv edildikdən 1 saniyə sonra mərkəzdə yığcam Victory Overlay aç
        if (victoryTimerId) clearTimeout(victoryTimerId);
        victoryTimerId = setTimeout(() => {
          victoryTimerId = null;
          isVictoryOpen = true;
          const accPct =
            missionShotsFired > 0
              ? Math.min(100, Math.round((missionShotsHit / missionShotsFired) * 100))
              : 100;
          let starCount =
            accPct >= 90 && arsenal.hp >= 75 ? 3 : accPct >= 60 && arsenal.hp >= 40 ? 2 : 1;
          if (gamification.usedHintThisMission && starCount > 2) {
            starCount = 2; // Formula köməkçisi açılıbsa maksimum 2 ulduz
          }
          if (voStarsEl) voStarsEl.textContent = '★'.repeat(starCount) + '☆'.repeat(3 - starCount);
          if (voComboEl) voComboEl.textContent = `${missionBestCombo}x · +${missionBonusXP} XP`;
          if (voAccuracyEl) voAccuracyEl.textContent = `${accPct}%`;
          victoryOverlay?.classList.remove('hidden');
        }, 1000);
        return;
      }

      if (ammo === 0 && !isReloading) {
        reloadWeapon();
      }
    },
  });

  updateHUD();
}

// --- Triqonometrik Məsafə, Bucaq və Azimut Ölçən ---
function updateRangefinder() {
  raycaster.setFromCamera(centerNDC, camera);
  const hits = raycaster.intersectObjects(world.shootableMeshes, false);

  camera.getWorldDirection(_camDir);
  const azmDeg = ((Math.atan2(_camDir.x, -_camDir.z) * 180) / Math.PI + 360) % 360;
  scopeAzimuthEl.textContent = `Azimut: ${Math.round(azmDeg)}°`;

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

// --- Hadisə Dinləyiciləri (Minimalist Start, Victory, Game Over) ---
function advanceFromVictory() {
  if (!isVictoryOpen) return;
  isVictoryOpen = false;
  victoryOverlay?.classList.add('hidden');
  ballisticCursorMode = false;
  const nextLevel = (Number(missionManager.currentMission) || 1) + 1;
  const weakCat = skillTracker.getWeakestCategory()?.key || null;
  missionManager.prepareMission(nextLevel, _playerBasePos, weakCat);
  missionManager.startCurrentMission();
}

function retryFromGameOver() {
  if (!isGameOverOpen) return;
  isGameOverOpen = false;
  gameoverOverlay?.classList.add('hidden');
  ballisticCursorMode = false;
  const weakCat = skillTracker.getWeakestCategory()?.key || null;
  missionManager.prepareMission(missionManager.currentMission, _playerBasePos, weakCat);
  missionManager.startCurrentMission();
}

voNextBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  advanceFromVictory();
});

goRetryBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  retryFromGameOver();
});

startBtn.addEventListener('click', () => {
  audio.init();
  if (!missionStartedOnce) {
    missionStartedOnce = true;
    menuOverlay.classList.add('hidden');
    _playerBasePos.set(SPAWN_START.x, SPAWN_START.y - 0.35, SPAWN_START.z);
    const startLevel = 1;
    const weakCat = skillTracker.getWeakestCategory()?.key || null;
    missionManager.prepareMission(startLevel, _playerBasePos, weakCat);
    missionManager.startCurrentMission();
    return;
  }
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  safeLockPointer();
});

controls.addEventListener('lock', () => {
  ballisticCursorMode = false;
  arsenal.close(false);
  suppressPauseMenu = false;
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  if (!isAiming) {
    crosshair.classList.remove('hidden');
  }
  startBtn.textContent = 'DAVAM ET';
  updateHUD();
});

controls.addEventListener('unlock', () => {
  if (ballisticCursorMode || arsenal.isOpen || skillTracker.isOpen || isMapModalOpen) {
    Object.keys(keyStates).forEach((k) => {
      keyStates[k] = false;
    });
    return;
  }
  if (suppressPauseMenu || missionManager.isBriefingOpen) {
    suppressPauseMenu = false;
    setAiming(false);
    scopeOverlay.classList.add('hidden');
    crosshair.classList.add('hidden');
    hud.classList.add('hidden');
    Object.keys(keyStates).forEach((k) => {
      keyStates[k] = false;
    });
    return;
  }
  setAiming(false);
  scopeOverlay.classList.add('hidden');
  crosshair.classList.add('hidden');
  hud.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
  Object.keys(keyStates).forEach((k) => {
    keyStates[k] = false;
  });
});

document.addEventListener('keydown', (e) => {
  const typingInInput = document.activeElement === ballisticPanel.angleInputEl;
  if (!typingInInput) {
    keyStates[e.code] = true;
  }

  if (isVictoryOpen && e.code === 'Enter') {
    e.preventDefault();
    advanceFromVictory();
    return;
  }

  if (isGameOverOpen && e.code === 'Enter') {
    e.preventDefault();
    retryFromGameOver();
    return;
  }

  if (missionManager.isBriefingOpen && e.code === 'Enter') {
    missionManager.startCurrentMission();
    return;
  }

  // Input sahəsində yazılarkən WASD/hərəkət qısayollarını blokla (Tab/Enter istisna olmaqla)
  if (typingInInput) {
    if (e.code === 'Tab') {
      e.preventDefault();
      selectNextTarget();
    } else if (e.code === 'Escape') {
      ballisticPanel.angleInputEl.blur();
    }
    return;
  }

  // [Tab] Növbəti hədəfə (yan düşmənlər <-> əsas hədəf) sürətli keçid
  if (e.code === 'Tab' && !missionManager.isBriefingOpen && menuOverlay.classList.contains('hidden')) {
    e.preventDefault();
    selectNextTarget();
    return;
  }

  // [1, 2, 3] 3 Hazır Kamera Baxış Bucağı arasında hamar keçid
  if (!missionManager.isBriefingOpen && menuOverlay.classList.contains('hidden')) {
    const camMatch = e.code.match(/^(?:Digit|Numpad)([1-3])$/);
    if (camMatch) {
      const preset = Number(camMatch[1]);
      if (isAiming) setAiming(false);
      triggerCameraPreset(preset, true, true);
      return;
    }
    if (e.code === 'Escape') {
      gamification.hideHint();
    }
  }

  // Ballistik Hesablama Paneli açıqdırsa Enter (Təsdiqlə və Atəş Aç)
  if (ballisticPanel.isOpen) {
    if (e.code === 'Enter') {
      e.preventDefault();
      ballisticPanel.submitAnswerAndFire();
      return;
    }
  }

  if (e.code === 'KeyB' && !missionManager.isBriefingOpen && menuOverlay.classList.contains('hidden')) {
    if (arsenal.isOpen) {
      audio.modalClose();
      arsenal.close(true);
    } else {
      audio.modalOpen();
      ballisticCursorMode = true;
      arsenal.open();
      if (controls.isLocked) {
        safeExitPointerLock();
      }
    }
    return;
  }

  if (e.code === 'KeyM' && !missionManager.isBriefingOpen && menuOverlay.classList.contains('hidden')) {
    toggleMissionMap();
    if (!isMapModalOpen) safeLockPointer();
    return;
  }

  if (arsenal.isOpen || skillTracker.isOpen || isMapModalOpen) return;

  if (e.code === 'KeyH' && (controls.isLocked || ballisticCursorMode || isGameplayActive())) {
    gamification.toggleOrBuyHint(lockedTarget?.mathSpec?.mode || lockedTarget?.type || null);
    return;
  }

  if (!controls.isLocked && !isGameplayActive()) return;

  if (e.code === 'Space' && playerOnFloor) {
    playerVelocity.y = 11.4;
    playerOnFloor = false;
    audio.playJump();
  }

  if (e.code === 'KeyR') {
    resetCameraToTargetOrForward();
    if (ammo === 0) reloadWeapon();
  }

  if (e.code === 'KeyF') {
    reloadWeapon();
  }

  if (e.code === 'KeyE') {
    const next = !isAiming;
    scopeToggleActive = next;
    setAiming(next);
  }
});

document.addEventListener('keyup', (e) => {
  keyStates[e.code] = false;
});

  window.addEventListener('mousedown', (e) => {
  if (arsenal.isOpen || skillTracker.isOpen || isMapModalOpen) return;
  if (ballisticCursorMode && e.target === renderer.domElement && !isGameplayActive()) {
    safeLockPointer();
    return;
  }

  if (!controls.isLocked && !isGameplayActive()) return;
  if (e.button === 0) {
    if (controls.isLocked) {
      fireShot();
    } else if (e.target === renderer.domElement) {
      // 3D Səhnədə kliklə Aktiv Hədəf seçimi (Raycaster Click)
      const clickNdc = new THREE.Vector2(
        (e.clientX / window.innerWidth) * 2 - 1,
        -(e.clientY / window.innerHeight) * 2 + 1
      );
      raycaster.setFromCamera(clickNdc, camera);
      const clickHits = raycaster.intersectObjects(world.shootableMeshes, false);
      if (clickHits.length > 0 && clickHits[0].object.userData.targetRef?.alive) {
        selectActiveTarget(clickHits[0].object.userData.targetRef);
      }
    }
  } else if (e.button === 2) {
    rightMouseDownAt = performance.now();
    if (isAiming && scopeToggleActive) {
      rightWasCancel = true;
      scopeToggleActive = false;
      setAiming(false);
    } else {
      rightWasCancel = false;
      setAiming(true);
    }
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 2) {
    if (rightWasCancel) {
      rightWasCancel = false;
      return;
    }
    const heldMs = performance.now() - rightMouseDownAt;
    if (heldMs >= 220) {
      scopeToggleActive = false;
      setAiming(false);
    } else if ((controls.isLocked || isGameplayActive()) && !isReloading) {
      scopeToggleActive = true;
      setAiming(true);
    }
  }
});

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

window.addEventListener('resize', () => {
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  postFX.resize(width, height);
});

function updateTPSCameraAndAvatar(deltaTime, isMoving, isSprinting) {
  _playerBasePos.set(
    playerCapsule.start.x,
    playerCapsule.start.y - 0.35,
    playerCapsule.start.z
  );

  // Baş/Göz hündürlüyü (ADS tam 1-ci şəxs zoom nöqtəsi)
  _tpsPivot.copy(playerCapsule.end);

  const useTacticalOrbit = tacticalOverviewActive && !isAiming && adsFactor < 0.08;
  let avatarYaw = 0;

  if (useTacticalOrbit) {
    const activeTarget = world?.getSelectedTarget();
    if (camAutoLerpActive) {
      computeTacticalPreset(cameraPresetMode, _playerBasePos, activeTarget);
      const lerpAlpha = Math.min(1, deltaTime * 4.8);
      camOrbitPivot.lerp(camPresetTargetPivot, lerpAlpha);
      camOrbitAzimuth = lerpAngleRad(camOrbitAzimuth, camPresetTargetAzimuth, lerpAlpha);
      camOrbitPolar = THREE.MathUtils.lerp(camOrbitPolar, camPresetTargetPolar, lerpAlpha);
      camOrbitDist = THREE.MathUtils.lerp(camOrbitDist, camPresetTargetDist, lerpAlpha);
    }

    const sinP = Math.sin(camOrbitPolar);
    _camDesiredPos.set(
      camOrbitPivot.x + camOrbitDist * sinP * Math.sin(camOrbitAzimuth),
      camOrbitPivot.y + camOrbitDist * Math.cos(camOrbitPolar),
      camOrbitPivot.z + camOrbitDist * sinP * Math.cos(camOrbitAzimuth)
    );
    const groundY = world ? world.getTerrainHeight(_camDesiredPos.x, _camDesiredPos.z) : 0;
    if (_camDesiredPos.y < groundY + 1.8) {
      _camDesiredPos.y = groundY + 1.8;
    }

    const camAlpha = Math.min(1, deltaTime * 8.5);
    camera.position.lerp(_camDesiredPos, camAlpha);
    _camLookMat.lookAt(camera.position, camOrbitPivot, _camUnitUp);
    _camLookQuat.setFromRotationMatrix(_camLookMat);
    camera.quaternion.slerp(_camLookQuat, camAlpha);

    if (activeTarget && activeTarget.hitMesh) {
      activeTarget.hitMesh.getWorldPosition(_vizTargetPos);
      avatarYaw = Math.atan2(
        _playerBasePos.x - _vizTargetPos.x,
        _playerBasePos.z - _vizTargetPos.z
      );
    }
  } else {
    // PUBG sağ çiyin üstündən TPS kamera ofseti (+X sağa, +Y yuxarı, +Z arxaya)
    _tpsCamOffset.set(0.72, 0.32, 3.15).applyQuaternion(camera.quaternion);
    _tpsCamPos.copy(_tpsPivot).add(_tpsCamOffset);

    // Kamera divarların içinə girməsin deyə Raycast ilə məsafəni sıxışdır
    _tpsRayDir.subVectors(_tpsCamPos, _tpsPivot);
    const desiredDist = _tpsRayDir.length();
    if (desiredDist > 0.01) {
      _tpsRayDir.divideScalar(desiredDist);
      _tpsRaycaster.set(_tpsPivot, _tpsRayDir);
      _tpsRaycaster.far = desiredDist;
      const wallHits = _tpsRaycaster.intersectObjects(world.collisionGroup.children, true);
      if (wallHits.length > 0 && wallHits[0].distance < desiredDist) {
        const clampedDist = Math.max(0.55, wallHits[0].distance - 0.25);
        _tpsCamPos.copy(_tpsPivot).addScaledVector(_tpsRayDir, clampedDist);
      }
    }

    // Adi TPS -> 8x Dürbün (1-ci şəxs göz mövqeyi) hamar keçid
    camera.position.lerpVectors(_tpsCamPos, _tpsPivot, adsFactor);
    _camEuler.setFromQuaternion(camera.quaternion, 'YXZ');
    avatarYaw = _camEuler.y;
  }

  if (playerAvatar) {
    playerAvatar.update(deltaTime, {
      footPos: _playerBasePos,
      cameraYaw: avatarYaw,
      isMoving,
      isSprinting,
      adsFactor,
      elevationDeg: ballisticPanel.solvedCorrectly ? rifle.targetElevationDeg : 0,
    });
  }
}

// --- Əsas Oyun Dövrü ---
const clock = new THREE.Clock();
let _frameErrorReported = false;

function animate() {
  requestAnimationFrame(animate);
  try {
    animateFrame();
  } catch (err) {
    // Bir kadrda gözlənilməz xəta oyunu dondurmasın; yalnız bir dəfə xəbərdarlıq ver
    if (!_frameErrorReported) {
      _frameErrorReported = true;
      console.warn('[TrigSniper] Kadr xətası ötürüldü:', err);
    }
    try {
      renderer.render(scene, camera);
    } catch {
      /* render də uğursuz olarsa növbəti kadrda yenidən cəhd */
    }
  }
}

function animateFrame() {
  const deltaTime = Math.min(0.05, clock.getDelta());
  if (!assetsReady || !world || !worldOctree || !bulletSystem) {
    skyDome.position.set(camera.position.x, 0, camera.position.z);
    postFX.render(deltaTime);
    return;
  }

  if (!menuOverlay.classList.contains('hidden')) {
    worldElapsedTime += deltaTime;
    const bgAngle = performance.now() * 0.00016;
    camera.position.set(
      Math.sin(bgAngle) * 34,
      11.5 + Math.sin(bgAngle * 1.35) * 1.8,
      -12 + Math.cos(bgAngle) * 34
    );
    camera.lookAt(0, 3.2, -18);
    updateDynamicSun(worldElapsedTime);
    world.update(deltaTime, worldElapsedTime, _playerBasePos);
    skyDome.position.set(camera.position.x, 0, camera.position.z);
    postFX.render(deltaTime);
    return;
  }

  const inBulletCam = bulletSystem.isBulletCamActive();
  gamification.update(deltaTime);
  arsenal.update(deltaTime);

  if (killBannerTimer > 0) {
    killBannerTimer -= deltaTime;
    if (killBannerTimer <= 0 && killBanner) {
      killBanner.classList.add('hidden');
    }
  }

  const activeInGame = controls.isLocked || isGameplayActive();

  if (arsenal.hp <= 45 && arsenal.hp > 0 && activeInGame && !inBulletCam) {
    heartbeatTimer -= deltaTime;
    if (heartbeatTimer <= 0) {
      heartbeatTimer = 0.95;
      audio.playHeartbeat(0.95);
    }
  } else {
    heartbeatTimer = 0;
  }

  const bossTimedOut = missionManager.tickTimer(
    deltaTime,
    !activeInGame || inBulletCam || arsenal.isOpen
  );
  if (bossTimedOut) {
    audio.playWarningBuzzer();
    suppressPauseMenu = true;
    safeExitPointerLock();
    missionManager.showBriefing(missionManager.currentMission, 'timeout', _playerBasePos);
  }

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

  if (inBulletCam) {
    // Bullet Cam zamanı dünya yavaşladılmış (Hit-Stop anında isə 0.5s tam donmuş) rejimdə olur
    const isHitStop = bulletSystem.bulletCam.phase === 'hitstop';
    const camWorldDelta = isHitStop ? 0 : deltaTime * 0.22;
    worldElapsedTime += camWorldDelta;
    updateDynamicSun(worldElapsedTime);
    world.update(camWorldDelta, worldElapsedTime, _playerBasePos);
    bulletSystem.update(deltaTime, camera);
    skyDome.position.set(camera.position.x, 0, camera.position.z);
    postFX.render(deltaTime);
  } else {
    // ADS (8x / 15x Dürbün) hamar keçidi və Slow-Motion zaman miqyası
    const playingNow = controls.isLocked || isGameplayActive();
    const isPlayingActive = playingNow || ballisticCursorMode;
    const targetAds = isAiming && isPlayingActive && !isReloading ? 1 : 0;
    adsFactor = THREE.MathUtils.lerp(adsFactor, targetAds, Math.min(1, deltaTime * 12));

    timeScale = THREE.MathUtils.lerp(1.0, 0.28, adsFactor);
    const worldDelta = deltaTime * timeScale;
    worldElapsedTime += worldDelta;
    const playerDelta = deltaTime * THREE.MathUtils.lerp(1.0, 0.48, adsFactor);

    // Kamera geri təpməsinin yumşaq tətbiqi
    if (recoilKickAngle > 0.0005) {
      const step = recoilKickAngle * Math.min(1, deltaTime * 16);
      camera.rotation.x = Math.min(Math.PI / 2 - 0.05, camera.rotation.x + step);
      recoilKickAngle -= step;
    }

    let isMoving = false;
    let isSprinting = false;
    const scopeActive = isPlayingActive && adsFactor > 0.72;

    if (playingNow) {
      const moveState = handleMovementInput(playerDelta);
      isMoving = moveState.moving;
      isSprinting = moveState.isSprinting;

      for (let i = 0; i < STEPS_PER_FRAME; i++) {
        updatePlayerPhysics(playerDelta / STEPS_PER_FRAME);
      }

      const horizontalSpeed = Math.hypot(playerVelocity.x, playerVelocity.z);
      if (playerOnFloor && horizontalSpeed > 2.2) {
        audio.playFootstep(isSprinting);
      }
      audio.setWindIntensity(
        Math.min(1, horizontalSpeed / 12),
        windInfo.active ? Math.min(1, windInfo.speed / 15) : 0
      );

      updateRangefinder();
      updateLockOn(deltaTime, scopeActive);

      scopeOverlay.classList.toggle('hidden', !scopeActive);
      crosshair.classList.toggle('hidden', scopeActive);
    } else if (ballisticCursorMode) {
      scopeOverlay.classList.toggle('hidden', !scopeActive);
      crosshair.classList.toggle('hidden', scopeActive);
    } else if (!hud.classList.contains('hidden')) {
      updateRangefinder();
    }

    const weaponSpec = arsenal.getActiveWeaponSpec();
    const thermalOn = scopeActive && weaponSpec.thermal;
    scopeOverlay.classList.toggle('scope-thermal', thermalOn);
    if (world.thermalActive !== thermalOn) {
      world.setThermalVision(thermalOn);
    }

    const targetFov = THREE.MathUtils.lerp(NORMAL_FOV, weaponSpec.scopeFov, adsFactor);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    // 8x / 15x Dürbün zoom zamanı siçan həssaslığını azalt
    controls.pointerSpeed = THREE.MathUtils.lerp(1.0, weaponSpec.thermal ? 0.16 : 0.24, adsFactor);

    rifle.update(deltaTime, {
      isAiming,
      isMoving,
      isSprinting,
      onFloor: playerOnFloor,
      adsFactor,
    });

    updateTPSCameraAndAvatar(deltaTime, isMoving, isSprinting);

    if (camShakeTimer > 0) {
      camShakeTimer = Math.max(0, camShakeTimer - deltaTime);
      const s = camShakeAmp * (camShakeTimer / 0.4);
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s;
      camera.position.z += (Math.random() - 0.5) * s;
    }

    updateDynamicSun(worldElapsedTime);
    const aiStatus = world.update(
      worldDelta,
      worldElapsedTime,
      _playerBasePos,
      playingNow || ballisticCursorMode ? playerCapsule.end : null,
      null
    );

    if (aiAlertBanner) {
      aiAlertBanner.classList.add('hidden');
    }

    bulletSystem.update(deltaTime, camera);
    ballisticPanel.update(deltaTime);

    // 3D Düzbucaqlı Üçbucaq və Aşağı Mərkəz Cavab Kapsulu (Aktiv Hədəf üçün həmişə hazır)
    const activeVizTarget = lockedTarget || candidateTarget || world.getSelectedTarget();
    let activeOrbitPos = null;
    if (isPlayingActive && activeVizTarget && activeVizTarget.alive) {
      activeVizTarget.hitMesh.getWorldPosition(_vizTargetPos);
      if (!ballisticPanel.isOpen || ballisticPanel.currentTargetId !== activeVizTarget.id) {
        const horizDist = Math.hypot(_vizTargetPos.x - _playerBasePos.x, _vizTargetPos.z - _playerBasePos.z);
        const heightDiff = _vizTargetPos.y - _playerBasePos.y;
        const absHeight = Math.abs(heightDiff);
        const hypDist = _playerBasePos.distanceTo(_vizTargetPos);
        const angleDeg = (Math.atan2(heightDiff, Math.max(0.001, horizDist)) * 180) / Math.PI;
        const weaponSpec2 = arsenal.getActiveWeaponSpec();
        ballisticPanel.openForTarget(activeVizTarget.id, {
          horizDist,
          absHeight,
          hypDist,
          angleDeg,
          targetType: activeVizTarget.type,
          missionNumber: missionManager.currentMission,
          fixedAngleDeg: activeVizTarget.fixedAngleDeg ?? null,
          windInfo,
          laserRangefinder: weaponSpec2.laserRangefinder,
          trigMode: activeVizTarget.trigMode || null,
          mathSpec: activeVizTarget.mathSpec || null,
        });
      }
      if (
        activeVizTarget.type === 'orbit' ||
        activeVizTarget.type === 'bossGen' ||
        activeVizTarget.kind === 'orbit' ||
        activeVizTarget.kind === 'drone' ||
        activeVizTarget.mathSpec?.mode === 'radian'
      ) {
        activeOrbitPos = _vizTargetPos;
      }
      trigVisualizer.update({
        camera,
        playerBasePos: _playerBasePos,
        targetWorldPos: _vizTargetPos,
        lockProgress: scopeActive ? lockProgress : 0.65,
        isLocked: Boolean(lockedTarget),
        elapsedTime: performance.now() * 0.001,
        previewAngleDeg: ballisticPanel.isOpen ? ballisticPanel.previewAngleDeg : null,
        hideTrueAngle:
          ballisticPanel.isOpen &&
          !ballisticPanel.solvedCorrectly &&
          (ballisticPanel.currentMode === 'angle' || ballisticPanel.currentMode === 'side'),
        displayX: activeVizTarget.mathSpec?.x ?? null,
        displayY: activeVizTarget.mathSpec?.y ?? null,
      });
    } else {
      trigVisualizer.hide();
      if (ballisticPanel.isOpen) ballisticPanel.close();
    }

    // Vahid Çevrə radarı yalnız radian/külək aktiv olan missiyalarda görünsün ki, Təməl Missiya 1-3 təmiz qalsın
    unitCircleRadar.group.visible = Boolean(activeOrbitPos || windInfo.active);
    if (unitCircleRadar.group.visible) {
      unitCircleRadar.update(_playerBasePos, activeOrbitPos, worldElapsedTime, windInfo);
    }
    _camEuler.setFromQuaternion(camera.quaternion, 'YXZ');
    miniMap.update({
      playerPos: _playerBasePos,
      cameraYaw: _camEuler.y,
      world,
      missionNumber: missionManager.currentMission,
      windInfo,
      elapsedTime: worldElapsedTime,
    });
    if (isMapModalOpen) {
      bigMiniMap.update({
        playerPos: _playerBasePos,
        cameraYaw: _camEuler.y,
        world,
        missionNumber: missionManager.currentMission,
        windInfo,
        elapsedTime: worldElapsedTime,
      });
    }
    skyDome.position.set(camera.position.x, 0, camera.position.z);

    postFX.render(deltaTime);
  }

  // FPS yeniləməsi
  fpsFrames += 1;
  const now = performance.now();
  if (now - fpsLastTime >= 500) {
    const fps = Math.round((fpsFrames * 1000) / Math.max(1, now - fpsLastTime));
    if (hudFps) hudFps.textContent = String(fps);
    const prog = world.getMissionProgress(missionManager.currentMission);
    if (hudTargets) hudTargets.textContent = `${prog.remaining} / ${prog.total}`;
    fpsFrames = 0;
    fpsLastTime = now;
  }
}

async function initGameAssets() {
  let assets = null;
  try {
    assets = await loadGameAssets(renderer);
  } catch {
    assets = null;
  }

  try {
    if (assets?.envMap) {
      scene.environment = assets.envMap;
      scene.environmentIntensity = 0.72;
      // Kosmik bənövşəyi-göy SkyDome səmanı saxla, HDRI əksetmələrini isə aktiv tut
      skyDome.visible = true;
    }

    world = new World(scene, assets);
    worldOctree = new Octree();
    worldOctree.fromGraphNode(world.collisionGroup);

    bulletSystem = new BulletSystem(scene, world, audio);

    if (assets?.soldierGLTF) {
      rifle.tpsMounted = true;
      playerAvatar = new PlayerAvatar(scene, assets.soldierGLTF, rifle);
    } else {
      camera.add(rifle.root);
    }
  } catch {
    if (!world) {
      world = new World(scene, null);
    }
    if (!worldOctree) {
      worldOctree = new Octree();
      worldOctree.fromGraphNode(world.collisionGroup);
    }
    if (!bulletSystem) {
      bulletSystem = new BulletSystem(scene, world, audio);
    }
    camera.add(rifle.root);
  }

  assetsReady = true;
  if (startBtn) {
    startBtn.disabled = false;
    startBtn.textContent = 'OYUNA BAŞLA';
  }
  updateHUD();
}

initGameAssets();
animate();
