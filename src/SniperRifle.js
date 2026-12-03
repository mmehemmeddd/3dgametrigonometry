import * as THREE from 'three';

/**
 * Three.js həndəsi fiqurlarından (Box, Cylinder, Sphere, Torus) yığılmış
 * detallı 3D taktiki Snayper tüfəngi modeli və prosedur animasiyaları.
 */
export class SniperRifle {
  constructor() {
    this.root = new THREE.Group();
    this.rifleGroup = new THREE.Group();
    this.boltGroup = new THREE.Group();
    this.muzzleAnchor = new THREE.Object3D();

    this.hipPosition = new THREE.Vector3(0.24, -0.23, -0.46);
    this.adsPosition = new THREE.Vector3(0.0, -0.145, -0.32);

    this.recoilZ = 0;
    this.recoilPitch = 0;
    this.boltAnimTime = -1;
    this.reloadAnimTime = -1;
    this.muzzleFlashTimer = 0;
    this.walkPhase = 0;
    this.breathPhase = 0;
    this.targetElevationDeg = 0;
    this.currentElevationDeg = 0;
    this.tpsMounted = false;
    this._targetPos = new THREE.Vector3();

    this._buildModel();
    this.root.add(this.rifleGroup);
    this.rifleGroup.position.copy(this.hipPosition);
  }

