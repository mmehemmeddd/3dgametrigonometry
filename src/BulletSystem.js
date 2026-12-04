import * as THREE from 'three';

/**
 * 3D Fırlanan Güllə, Bullet Cam (yavaşladılmış kamera izləməsi)
 * və səhv ballistik bucaq üçün parabolik yayınma trayektoriyası.
 */
export class BulletSystem {
  constructor(scene, world, audio) {
    this.scene = scene;
    this.world = world;
    this.audio = audio;

    this.bulletCam = {
      active: false,
      phase: 'idle', // 'flying' | 'hitstop' | 'impact' | 'returning'
      progress: 0,
      duration: 1.2,
      hitstopTimer: 0,
      impactTimer: 0,
      returnTimer: 0,
      shakeIntensity: 0,
      startPos: new THREE.Vector3(),
      targetObj: null,
      targetPos: new THREE.Vector3(),
      savedCamPos: new THREE.Vector3(),
      savedCamQuat: new THREE.Quaternion(),
      savedFov: 75,
      onHitStopStart: null,
      onImpact: null,
      onFinish: null,
    };

    this.missCam = {
      active: false,
      phase: 'idle', // 'hold' | 'returning'
      holdTimer: 0,
      returnTimer: 0,
      impactPos: new THREE.Vector3(),
      targetWorldPos: new THREE.Vector3(),
      savedCamPos: new THREE.Vector3(),
      savedCamQuat: new THREE.Quaternion(),
      savedFov: 75,
      onFinish: null,
    };

    this.missedBullets = [];
    this.trailSegments = [];

    this._createBulletCamActor();
    this._tmpPrev = new THREE.Vector3();
    this._tmpNext = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3(0, 1, 0);
    this._tmpDesiredCam = new THREE.Vector3();
    this._tmpLookMat = new THREE.Matrix4();
    this._tmpLookQuat = new THREE.Quaternion();
  }

  /**
   * İki nöqtə arasındakı istiqamət və sağ vektorları sıfır-uzunluq xətasından qoruyaraq hesablayır.
   */
  _setSafeDirRight(fromPos, toPos, fallbackDir = null) {
    this._tmpDir.subVectors(toPos, fromPos);
    if (this._tmpDir.lengthSq() > 1e-6) {
      this._tmpDir.normalize();
    } else if (fallbackDir && fallbackDir.lengthSq() > 1e-6) {
      this._tmpDir.copy(fallbackDir).normalize();
    } else {
      this._tmpDir.set(0, 0, -1);
    }
    this._tmpRight.crossVectors(this._tmpDir, this._tmpUp);
    if (this._tmpRight.lengthSq() > 1e-6) {
      this._tmpRight.normalize();
    } else {
      this._tmpRight.set(1, 0, 0);
    }
  }

