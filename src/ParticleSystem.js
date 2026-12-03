import * as THREE from 'three';

/**
 * 3D Hissəcik və VFX Sistemi (ParticleSystem):
 * - Düzgün vuruşda 25-30 kiçik həndəsi hissəcikli 3D partlayış + ikiqat şok dalğası halqası
 * - Səhv atəşdə toz buludu (Dust Cloud) və qığılcımlar (#FF2A6D daxil)
 * - Bütün müvəqqəti hissəcik və halqalar <= 1.5s sonra geometry.dispose() + material.dispose() ilə təmizlənir
 */
export class ParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.rings = [];
  }

  _disposeMesh(mesh) {
    this.scene.remove(mesh);
    mesh.geometry?.dispose?.();
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach((m) => m?.dispose?.());
    } else {
      mesh.material?.dispose?.();
    }
  }

  clearAll() {
    for (const r of this.rings) {
      this._disposeMesh(r.mesh);
    }
    this.rings = [];
    for (const p of this.particles) {
      this._disposeMesh(p.mesh);
      if (p.light) {
        this.scene.remove(p.light);
        p.light.dispose?.();
      }
    }
    this.particles = [];
  }

  /**
   * 28 ədəd fırlanan 3D həndəsi hissəcik + genişlənən şok dalğası halqaları ilə partlayış yaradır.
   */
  spawnExplosion(position, scale = 1.2) {
    const flashLight = new THREE.PointLight(0xff7722, 26 * scale, 34);
    flashLight.position.copy(position);
    this.scene.add(flashLight);

    // 1. Əsas üfüqi Şok Dalğası Halqası (#00F5D4 / #FFB703)
    const ringGeo = new THREE.RingGeometry(0.45, 0.85, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffb703).multiplyScalar(2.6),
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(position);
    ring.scale.setScalar(0.55 * scale);
    this.scene.add(ring);
    this.rings.push({
      mesh: ring,
      life: 0.65,
      maxLife: 0.65,
      growRate: 18 * scale,
    });

    // 2. İkinci çarpaz/sferik neon şok halqası
    const ringGeo2 = new THREE.TorusGeometry(0.55, 0.055, 8, 32);
    const ringMat2 = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x00f5d4).multiplyScalar(2.2),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      toneMapped: false,
    });
    const ring2 = new THREE.Mesh(ringGeo2, ringMat2);
    ring2.position.copy(position);
    ring2.rotation.set(0.45, 0.3, 0.25);
    ring2.scale.setScalar(0.5 * scale);
    this.scene.add(ring2);
    this.rings.push({
      mesh: ring2,
      life: 0.55,
      maxLife: 0.55,
      growRate: 15 * scale,
    });

    // 3. 28 ədəd kiçik 3D həndəsi hissəcik (oktaedr, tetraedr, kub qəlpələr & alov kürələri)
    const particleCount = 28;
    const palette = [0xfff3bf, 0xffb703, 0xff5a2f, 0xff2a6d, 0x00f5d4];

    for (let i = 0; i < particleCount; i++) {
      const isDebrisShard = i < 18;
      const colHex = palette[i % palette.length];
      let geo;
      if (i % 3 === 0) {
        geo = new THREE.OctahedronGeometry(0.22 * scale, 0);
      } else if (i % 3 === 1) {
        geo = new THREE.TetrahedronGeometry(0.24 * scale, 0);
      } else {
        geo = new THREE.BoxGeometry(0.22 * scale, 0.22 * scale, 0.22 * scale);
      }

      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colHex).multiplyScalar(isDebrisShard ? 2.4 : 1.9),
        transparent: true,
        opacity: 0.96,
        toneMapped: false,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(position);
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.scene.add(mesh);

      const speed = isDebrisShard ? 9 + Math.random() * 14 : 4.5 + Math.random() * 7;
      const dir = new THREE.Vector3(
        Math.random() - 0.5,
        Math.random() * 0.95 + 0.15,
        Math.random() - 0.5
      ).normalize();

      const life = Math.min(1.45, 0.72 + Math.random() * 0.65);
      this.particles.push({
        mesh,
        velocity: dir.multiplyScalar(speed * Math.max(0.85, scale * 0.8)),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14
        ),
        gravity: isDebrisShard ? 14 : 6,
        life,
        maxLife: life,
        scaleGrow: isDebrisShard ? 0.15 : 1.15 * scale,
        light: i === 0 ? flashLight : null,
      });
    }

    // Əlavə parlaq metal qığılcımlar
    this.spawnSparks(position, 0xffb703, 18, 1.35);
  }

  /**
   * Səhv atəşin yerə çırpılması zamanı qalxan 3D toz buludu (<= 1.45s ömür)
   */
  spawnDust(position, scale = 1.0) {
    for (let i = 0; i < 20; i++) {
      const isDirt = i < 8;
      const geo = isDirt
        ? new THREE.BoxGeometry(0.12 * scale, 0.12 * scale, 0.12 * scale)
        : new THREE.DodecahedronGeometry(0.26 * scale, 0);
      const mat = new THREE.MeshBasicMaterial({
        color: isDirt ? 0x5c4d3c : i % 2 === 0 ? 0x94a3b8 : 0x64748b,
        transparent: true,
        opacity: isDirt ? 0.92 : 0.68,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(position).add(new THREE.Vector3(0, 0.15, 0));
      this.scene.add(mesh);

      const dir = new THREE.Vector3(
        Math.random() - 0.5,
        isDirt ? Math.random() * 1.1 + 0.4 : Math.random() * 0.8 + 0.25,
        Math.random() - 0.5
      ).normalize();

      const speed = isDirt ? 6 + Math.random() * 7 : 2.2 + Math.random() * 4.5;
      const life = Math.min(1.45, isDirt ? 0.75 + Math.random() * 0.3 : 1.05 + Math.random() * 0.35);
      this.particles.push({
        mesh,
        velocity: dir.multiplyScalar(speed),
        rotVel: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        gravity: isDirt ? 18 : -0.8,
        life,
        maxLife: life,
        scaleGrow: isDirt ? 0 : 1.9 * scale,
      });
    }
  }

  /**
   * Səthə dəymə və ya plazma zərbə qığılcımları (<= 1.4s sonra avtomatik dispose olunur)
   */
  spawnSparks(position, color = 0xffbe55, count = 12, speedMult = 1.0) {
    const hdrColor = new THREE.Color(color).multiplyScalar(2.4);
    for (let i = 0; i < count; i++) {
      const geo = new THREE.BoxGeometry(0.085, 0.085, 0.085);
      const mat = new THREE.MeshBasicMaterial({
        color: hdrColor,
        transparent: true,
        opacity: 1,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(position);
      this.scene.add(mesh);

      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 11 * speedMult,
        (Math.random() * 7.5 + 1.5) * speedMult,
        (Math.random() - 0.5) * 11 * speedMult
      );
      const life = Math.min(1.4, 0.48 + Math.random() * 0.35);
      this.particles.push({
        mesh,
        velocity,
        rotVel: new THREE.Vector3(Math.random() * 12, Math.random() * 12, Math.random() * 12),
        gravity: 16,
        life,
        maxLife: life,
        scaleGrow: 0,
      });
    }
  }

  /**
   * Qırmızı (#FF2A6D) şok halqası (düşmən plazma zərbəsi üçün)
   */
  spawnImpactRing(position, colorHex = 0xff2a6d, scale = 1.0) {
    const geo = new THREE.RingGeometry(0.28, 0.52, 24);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(2.6),
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.position.copy(position);
    ring.scale.setScalar(0.45 * scale);
    this.scene.add(ring);
    this.rings.push({
      mesh: ring,
      life: 0.48,
      maxLife: 0.48,
      growRate: 11 * scale,
    });
  }

  update(delta) {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= delta;
      r.mesh.scale.addScalar(r.growRate * delta);
      r.mesh.material.opacity = Math.max(0, (r.life / r.maxLife) * 0.88);
      if (r.life <= 0) {
        this._disposeMesh(r.mesh);
        this.rings.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= delta;
      p.velocity.y -= p.gravity * delta;
      p.mesh.position.addScaledVector(p.velocity, delta);

      if (p.rotVel) {
        p.mesh.rotation.x += p.rotVel.x * delta;
        p.mesh.rotation.y += p.rotVel.y * delta;
        p.mesh.rotation.z += p.rotVel.z * delta;
      }

      if (p.scaleGrow > 0) {
        p.mesh.scale.addScalar(p.scaleGrow * delta);
      }

      const ratio = Math.max(0, p.life / p.maxLife);
      p.mesh.material.opacity = ratio;

      if (p.light) {
        p.light.intensity = 26 * ratio;
      }

      if (p.life <= 0) {
        this._disposeMesh(p.mesh);
        if (p.light) {
          this.scene.remove(p.light);
        }
        this.particles.splice(i, 1);
      }
    }
  }
}