  _buildModel() {
    const gunMetal = new THREE.MeshStandardMaterial({
      color: 0x22262b,
      metalness: 0.85,
      roughness: 0.32,
    });
    const darkPolymer = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      metalness: 0.2,
      roughness: 0.78,
    });
    const tacticalOlive = new THREE.MeshStandardMaterial({
      color: 0x3b4438,
      metalness: 0.35,
      roughness: 0.62,
    });
    const chromeSteel = new THREE.MeshStandardMaterial({
      color: 0xb6bec7,
      metalness: 0.92,
      roughness: 0.18,
    });
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0x104f55,
      emissive: 0x09353c,
      emissiveIntensity: 0.7,
      metalness: 0.9,
      roughness: 0.08,
    });

    // 1. Əsas gövdə (Receiver)
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.09, 0.44), gunMetal);
    receiver.position.set(0, 0, -0.02);
    this.rifleGroup.add(receiver);

    // Yan qoruyucu çərçivə (Chassis)
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.055, 0.56), tacticalOlive);
    chassis.position.set(0, -0.032, -0.08);
    this.rifleGroup.add(chassis);

    // 2. Uzun lülə (Heavy Fluted Barrel)
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.019, 0.72, 16), gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.014, -0.58);
    this.rifleGroup.add(barrel);

    // Lülə üzərində taktiki örtük (Handguard)
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.064, 0.36), tacticalOlive);
    handguard.position.set(0, 0.008, -0.38);
    this.rifleGroup.add(handguard);

    // Soyutma dəlikləri (Handguard vents)
    for (let i = 0; i < 4; i++) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.014, 0.038), darkPolymer);
      vent.position.set(0, 0.012, -0.26 - i * 0.072);
      this.rifleGroup.add(vent);
    }

    // 3. Ağız əyləci (Muzzle Brake)
    const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.034, 0.085), gunMetal);
    muzzleBrake.position.set(0, 0.014, -0.96);
    this.rifleGroup.add(muzzleBrake);

    for (let i = -1; i <= 1; i += 2) {
      const baffle = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.018, 0.014), darkPolymer);
      baffle.position.set(0, 0.014, -0.945 + i * 0.02);
      this.rifleGroup.add(baffle);
    }

    // Lülə ucu mövqeyi (Mərmi və alov üçün)
    this.muzzleAnchor.position.set(0, 0.014, -1.01);
    this.rifleGroup.add(this.muzzleAnchor);

    // Alov (Muzzle flash) + işıq
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffc66b,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.muzzleFlashMesh = new THREE.Group();
    const cone1 = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 6), flashMat);
    cone1.rotation.x = -Math.PI / 2;
    cone1.position.z = -0.11;
    const cone2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), flashMat);
    cone2.scale.set(1.5, 1.5, 0.5);
    this.muzzleFlashMesh.add(cone1, cone2);
    this.muzzleFlashMesh.visible = false;
    this.muzzleAnchor.add(this.muzzleFlashMesh);

    this.muzzleLight = new THREE.PointLight(0xffaa44, 0, 7);
    this.muzzleAnchor.add(this.muzzleLight);

    // 4. Picatinny üst relsi (Top rail)
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.016, 0.34), gunMetal);
    rail.position.set(0, 0.052, -0.05);
    this.rifleGroup.add(rail);

    for (let i = 0; i < 12; i++) {
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.008, 0.012), darkPolymer);
      notch.position.set(0, 0.06, 0.1 - i * 0.026);
      this.rifleGroup.add(notch);
    }

    // 5. Optik Nişangah (Telescopic Scope)
    const scopeGroup = new THREE.Group();
    scopeGroup.position.set(0, 0.102, -0.04);

    // Halqa dayaqlar (Scope rings)
    [-0.075, 0.065].forEach((z) => {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.024, 16), gunMetal);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0, z);
      const mountBase = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.038, 0.026), gunMetal);
      mountBase.position.set(0, -0.026, z);
      scopeGroup.add(ring, mountBase);
    });

    // Nişangah borusu
    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.32, 20), gunMetal);
    scopeTube.rotation.x = Math.PI / 2;
    scopeGroup.add(scopeTube);

    // Ön geniş obyektiv hissəsi (Objective bell)
    const objBell = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.022, 0.095, 20), gunMetal);
    objBell.rotation.x = Math.PI / 2;
    objBell.position.z = -0.19;
    scopeGroup.add(objBell);

    const frontLens = new THREE.Mesh(new THREE.CircleGeometry(0.028, 20), lensMat);
    frontLens.rotation.y = Math.PI;
    frontLens.position.z = -0.238;
    scopeGroup.add(frontLens);

    // Arxa okulyar hissəsi (Ocular bell)
    const ocBell = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.08, 20), gunMetal);
    ocBell.rotation.x = Math.PI / 2;
    ocBell.position.z = 0.18;
    scopeGroup.add(ocBell);

    const rearLens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 20), lensMat);
    rearLens.position.z = 0.221;
    scopeGroup.add(rearLens);

    // Tənzimləmə barabanları (Elevation & Windage turrets)
    const topTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.022, 12), darkPolymer);
    topTurret.position.set(0, 0.028, -0.01);
    const sideTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.022, 12), darkPolymer);
    sideTurret.rotation.z = Math.PI / 2;
    sideTurret.position.set(0.028, 0, -0.01);
    scopeGroup.add(topTurret, sideTurret);

    this.rifleGroup.add(scopeGroup);

    // 6. Çaxmaq mexanizmi (Bolt Action)
    this.boltGroup.position.set(0.03, 0.018, 0.04);
    const boltBody = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 12), chromeSteel);
    boltBody.rotation.x = Math.PI / 2;
    boltBody.position.set(-0.02, 0, 0);
    const boltHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.048, 8), chromeSteel);
    boltHandle.rotation.z = -Math.PI / 3;
    boltHandle.position.set(0.018, -0.012, 0.02);
    const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 12), darkPolymer);
    boltKnob.position.set(0.038, -0.024, 0.02);
    this.boltGroup.add(boltBody, boltHandle, boltKnob);
    this.rifleGroup.add(this.boltGroup);

    // 7. Çıxarıla bilən daraq (Magazine)
    this.magazine = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.115, 0.095), darkPolymer);
    this.magazine.position.set(0, -0.105, -0.075);
    this.magazine.rotation.x = 0.08;
    this.rifleGroup.add(this.magazine);

    // 8. Tətik qoruyucusu, tətik və tapança tutacağı (Pistol Grip & Trigger)
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.125, 0.056), darkPolymer);
    grip.position.set(0, -0.098, 0.13);
    grip.rotation.x = -0.32;
    this.rifleGroup.add(grip);

    const triggerGuard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 8, 16, Math.PI), gunMetal);
    triggerGuard.rotation.y = Math.PI / 2;
    triggerGuard.rotation.z = Math.PI;
    triggerGuard.position.set(0, -0.052, 0.068);
    this.rifleGroup.add(triggerGuard);

    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.025, 0.008), chromeSteel);
    trigger.position.set(0, -0.056, 0.072);
    trigger.rotation.x = 0.25;
    this.rifleGroup.add(trigger);

    // 9. Qundaq və yanaq dayağı (Stock & Cheek Rest)
    const stockBeam = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.042, 0.28), tacticalOlive);
    stockBeam.position.set(0, -0.01, 0.31);
    this.rifleGroup.add(stockBeam);

    const cheekRest = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.034, 0.14), darkPolymer);
    cheekRest.position.set(0, 0.028, 0.29);
    this.rifleGroup.add(cheekRest);

    const buttPad = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.032), darkPolymer);
    buttPad.position.set(0, -0.038, 0.455);
    this.rifleGroup.add(buttPad);

    const lowerStrut = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 0.24), gunMetal);
    lowerStrut.position.set(0, -0.078, 0.32);
    lowerStrut.rotation.x = -0.14;
    this.rifleGroup.add(lowerStrut);

    // 10. Qatlanmış ikiayaq dayaq (Folded Bipod)
    [-0.034, 0.034].forEach((x) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.22, 8), gunMetal);
      leg.rotation.x = Math.PI / 2;
      leg.position.set(x, -0.045, -0.49);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.024, 10), darkPolymer);
      foot.rotation.x = Math.PI / 2;
      foot.position.set(x, -0.045, -0.605);
      this.rifleGroup.add(leg, foot);
    });
  }

  /**
   * Atəş açıldıqda geri təpmə, alov və çaxmaq animasiyasını işə salır.
   */
  triggerShot() {
    this.recoilZ = 0.095;
    this.recoilPitch = 0.11;
    this.muzzleFlashTimer = 0.055;
    this.boltAnimTime = 0;

    this.muzzleFlashMesh.visible = true;
    this.muzzleFlashMesh.rotation.z = Math.random() * Math.PI * 2;
    this.muzzleLight.intensity = 6;
  }

  triggerReload() {
    this.reloadAnimTime = 0;
  }

  /**
   * Ballistik hesablama panelindən seçilən yüksəliş bucağını (°) təyin edir.
   */
  setElevationAngle(deg) {
    this.targetElevationDeg = THREE.MathUtils.clamp(deg, -35, 75);
  }

  getMuzzleWorldPosition(target = new THREE.Vector3()) {
    return this.muzzleAnchor.getWorldPosition(target);
  }

  /**
   * Hər kadrda silahın ADS (zoom), addım yırğalanması, nəfəs və geri təpməsini yeniləyir.
   */
  update(delta, { isAiming, isMoving, isSprinting, onFloor, adsFactor }) {
    this.breathPhase += delta * (isAiming ? 1.4 : 2.1);

    if (isMoving && onFloor) {
      this.walkPhase += delta * (isSprinting ? 13.5 : 8.5);
    }

    // Muzzle flash sönməsi
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= delta;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleFlashMesh.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    // Geri təpmənin bərpası (damping)
    this.recoilZ = THREE.MathUtils.lerp(this.recoilZ, 0, Math.min(1, delta * 11));
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, Math.min(1, delta * 10));

    // Çaxmaq (Bolt-action) animasiyası
    let boltOffsetZ = 0;
    let boltRotZ = 0;
    if (this.boltAnimTime >= 0) {
      this.boltAnimTime += delta;
      const t = this.boltAnimTime;
      if (t > 0.34 && t < 0.72) {
        const p = (t - 0.34) / 0.38;
        const tri = p < 0.5 ? p * 2 : (1 - p) * 2;
        boltOffsetZ = tri * 0.085;
        boltRotZ = tri * 0.85;
      } else if (t >= 0.72) {
        this.boltAnimTime = -1;
      }
    }
    this.boltGroup.position.z = 0.04 + boltOffsetZ;
    this.boltGroup.rotation.z = boltRotZ;

    // Yeniləmə (Reload) əyilmə animasiyası
    let reloadDipY = 0;
    let reloadRoll = 0;
    if (this.reloadAnimTime >= 0) {
      this.reloadAnimTime += delta;
      const dur = 1.05;
      if (this.reloadAnimTime < dur) {
        const wave = Math.sin((this.reloadAnimTime / dur) * Math.PI);
        reloadDipY = -wave * 0.14;
        reloadRoll = wave * 0.45;
      } else {
        this.reloadAnimTime = -1;
      }
    }

    // Hədəf mövqeyi: Hip-fire -> ADS arası keçid (TPS rejimində PlayerAvatar silahı özü idarə edir)
    this.currentElevationDeg = THREE.MathUtils.lerp(
      this.currentElevationDeg,
      this.targetElevationDeg,
      Math.min(1, delta * 9)
    );

    if (this.tpsMounted) {
      this.rifleGroup.visible = adsFactor < 0.85;
      return;
    }

    this._targetPos.lerpVectors(
      this.hipPosition,
      this.adsPosition,
      adsFactor
    );

    const bobScale = (isMoving && onFloor ? 1 : 0) * (1 - adsFactor * 0.82);
    const walkBobX = Math.cos(this.walkPhase * 0.5) * 0.012 * bobScale;
    const walkBobY = Math.abs(Math.sin(this.walkPhase)) * 0.014 * bobScale;

    const breathX = Math.sin(this.breathPhase * 0.7) * 0.002 * (1 - adsFactor * 0.6);
    const breathY = Math.cos(this.breathPhase) * 0.0025 * (1 - adsFactor * 0.6);

    this.rifleGroup.position.set(
      this._targetPos.x + walkBobX + breathX,
      this._targetPos.y + walkBobY + breathY + reloadDipY,
      this._targetPos.z + this.recoilZ
    );

    const ballisticPitchRad = THREE.MathUtils.degToRad(this.currentElevationDeg);

    this.rifleGroup.rotation.set(
      this.recoilPitch + Math.sin(this.breathPhase) * 0.004 + ballisticPitchRad * 0.65,
      0,
      reloadRoll
    );

    // Tam zoom zamanı silahı gizlədib 2D optik nişangah pəncərəsini göstərmək üçün
    this.rifleGroup.visible = adsFactor < 0.85;
  }
}
