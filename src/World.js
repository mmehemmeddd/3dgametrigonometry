import * as THREE from 'three';

/**
 * 3D Taktiki Poliqon / Kanyon Arenası.
 * Statik geometriyalar Octree toqquşma ağacına əlavə olunur,
 * dinamik hədəflər və partlayıcı çəlləklər isə nişan alma və partlayış sistemini idarə edir.
 */
export class World {
  constructor(scene) {
    this.scene = scene;
    this.collisionGroup = new THREE.Group();
    this.shootableMeshes = [];
    this.targets = [];
    this.particles = [];
    this.tracers = [];

    this._buildEnvironment();
    this._buildTargets();
    this.scene.add(this.collisionGroup);
  }

  _createGridTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#3c4146';
    ctx.fillRect(0, 0, 512, 512);

    // İncə beton tekstura nöqtələri
    for (let i = 0; i < 3200; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const v = 45 + Math.floor(Math.random() * 32);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Taktiki ölçü xətləri
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(235, 168, 52, 0.22)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, 512, 512);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(36, 36);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _addBox(w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.collisionGroup.add(mesh);
    this.shootableMeshes.push(mesh);
    return mesh;
  }

  _buildEnvironment() {
    const groundTex = this._createGridTexture();
    const groundMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 0.9,
      metalness: 0.08,
    });

    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x5c626b,
      roughness: 0.85,
      metalness: 0.1,
    });

    const darkConcreteMat = new THREE.MeshStandardMaterial({
      color: 0x383d45,
      roughness: 0.88,
      metalness: 0.12,
    });

    const sandbagMat = new THREE.MeshStandardMaterial({
      color: 0x8b7b5b,
      roughness: 0.92,
      metalness: 0.05,
    });

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x2f3742,
      roughness: 0.45,
      metalness: 0.75,
    });

    const hazardMat = new THREE.MeshStandardMaterial({
      color: 0xd9822b,
      roughness: 0.65,
      metalness: 0.2,
    });

    // Əsas döşəmə (160m x 160m)
    this._addBox(160, 1, 160, 0, -0.5, 0, groundMat);

    // Xarici arena divarları
    this._addBox(160, 10, 2, 0, 5, -80, darkConcreteMat);
    this._addBox(160, 10, 2, 0, 5, 80, darkConcreteMat);
    this._addBox(2, 10, 160, -80, 5, 0, darkConcreteMat);
    this._addBox(2, 10, 160, 80, 5, 0, darkConcreteMat);

    // Snayper müşahidə qülləsi (oyunçunun arxa-sol tərəfində, rampa ilə çıxışlı)
    this._addBox(8, 0.5, 8, -12, 4.2, 12, steelMat); // 2-ci mərtəbə platforma
    this._addBox(0.6, 4.2, 0.6, -15.6, 2.1, 8.4, steelMat);
    this._addBox(0.6, 4.2, 0.6, -8.4, 2.1, 8.4, steelMat);
    this._addBox(0.6, 4.2, 0.6, -15.6, 2.1, 15.6, steelMat);
    this._addBox(0.6, 4.2, 0.6, -8.4, 2.1, 15.6, steelMat);
    // Qüllə qoruyucu kənarları
    this._addBox(8, 1.0, 0.3, -12, 4.95, 8.15, hazardMat);
    this._addBox(0.3, 1.0, 8, -15.85, 4.95, 12, hazardMat);
    this._addBox(0.3, 1.0, 5.2, -8.15, 4.95, 10.6, hazardMat);
    // Qülləyə qalxan rampa (Octree ilə rahat çıxış üçün kiçik bucaq)
    this._addBox(3.4, 0.4, 12.2, -6.4, 2.1, 14, concreteMat, 0, 0, 0.36);

    // Mərkəzi taktiki səngərlər və sipərlər
    this._addBox(6, 1.4, 1.2, 0, 0.7, -8, sandbagMat);
    this._addBox(4.5, 1.8, 1.4, 8, 0.9, -12, concreteMat);
    this._addBox(4.5, 1.8, 1.4, -8, 0.9, -14, concreteMat);

    // Müxtəlif məsafələrdə hündür platformalar və sütunlar (triqonometrik hündürlük fərqi üçün)
    this._addBox(10, 2.4, 8, 18, 1.2, -26, concreteMat);
    this._addBox(4, 0.4, 7.2, 11.2, 1.2, -26, sandbagMat, 0, 0, -0.34);

    this._addBox(12, 3.6, 10, -22, 1.8, -38, darkConcreteMat);
    this._addBox(4, 0.4, 10.6, -14.2, 1.8, -38, concreteMat, 0, 0, 0.35);

    this._addBox(14, 5.2, 12, 0, 2.6, -58, darkConcreteMat);
    this._addBox(8, 2.0, 2, 0, 6.2, -53, hazardMat);

    // Sağ və sol tərəfdə yük qutuları (Crates)
    const crates = [
      [2.2, 2.2, 2.2, 12, 1.1, 4],
      [2.0, 2.0, 2.0, 14.3, 1.0, 3.4],
      [1.8, 1.8, 1.8, 13.1, 3.1, 3.8],
      [2.6, 1.6, 2.6, -16, 0.8, -6],
      [3.0, 3.0, 3.0, 26, 1.5, -16],
      [2.4, 4.5, 2.4, -28, 2.25, -20],
      [3.2, 6.0, 3.2, 24, 3.0, -48],
      [3.2, 6.0, 3.2, -26, 3.0, -54],
    ];
    crates.forEach(([w, h, d, x, y, z], idx) => {
      this._addBox(w, h, d, x, y, z, idx % 2 === 0 ? hazardMat : sandbagMat);
    });

    // Məsafə nişan lövhələri (25m, 50m)
    this._addBox(0.3, 2.2, 0.3, -4.5, 1.1, -25, steelMat);
    this._addBox(0.3, 2.2, 0.3, 4.5, 1.1, -50, steelMat);
  }

  _buildTargets() {
    const configs = [
      // Yaxın və orta məsafə hədəfləri
      { type: 'barrel', pos: new THREE.Vector3(6, 0, -20), patrol: 0 },
      { type: 'barrel', pos: new THREE.Vector3(-7, 0, -28), patrol: 0 },
      { type: 'target', pos: new THREE.Vector3(0, 1.6, -25), patrol: 0 },
      { type: 'target', pos: new THREE.Vector3(18, 4.0, -26), patrol: 3.5 },
      { type: 'barrel', pos: new THREE.Vector3(16, 2.4, -24), patrol: 0 },

      // Uzaq və hündür hədəflər
      { type: 'target', pos: new THREE.Vector3(-22, 5.2, -38), patrol: 4.5 },
      { type: 'barrel', pos: new THREE.Vector3(-19, 3.6, -35), patrol: 0 },
      { type: 'target', pos: new THREE.Vector3(8, 2.0, -44), patrol: 5.5 },
      { type: 'barrel', pos: new THREE.Vector3(24, 6.0, -48), patrol: 0 },
      { type: 'target', pos: new THREE.Vector3(0, 7.0, -58), patrol: 5.0 },
      { type: 'barrel', pos: new THREE.Vector3(-3, 5.2, -55), patrol: 0 },
      { type: 'target', pos: new THREE.Vector3(-26, 7.5, -54), patrol: 0 },
    ];

    configs.forEach((cfg, idx) => {
      if (cfg.type === 'barrel') {
        this._spawnBarrel(cfg.pos, idx);
      } else {
        this._spawnBullseyeTarget(cfg.pos, cfg.patrol, idx);
      }
    });
  }

  _spawnBarrel(basePos, id) {
    const group = new THREE.Group();
    group.position.copy(basePos);

    const redMat = new THREE.MeshStandardMaterial({
      color: 0xc92a2a,
      roughness: 0.45,
      metalness: 0.55,
    });
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0xf59f00,
      roughness: 0.4,
      metalness: 0.4,
    });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.35, 18), redMat);
    body.position.y = 0.675;
    body.castShadow = true;
    body.receiveShadow = true;

    const topBand = new THREE.Mesh(new THREE.CylinderGeometry(0.495, 0.495, 0.12, 18), bandMat);
    topBand.position.y = 1.05;
    const botBand = new THREE.Mesh(new THREE.CylinderGeometry(0.495, 0.495, 0.12, 18), bandMat);
    botBand.position.y = 0.3;

    group.add(body, topBand, botBand);
    this.scene.add(group);

    const targetObj = {
      id,
      type: 'barrel',
      group,
      hitMesh: body,
      basePos: basePos.clone(),
      patrolAmp: 0,
      phase: Math.random() * Math.PI * 2,
      alive: true,
      respawnTimer: 0,
    };

    body.userData.targetRef = targetObj;
    topBand.userData.targetRef = targetObj;
    botBand.userData.targetRef = targetObj;

    this.shootableMeshes.push(body, topBand, botBand);
    this.targets.push(targetObj);
  }

  _spawnBullseyeTarget(basePos, patrolAmp, id) {
    const group = new THREE.Group();
    group.position.copy(basePos);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x252b33,
      metalness: 0.7,
      roughness: 0.4,
    });
    const outerMat = new THREE.MeshStandardMaterial({
      color: 0xe9ecef,
      roughness: 0.6,
    });
    const midMat = new THREE.MeshStandardMaterial({
      color: 0x1c7ed6,
      roughness: 0.5,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xf03e3e,
      emissive: 0x5c0a0a,
      emissiveIntensity: 0.5,
      roughness: 0.4,
    });

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.3, 10), frameMat);
    post.position.y = -0.65;

    const board = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.12, 24), outerMat);
    board.rotation.x = Math.PI / 2;
    board.castShadow = true;

    const midRing = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.14, 24), midMat);
    midRing.rotation.x = Math.PI / 2;

    const bullseye = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 20), coreMat);
    bullseye.rotation.x = Math.PI / 2;

    group.add(post, board, midRing, bullseye);
    this.scene.add(group);

    const targetObj = {
      id,
      type: 'target',
      group,
      hitMesh: board,
      basePos: basePos.clone(),
      patrolAmp,
      phase: Math.random() * Math.PI * 2,
      alive: true,
      respawnTimer: 0,
    };

    board.userData.targetRef = targetObj;
    midRing.userData.targetRef = targetObj;
    bullseye.userData.targetRef = targetObj;
    bullseye.userData.isHeadshot = true;

    this.shootableMeshes.push(board, midRing, bullseye);
    this.targets.push(targetObj);
  }

  /**
   * Hədəfə dəydikdə onu zərərsizləşdirir və hissəcik/partlayış yaradır.
   */
  hitTarget(targetObj, hitPoint, isBullseye = false) {
    if (!targetObj.alive) return { hit: false, exploded: false };

    targetObj.alive = false;
    targetObj.group.visible = false;
    targetObj.respawnTimer = targetObj.type === 'barrel' ? 6.5 : 5.0;

    if (targetObj.type === 'barrel') {
      const center = targetObj.group.position.clone().add(new THREE.Vector3(0, 0.7, 0));
      this.spawnExplosion(center, 1.35);
      return { hit: true, exploded: true, points: 150, center };
    } else {
      this.spawnImpactSparks(hitPoint, isBullseye ? 0xff4d4f : 0x4dabf7, 18);
      return {
        hit: true,
        exploded: false,
        points: isBullseye ? 200 : 100,
        bullseye: isBullseye,
      };
    }
  }

  /**
   * Lülədən hədəfə gedən səsdən sürətli mərmi izi (tracer)
   */
  spawnTracer(startPos, endPos) {
    const dist = startPos.distanceTo(endPos);
    if (dist < 0.5) return;

    const geo = new THREE.CylinderGeometry(0.012, 0.012, dist, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffe082,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(startPos).lerp(endPos, 0.5);
    mesh.lookAt(endPos);
    this.scene.add(mesh);

    this.tracers.push({ mesh, life: 0.14, maxLife: 0.14 });
  }

  /**
   * Səthə dəymə qığılcımları
   */
  spawnImpactSparks(position, color = 0xffbe55, count = 12) {
    const geo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(position);
      this.scene.add(mesh);

      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 9,
        Math.random() * 6 + 1.5,
        (Math.random() - 0.5) * 9
      );
      this.particles.push({
        mesh,
        velocity,
        gravity: 16,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        scaleGrow: 0,
      });
    }
  }

  /**
   * Alov, tüstü və şok işığı ilə 3D partlayış effekti
   */
  spawnExplosion(position, scale = 1.0) {
    const flashLight = new THREE.PointLight(0xff7722, 18 * scale, 22);
    flashLight.position.copy(position);
    this.scene.add(flashLight);

    const sphereGeo = new THREE.SphereGeometry(0.35 * scale, 12, 12);
    for (let i = 0; i < 28; i++) {
      const isSmoke = i > 16;
      const mat = new THREE.MeshBasicMaterial({
        color: isSmoke ? 0x2b2d30 : i % 2 === 0 ? 0xff922b : 0xff4d00,
        transparent: true,
        opacity: isSmoke ? 0.75 : 0.95,
      });
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.position.copy(position);
      this.scene.add(mesh);

      const speed = isSmoke ? 4 + Math.random() * 5 : 8 + Math.random() * 11;
      const dir = new THREE.Vector3(
        Math.random() - 0.5,
        Math.random() * 0.9 + 0.15,
        Math.random() - 0.5
      ).normalize();

      this.particles.push({
        mesh,
        velocity: dir.multiplyScalar(speed),
        gravity: isSmoke ? -1.5 : 14,
        life: isSmoke ? 1.15 + Math.random() * 0.5 : 0.55 + Math.random() * 0.3,
        maxLife: isSmoke ? 1.6 : 0.85,
        scaleGrow: isSmoke ? 2.4 : 0.5,
        light: i === 0 ? flashLight : null,
      });
    }
  }

  getActiveTargetCount() {
    return this.targets.filter((t) => t.alive).length;
  }

  update(delta, elapsedTime) {
    // Hədəflərin patrul hərəkəti və yenidən yaranması
    for (const t of this.targets) {
      if (!t.alive) {
        t.respawnTimer -= delta;
        if (t.respawnTimer <= 0) {
          t.alive = true;
          t.group.visible = true;
        }
        continue;
      }

      if (t.patrolAmp > 0) {
        t.group.position.x = t.basePos.x + Math.sin(elapsedTime * 1.1 + t.phase) * t.patrolAmp;
      }
    }

    // Mərmi izlərinin sönməsi
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= delta;
      tr.mesh.material.opacity = Math.max(0, (tr.life / tr.maxLife) * 0.85);
      if (tr.life <= 0) {
        this.scene.remove(tr.mesh);
        tr.mesh.geometry.dispose();
        tr.mesh.material.dispose();
        this.tracers.splice(i, 1);
      }
    }

    // Partlayış və qığılcım hissəcikləri
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= delta;
      p.velocity.y -= p.gravity * delta;
      p.mesh.position.addScaledVector(p.velocity, delta);

      if (p.scaleGrow > 0) {
        p.mesh.scale.addScalar(p.scaleGrow * delta);
      }

      const ratio = Math.max(0, p.life / p.maxLife);
      p.mesh.material.opacity = ratio;

      if (p.light) {
        p.light.intensity = 18 * ratio;
      }

      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        if (p.light) {
          this.scene.remove(p.light);
        }
        this.particles.splice(i, 1);
      }
    }
  }
}
