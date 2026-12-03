import * as THREE from 'three';

/**
 * 3D Hissəcik Sistemi (ParticleSystem):
 * - Güclü alov, qığılcım, şok dalğası və tüstü partlayışları
 * - Səhv atəşdə yerə çırpılma toz buludu (Dust Cloud)
 * - Səthə dəymə metal qığılcımları
 */
export class ParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.rings = [];

    this._sphereGeo = new THREE.SphereGeometry(0.32, 10, 10);
    this._boxGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    this._ringGeo = new THREE.RingGeometry(0.4, 0.75, 24);
    this._ringGeo.rotateX(-Math.PI / 2);
  }

  /**
   * 3D alov, qığılcım, şok dalğası və tüstü ilə güclü partlayış yaradır.
   */
  spawnExplosion(position, scale = 1.2) {
    const flashLight = new THREE.PointLight(0xff7722, 24 * scale, 32);
    flashLight.position.copy(position);
    this.scene.add(flashLight);

    // Genişlənən şok dalğası halqası
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffaa44).multiplyScalar(2.5),
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(this._ringGeo, ringMat);
    ring.position.copy(position);
    ring.scale.setScalar(0.5 * scale);
    this.scene.add(ring);
    this.rings.push({
      mesh: ring,
      life: 0.45,
      maxLife: 0.45,
      growRate: 16 * scale,
    });

    // Alov və tüstü kürələri
    for (let i = 0; i < 36; i++) {
      const isSmoke = i > 20;
      const fireColor = i % 3 === 0 ? 0xfff3bf : i % 2 === 0 ? 0xff922b : 0xff3b00;
      const mat = new THREE.MeshBasicMaterial({
        color: isSmoke ? 0x2b2d30 : new THREE.Color(fireColor).multiplyScalar(2.4),
        transparent: true,
        opacity: isSmoke ? 0.78 : 0.96,
        toneMapped: isSmoke,
      });
      const mesh = new THREE.Mesh(this._sphereGeo, mat);
      mesh.position.copy(position);
      mesh.scale.setScalar((isSmoke ? 1.1 : 0.9) * scale);
      this.scene.add(mesh);

      const speed = isSmoke ? 4 + Math.random() * 6 : 8 + Math.random() * 15;
      const dir = new THREE.Vector3(
        Math.random() - 0.5,
        Math.random() * 0.95 + 0.15,
        Math.random() - 0.5
      ).normalize();

      this.particles.push({
        mesh,
        velocity: dir.multiplyScalar(speed * Math.max(0.9, scale * 0.85)),
        gravity: isSmoke ? -1.8 : 13,
        life: isSmoke ? 1.3 + Math.random() * 0.6 : 0.55 + Math.random() * 0.35,
        maxLife: isSmoke ? 1.9 : 0.9,
        scaleGrow: isSmoke ? 2.8 * scale : 0.6,
        light: i === 0 ? flashLight : null,
      });
    }

    // Uçuşan parlaq qığılcımlar
    this.spawnSparks(position, 0xffc048, 22, 1.35);
  }

  /**
   * Səhv atəşin yerə çırpılması zamanı qalxan 3D toz buludu və torpaq hissəcikləri
   */
  spawnDust(position, scale = 1.0) {
    for (let i = 0; i < 24; i++) {
      const isDirt = i < 9;
      const mat = new THREE.MeshBasicMaterial({
        color: isDirt ? 0x5c4d3c : i % 2 === 0 ? 0xb7a78e : 0x9b8b72,
        transparent: true,
        opacity: isDirt ? 0.95 : 0.72,
      });
      const mesh = new THREE.Mesh(isDirt ? this._boxGeo : this._sphereGeo, mat);
      mesh.position.copy(position).add(new THREE.Vector3(0, 0.15, 0));
      mesh.scale.setScalar((isDirt ? 1.2 : 0.85) * scale);
      this.scene.add(mesh);

      const dir = new THREE.Vector3(
        Math.random() - 0.5,
        isDirt ? Math.random() * 1.1 + 0.4 : Math.random() * 0.8 + 0.25,
        Math.random() - 0.5
      ).normalize();

      const speed = isDirt ? 6 + Math.random() * 7 : 2.2 + Math.random() * 4.5;
      this.particles.push({
        mesh,
        velocity: dir.multiplyScalar(speed),
        gravity: isDirt ? 18 : -0.8,
        life: isDirt ? 0.75 + Math.random() * 0.3 : 1.15 + Math.random() * 0.5,
        maxLife: isDirt ? 1.05 : 1.65,
        scaleGrow: isDirt ? 0 : 2.4 * scale,
      });
    }
  }

  /**
   * Səthə dəymə qığılcımları
   */
  spawnSparks(position, color = 0xffbe55, count = 12, speedMult = 1.0) {
    const hdrColor = new THREE.Color(color).multiplyScalar(2.3);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: hdrColor,
        transparent: true,
        opacity: 1,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this._boxGeo, mat);
      mesh.position.copy(position);
      this.scene.add(mesh);

      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 10 * speedMult,
        (Math.random() * 7 + 1.5) * speedMult,
        (Math.random() - 0.5) * 10 * speedMult
      );
      this.particles.push({
        mesh,
        velocity,
        gravity: 16,
        life: 0.45 + Math.random() * 0.28,
        maxLife: 0.73,
        scaleGrow: 0,
      });
    }
  }

  update(delta) {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= delta;
      r.mesh.scale.addScalar(r.growRate * delta);
      r.mesh.material.opacity = Math.max(0, (r.life / r.maxLife) * 0.85);
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mesh.material.dispose();
        this.rings.splice(i, 1);
      }
    }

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
        p.light.intensity = 24 * ratio;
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