  _createBulletModel() {
    const root = new THREE.Group();
    const spinGroup = new THREE.Group();

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      metalness: 0.9,
      roughness: 0.2,
    });
    const copperMat = new THREE.MeshStandardMaterial({
      color: 0xc85a28,
      metalness: 0.85,
      roughness: 0.25,
    });
    const glowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffaa33).multiplyScalar(2.5),
      toneMapped: false,
    });

    // Güllə gövdəsi (+Z istiqamətində lookAt uyğunluğu üçün)
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 14), brassMat);
    body.rotation.x = Math.PI / 2;

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 14), copperMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.19;

    // Yivli izləyici quyruq (fırlanmanın aydın görünməsi üçün yan qanadcıqlar)
    const finMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffdd77).multiplyScalar(1.8),
      toneMapped: false,
    });
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.08), finMat);
    fin.position.z = -0.06;

    const tailGlow = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), glowMat);
    tailGlow.position.z = -0.12;

    spinGroup.add(body, tip, fin, tailGlow);
    root.add(spinGroup);

    const light = new THREE.PointLight(0xff9933, 4.5, 8);
    root.add(light);

    return { root, spinGroup };
  }

  _createBulletCamActor() {
    const { root, spinGroup } = this._createBulletModel();
    root.visible = false;
    this.scene.add(root);
    this.camBulletRoot = root;
    this.camBulletSpin = spinGroup;

    // Bullet Cam Motion Trail (parlayan güllə izi)
    this.trailMaxPoints = 28;
    this.camTrailPositions = [];
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(this.trailMaxPoints * 3), 3)
    );
    const trailMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xffb84d).multiplyScalar(2.2),
      transparent: true,
      opacity: 0.9,
      toneMapped: false,
    });
    this.camTrailLine = new THREE.Line(trailGeo, trailMat);
    this.camTrailLine.frustumCulled = false;
    this.camTrailLine.visible = false;
    this.scene.add(this.camTrailLine);
  }

  _disposeObject(obj) {
    this.scene.remove(obj);
    obj.traverse((child) => {
      if (child.isMesh || child.isLine) {
        child.geometry?.dispose?.();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m?.dispose?.());
        } else {
          child.material?.dispose?.();
        }
      }
    });
  }

  _spawnTrailSegment(pStart, pEnd, colorHex = 0x00f5d4, radius = 0.042, life = 0.95) {
    const dist = pStart.distanceTo(pEnd);
    if (dist < 0.08) return;

    const geo = new THREE.CylinderGeometry(radius, radius * 0.45, dist, 8, 1, true);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pStart).lerp(pEnd, 0.5);
    mesh.lookAt(pEnd);
    this.scene.add(mesh);

    const cappedLife = Math.min(1.45, life);
    this.trailSegments.push({ mesh, life: cappedLife, maxLife: cappedLife });
  }

  _pushTrailPoint(trailPositions, trailLine, pos, colorHex = 0x00f5d4) {
    const prev = trailPositions.length > 0 ? trailPositions[trailPositions.length - 1] : null;
    if (prev && prev.distanceToSquared(pos) > 0.02) {
      this._spawnTrailSegment(prev, pos, colorHex, 0.048, 0.9);
    }

    trailPositions.push(pos.clone());
    if (trailPositions.length > this.trailMaxPoints) {
      trailPositions.shift();
    }
    const attr = trailLine.geometry.attributes.position;
    const last = trailPositions[trailPositions.length - 1];
    for (let i = 0; i < this.trailMaxPoints; i++) {
      const p = i < trailPositions.length ? trailPositions[i] : last;
      attr.setXYZ(i, p.x, p.y, p.z);
    }
    attr.needsUpdate = true;
    trailLine.geometry.setDrawRange(0, Math.min(trailPositions.length, this.trailMaxPoints));
  }

  isBulletCamActive() {
    return this.bulletCam.active || this.missCam.active;
  }

  /**
   * Missiya dəyişdikdə və ya Retry basıldıqda aktiv BulletCam / MissCam və köhnə güllə izlərini sıfırlayır.
   */
  reset() {
    this.bulletCam.active = false;
    this.bulletCam.phase = 'idle';
    this.bulletCam.targetObj = null;
    this.bulletCam.onHitStopStart = null;
    this.bulletCam.onImpact = null;
    this.bulletCam.onFinish = null;

    this.missCam.active = false;
    this.missCam.phase = 'idle';
    this.missCam.onFinish = null;

    if (this.camBulletRoot) this.camBulletRoot.visible = false;
    if (this.camTrailLine) this.camTrailLine.visible = false;
    this.camTrailPositions = [];

    for (const mb of this.missedBullets) {
      this._disposeObject(mb.root);
      this._disposeObject(mb.trailLine);
    }
    this.missedBullets.length = 0;

    for (const seg of this.trailSegments) {
      this._disposeObject(seg.mesh);
    }
    this.trailSegments.length = 0;
  }

  /**
   * Düzgün cavabda Bullet Cam başladır: kamera fırlanan 3D gülləni yavaşladılmış rejimdə izləyir.
   */
  launchBulletCam({
    startPos,
    targetObj,
    camera,
    onHitStopStart,
    onImpact,
    onFinish,
  }) {
    const bc = this.bulletCam;
    bc.active = true;
    bc.phase = 'flying';
    bc.progress = 0;

    bc.startPos.copy(startPos);
    bc.targetObj = targetObj;
    targetObj.hitMesh.getWorldPosition(bc.targetPos);

    const dist = startPos.distanceTo(bc.targetPos);
    bc.duration = 0.8; // Action Cam: 0.8 saniyəlik hamar mərmi izləməsi
    bc.hitstopTimer = 0;
    bc.impactTimer = 0;
    bc.shakeIntensity = 0;

    bc.savedCamPos.copy(camera.position);
    bc.savedCamQuat.copy(camera.quaternion);
    bc.savedFov = camera.fov;

    bc.onHitStopStart = onHitStopStart || null;
    bc.onImpact = onImpact;
    bc.onFinish = onFinish;

    this.camBulletRoot.visible = true;
    this.camBulletRoot.position.copy(startPos);
    this.camTrailPositions = [startPos.clone()];
    this.camTrailLine.visible = true;
    this.camTrailLine.material.opacity = 0.92;
    this.audio.playBulletWhoosh();
  }

  /**
   * Səhv cavabda güllə seçilən səhv bucaqla hədəfin üstündən və ya altından keçərək yerə çırpılır.
   */
  launchMissedBullet({
    startPos,
    targetWorldPos,
    selectedAngleDeg,
    trueAngleDeg,
    camera = null,
    onGroundImpact,
    onMissCamFinish = null,
  }) {
    const { root, spinGroup } = this._createBulletModel();
    root.position.copy(startPos);
    this.scene.add(root);

    const overshoot = selectedAngleDeg > trueAngleDeg;
    const angleDiff = Math.max(6, Math.abs(selectedAngleDeg - trueAngleDeg));

    const horizVec = new THREE.Vector3(
      targetWorldPos.x - startPos.x,
      0,
      targetWorldPos.z - startPos.z
    );
    const horizDist = Math.max(6, horizVec.length());
    const horizDir = horizVec.lengthSq() > 1e-6 ? horizVec.clone().normalize() : new THREE.Vector3(0, 0, -1);

    const missOffsetY = overshoot
      ? Math.min(9.5, 3.2 + angleDiff * 0.16)
      : -Math.min(7.5, 2.4 + angleDiff * 0.14);

    const landingDist = overshoot
      ? Math.min(122, horizDist + 14 + angleDiff * 0.35)
      : Math.max(8, horizDist * 0.68);

    const landX = THREE.MathUtils.clamp(startPos.x + horizDir.x * landingDist, -124, 124);
    const landZ = THREE.MathUtils.clamp(startPos.z + horizDir.z * landingDist, -124, 124);
    const landY = this.world.getTerrainHeight(landX, landZ);
    const endPos = new THREE.Vector3(landX, landY, landZ);

    const passPoint = targetWorldPos.clone();
    passPoint.y = Math.max(
      this.world.getTerrainHeight(targetWorldPos.x, targetWorldPos.z) + 0.4,
      targetWorldPos.y + missOffsetY
    );

    const controlPos = overshoot
      ? passPoint.clone().multiplyScalar(2).sub(startPos.clone().lerp(endPos, 0.5))
      : startPos.clone().lerp(endPos, 0.5).setY(Math.max(landY + 0.4, passPoint.y));

    const flightDuration = 0.55; // Qısa, ilişməyən miss kamera izləməsi

    if (camera && !this.bulletCam.active && !this.missCam.active) {
      this.missCam.active = true;
      this.missCam.phase = 'flying';
      this.missCam.holdTimer = 0.45;
      this.missCam.returnTimer = 0.28;
      this.missCam.shakeTimer = 0.24;
      this.missCam.impactPos.copy(endPos);
      this.missCam.targetWorldPos.copy(targetWorldPos);
      this.missCam.savedCamPos.copy(camera.position);
      this.missCam.savedCamQuat.copy(camera.quaternion);
      this.missCam.savedFov = camera.fov;
      this.missCam.onFinish = onMissCamFinish;
    }

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(this.trailMaxPoints * 3), 3)
    );
    const trailMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xff6b35).multiplyScalar(2.0),
      transparent: true,
      opacity: 0.85,
      toneMapped: false,
    });
    const trailLine = new THREE.Line(trailGeo, trailMat);
    trailLine.frustumCulled = false;
    this.scene.add(trailLine);

    this.missedBullets.push({
      root,
      spinGroup,
      trailLine,
      trailPositions: [startPos.clone()],
      startPos: startPos.clone(),
      controlPos,
      endPos,
      targetWorldPos: targetWorldPos.clone(),
      followCam: Boolean(camera),
      missDistanceM: endPos.distanceTo(targetWorldPos),
      progress: 0,
      duration: flightDuration,
      overshoot,
      onGroundImpact,
    });
  }

  _evalQuadBezier(p0, p1, p2, t, out) {
    const inv = 1 - t;
    out
      .set(0, 0, 0)
      .addScaledVector(p0, inv * inv)
      .addScaledVector(p1, 2 * inv * t)
      .addScaledVector(p2, t * t);
    return out;
  }

  update(deltaTime, camera) {
    // 0. Müvəqqəti parlaq mərmi izi seqmentlərini yenilə və <= 1.5s içində dispose et
    for (let i = this.trailSegments.length - 1; i >= 0; i--) {
      const seg = this.trailSegments[i];
      seg.life -= deltaTime;
      const ratio = Math.max(0, seg.life / seg.maxLife);
      seg.mesh.material.opacity = ratio * 0.85;
      seg.mesh.scale.set(0.4 + ratio * 0.6, 0.4 + ratio * 0.6, 1);
      if (seg.life <= 0) {
        this._disposeObject(seg.mesh);
        this.trailSegments.splice(i, 1);
      }
    }

    // 1. Səhv güllələrin uçuşu və yerə çırpılması
    for (let i = this.missedBullets.length - 1; i >= 0; i--) {
      const mb = this.missedBullets[i];
      mb.progress += deltaTime / mb.duration;
      const t = Math.min(1, mb.progress);

      this._evalQuadBezier(mb.startPos, mb.controlPos, mb.endPos, t, this._tmpNext);
      mb.root.position.copy(this._tmpNext);

      const tLook = Math.min(1, t + 0.04);
      this._evalQuadBezier(mb.startPos, mb.controlPos, mb.endPos, tLook, this._tmpPrev);
      if (this._tmpPrev.distanceToSquared(this._tmpNext) > 0.0001) {
        mb.root.lookAt(this._tmpPrev);
      }
      mb.spinGroup.rotation.z += deltaTime * 48;
      this._pushTrailPoint(mb.trailPositions, mb.trailLine, mb.root.position, 0xff7b2f);

      if (Math.random() < 0.65) {
        this.world.spawnImpactSparks(mb.root.position, 0xffaa55, 1);
      }

      if (mb.followCam && this.missCam.active && this.missCam.phase === 'flying') {
        this._setSafeDirRight(mb.root.position, mb.endPos);
        this._tmpDesiredCam
          .copy(mb.root.position)
          .addScaledVector(this._tmpDir, -2.6)
          .addScaledVector(this._tmpRight, 0.65)
          .addScaledVector(this._tmpUp, 0.55);
        camera.position.lerp(this._tmpDesiredCam, Math.min(1, deltaTime * 11));
        camera.lookAt(mb.endPos);
      }

      if (mb.progress >= 1) {
        this.world.spawnDust(mb.endPos, 1.35);
        this.audio.playWarningBuzzer();
        if (mb.onGroundImpact) {
          mb.onGroundImpact(mb.endPos, mb.overshoot, mb.missDistanceM);
        }
        if (mb.followCam && this.missCam.active) {
          this.missCam.phase = 'hold';
          this.missCam.holdTimer = 0.45;
          this.missCam.shakeTimer = 0.24;
        }
        this._disposeObject(mb.root);
        this._disposeObject(mb.trailLine);
        this.missedBullets.splice(i, 1);
      }
    }

    // Səhv Atış İzahı (Qısa Miss-Cam Hold + Hamar Geri Qayıtma)
    const mc = this.missCam;
    if (mc.active && !this.bulletCam.active) {
      if (mc.phase === 'hold') {
        mc.holdTimer -= deltaTime;
        this._setSafeDirRight(mc.savedCamPos, mc.impactPos);
        this._tmpDesiredCam
          .copy(mc.impactPos)
          .addScaledVector(this._tmpDir, -5.2)
          .addScaledVector(this._tmpRight, 1.4)
          .addScaledVector(this._tmpUp, 2.2);
        camera.position.lerp(this._tmpDesiredCam, Math.min(1, deltaTime * 8));
        if (mc.shakeTimer > 0) {
          mc.shakeTimer = Math.max(0, mc.shakeTimer - deltaTime);
          const s = 0.22 * (mc.shakeTimer / 0.24);
          camera.position.x += (Math.random() - 0.5) * s;
          camera.position.y += (Math.random() - 0.5) * s;
          camera.position.z += (Math.random() - 0.5) * s;
        }
        camera.lookAt(mc.impactPos);

        if (mc.holdTimer <= 0) {
          mc.phase = 'returning';
          mc.returnTimer = 0.28;
        }
      } else if (mc.phase === 'returning') {
        mc.returnTimer -= deltaTime;
        const alpha = Math.min(1, deltaTime * 10);
        camera.position.lerp(mc.savedCamPos, alpha);
        camera.quaternion.slerp(mc.savedCamQuat, alpha);
        camera.fov = THREE.MathUtils.lerp(camera.fov, mc.savedFov, alpha);
        camera.updateProjectionMatrix();

        if (mc.returnTimer <= 0) {
          mc.active = false;
          mc.phase = 'idle';
          camera.position.copy(mc.savedCamPos);
          camera.quaternion.copy(mc.savedCamQuat);
          camera.fov = mc.savedFov;
          camera.updateProjectionMatrix();
          mc.onFinish?.();
        }
      }
    }

    // 2. Bullet Cam (Düzgün cavab zamanı kamera fırlanan gülləni izləyir)
    const bc = this.bulletCam;
    if (!bc.active) return;

    if (bc.phase === 'flying') {
      bc.progress += deltaTime / bc.duration;
      const t = Math.min(1, bc.progress);

      if (bc.targetObj && bc.targetObj.alive) {
        bc.targetObj.hitMesh.getWorldPosition(bc.targetPos);
      }

      // Yüngül parabolik ballistik qövs + fırlanan 3D güllə
      this._tmpNext.lerpVectors(bc.startPos, bc.targetPos, t);
      const arcLift = Math.sin(t * Math.PI) * Math.min(2.2, bc.startPos.distanceTo(bc.targetPos) * 0.025);
      this._tmpNext.y += arcLift;

      this.camBulletRoot.position.copy(this._tmpNext);
      this.camBulletRoot.lookAt(bc.targetPos);
      this.camBulletSpin.rotation.z += deltaTime * 55;
      this._pushTrailPoint(this.camTrailPositions, this.camTrailLine, this._tmpNext, 0x00f5d4);

      // Güllənin arxasında yüngül parlaq iz
      if (Math.random() < 0.8) {
        this.world.spawnImpactSparks(this._tmpNext, 0xffcc66, 1);
      }

      // Kameranı güllənin arxa-sağ-üst tərəfinə yerləşdir
      const flightFallback = this._tmpPrev.subVectors(bc.targetPos, bc.startPos);
      this._setSafeDirRight(this._tmpNext, bc.targetPos, flightFallback);

      this._tmpDesiredCam
        .copy(this._tmpNext)
        .addScaledVector(this._tmpDir, -1.55)
        .addScaledVector(this._tmpRight, 0.36)
        .addScaledVector(this._tmpUp, 0.18);
      camera.position.lerp(this._tmpDesiredCam, Math.min(1, deltaTime * 14));

      const lookAhead = this._tmpPrev.copy(this._tmpNext).addScaledVector(this._tmpDir, 4.5);
      camera.lookAt(lookAhead);

      if (Math.abs(camera.fov - 46) > 0.2) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, 46, Math.min(1, deltaTime * 10));
        camera.updateProjectionMatrix();
      }

      if (bc.progress >= 1) {
        // Qısa, kəskin Hit-Stop fazasına keçid
        bc.phase = 'hitstop';
        bc.hitstopTimer = 0.28;
        this._setSafeDirRight(bc.startPos, bc.targetPos);
        this.camBulletRoot.position.copy(bc.targetPos).addScaledVector(this._tmpDir, -0.26);
        this.camBulletRoot.lookAt(bc.targetPos);
        this.audio.playHitStopImpact();
        bc.onHitStopStart?.();
      }
    } else if (bc.phase === 'hitstop') {
      bc.hitstopTimer -= deltaTime;

      // Təmas anında yaxınlaşmış donmuş kadr
      this._setSafeDirRight(bc.startPos, bc.targetPos);
      camera.position
        .copy(bc.targetPos)
        .addScaledVector(this._tmpDir, -1.25)
        .addScaledVector(this._tmpRight, 0.28)
        .addScaledVector(this._tmpUp, 0.16);
      camera.lookAt(bc.targetPos);

      if (Math.abs(camera.fov - 38) > 0.2) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, 38, Math.min(1, deltaTime * 18));
        camera.updateProjectionMatrix();
      }

      if (bc.hitstopTimer <= 0) {
        bc.phase = 'impact';
        bc.impactTimer = 0.55;
        bc.shakeIntensity = 0.72;
        this.camBulletRoot.visible = false;

        if (bc.onImpact) {
          bc.onImpact(bc.targetObj, bc.targetPos.clone());
        }
      }
    } else if (bc.phase === 'impact') {
      bc.impactTimer -= deltaTime;

      // Partlayış yerini izləmə + Ekran Titrəməsi (Camera Shake)
      this._setSafeDirRight(bc.startPos, bc.targetPos);

      camera.position
        .copy(bc.targetPos)
        .addScaledVector(this._tmpDir, -4.8)
        .addScaledVector(this._tmpRight, 1.1)
        .addScaledVector(this._tmpUp, 1.3);

      const shake = bc.shakeIntensity * Math.max(0, bc.impactTimer / 0.55);
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      camera.position.z += (Math.random() - 0.5) * shake;
      camera.lookAt(bc.targetPos);

      if (bc.impactTimer <= 0) {
        bc.phase = 'returning';
        bc.returnTimer = 0.30;
      }
    } else if (bc.phase === 'returning') {
      bc.returnTimer -= deltaTime;
      const alpha = Math.min(1, deltaTime * 11);
      camera.position.lerp(bc.savedCamPos, alpha);
      camera.quaternion.slerp(bc.savedCamQuat, alpha);
      camera.fov = THREE.MathUtils.lerp(camera.fov, bc.savedFov, alpha);
      camera.updateProjectionMatrix();

      if (bc.returnTimer <= 0) {
        bc.active = false;
        bc.phase = 'idle';
        this.camTrailLine.visible = false;
        camera.position.copy(bc.savedCamPos);
        camera.quaternion.copy(bc.savedCamQuat);
        camera.fov = bc.savedFov;
        camera.updateProjectionMatrix();

        if (bc.onFinish) {
          bc.onFinish();
        }
      }
    }
  }
}
