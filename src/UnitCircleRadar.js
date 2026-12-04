import * as THREE from 'three';

export const UNIT_CIRCLE_ANGLES = [
  { deg: 30, radLabel: 'π/6', quadrant: 'I', cosSign: '+', sinSign: '+' },
  { deg: 45, radLabel: 'π/4', quadrant: 'I', cosSign: '+', sinSign: '+' },
  { deg: 60, radLabel: 'π/3', quadrant: 'I', cosSign: '+', sinSign: '+' },

  { deg: 120, radLabel: '2π/3', quadrant: 'II', cosSign: '-', sinSign: '+' },
  { deg: 135, radLabel: '3π/4', quadrant: 'II', cosSign: '-', sinSign: '+' },
  { deg: 150, radLabel: '5π/6', quadrant: 'II', cosSign: '-', sinSign: '+' },

  { deg: 210, radLabel: '7π/6', quadrant: 'III', cosSign: '-', sinSign: '-' },
  { deg: 225, radLabel: '5π/4', quadrant: 'III', cosSign: '-', sinSign: '-' },
  { deg: 240, radLabel: '4π/3', quadrant: 'III', cosSign: '-', sinSign: '-' },

  { deg: 300, radLabel: '5π/3', quadrant: 'IV', cosSign: '+', sinSign: '-' },
  { deg: 315, radLabel: '7π/4', quadrant: 'IV', cosSign: '+', sinSign: '-' },
  { deg: 330, radLabel: '11π/6', quadrant: 'IV', cosSign: '+', sinSign: '-' },
];

/**
 * Oyunçunun ayağının altında yerləşən 3D Holoqrafik Vahid Çevrə (Unit Circle) Radarı:
 * - I, II, III, IV rüblər və +cos / -cos / +sin / -sin oxları
 * - Orbitdəki hədəflərin radian bucağını göstərən parlayan vektor şüası
 */
export class UnitCircleRadar {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.radius = 3.6;

    this._buildRingsAndAxes();
    this._buildQuadrantLabels();
    this._buildActivePointer();

    this.scene.add(this.group);
  }

  _buildRingsAndAxes() {
    // Xarici parlayan holoqrafik çevrə
    const outerRingGeo = new THREE.RingGeometry(this.radius - 0.06, this.radius + 0.04, 80);
    outerRingGeo.rotateX(-Math.PI / 2);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x00e5ff).multiplyScalar(2.2),
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    this.group.add(this.outerRing);

    // Daxili bəzək halqası
    const innerRingGeo = new THREE.RingGeometry(2.35, 2.39, 64);
    innerRingGeo.rotateX(-Math.PI / 2);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0x74c0fc,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.group.add(new THREE.Mesh(innerRingGeo, innerRingMat));

    // cos oxu (+X / -X) — Yaşıl neon xətt
    const cosGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-this.radius - 0.65, 0.02, 0),
      new THREE.Vector3(this.radius + 0.65, 0.02, 0),
    ]);
    const cosMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0x00ff88).multiplyScalar(2.1),
      transparent: true,
      opacity: 0.85,
      toneMapped: false,
    });
    this.group.add(new THREE.Line(cosGeo, cosMat));

    // sin oxu (-Z irəli / +Z arxa) — Mavi neon xətt
    const sinGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.02, -this.radius - 0.65),
      new THREE.Vector3(0, 0.02, this.radius + 0.65),
    ]);
    const sinMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0x00b4ff).multiplyScalar(2.2),
      transparent: true,
      opacity: 0.85,
      toneMapped: false,
    });
    this.group.add(new THREE.Line(sinGeo, sinMat));

    // Standart bucaq xətləri (30°, 45°, 60° hər rübdə)
    const tickPoints = [];
    for (const item of UNIT_CIRCLE_ANGLES) {
      const rad = THREE.MathUtils.degToRad(item.deg);
      const x1 = Math.cos(rad) * 2.38;
      const z1 = -Math.sin(rad) * 2.38;
      const x2 = Math.cos(rad) * this.radius;
      const z2 = -Math.sin(rad) * this.radius;
      tickPoints.push(new THREE.Vector3(x1, 0.015, z1), new THREE.Vector3(x2, 0.015, z2));
    }
    const ticksGeo = new THREE.BufferGeometry().setFromPoints(tickPoints);
    const ticksMat = new THREE.LineBasicMaterial({
      color: 0x74c0fc,
      transparent: true,
      opacity: 0.35,
      toneMapped: false,
    });
    this.group.add(new THREE.LineSegments(ticksGeo, ticksMat));
  }

  _makeFloorSprite(text, subText, borderCss, textCss, scaleX = 1.65) {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.roundRect?.(8, 8, 304, 80, 16);
      ctx.fillStyle = 'rgba(6, 15, 24, 0.76)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = borderCss;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textCss;
      ctx.font = 'bold 28px Consolas, "Segoe UI", monospace';
      ctx.fillText(text, 160, subText ? 34 : 48);

      if (subText) {
        ctx.fillStyle = '#e9ecef';
        ctx.font = '600 20px Consolas, monospace';
        ctx.fillText(subText, 160, 66);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(scaleX, scaleX * (96 / 320), 1);
    return sprite;
  }

  _buildQuadrantLabels() {
    // Rüblər
    const q1 = this._makeFloorSprite('I RÜB', '(+cos, +sin)', '#00ff88', '#a8ffda');
    q1.position.set(2.15, 0.22, -2.15);

    const q2 = this._makeFloorSprite('II RÜB', '(-cos, +sin)', '#00e5ff', '#b2f7ff');
    q2.position.set(-2.15, 0.22, -2.15);

    const q3 = this._makeFloorSprite('III RÜB', '(-cos, -sin)', '#ff922b', '#ffe0b2');
    q3.position.set(-2.15, 0.22, 2.15);

    const q4 = this._makeFloorSprite('IV RÜB', '(+cos, -sin)', '#cc5de8', '#f3d9fa');
    q4.position.set(2.15, 0.22, 2.15);

    // Ox etiketləri
    const cosPlus = this._makeFloorSprite('+cos θ', '0 rad', '#00ff88', '#8ce99a', 1.35);
    cosPlus.position.set(this.radius + 1.05, 0.22, 0);

    const cosMinus = this._makeFloorSprite('-cos θ', 'π rad', '#00ff88', '#8ce99a', 1.35);
    cosMinus.position.set(-this.radius - 1.05, 0.22, 0);

    const sinPlus = this._makeFloorSprite('+sin θ', 'π/2 rad', '#00b4ff', '#a5d8ff', 1.35);
    sinPlus.position.set(0, 0.22, -this.radius - 1.05);

    const sinMinus = this._makeFloorSprite('-sin θ', '3π/2 rad', '#00b4ff', '#a5d8ff', 1.35);
    sinMinus.position.set(0, 0.22, this.radius + 1.05);

    this.group.add(q1, q2, q3, q4, cosPlus, cosMinus, sinPlus, sinMinus);
  }

  _buildActivePointer() {
    const ptrGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.04, 0),
      new THREE.Vector3(this.radius, 0.04, 0),
    ]);
    const ptrMat = new THREE.LineBasicMaterial({
      color: 0xffd43b,
      transparent: true,
      opacity: 0.95,
      toneMapped: false,
    });
    this.pointerLine = new THREE.Line(ptrGeo, ptrMat);
    this.pointerLine.visible = false;

    const dotGeo = new THREE.SphereGeometry(0.16, 12, 12);
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xff4dff,
      toneMapped: false,
    });
    this.pointerDot = new THREE.Mesh(dotGeo, dotMat);
    this.pointerDot.visible = false;

    // Külək Vektoru oxu (Missiya 2+ üçün Vahid Çevrə üzərində istiqamət)
    const windGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.06, 0),
      new THREE.Vector3(this.radius * 0.85, 0.06, 0),
    ]);
    const windMat = new THREE.LineBasicMaterial({
      color: 0x38d9a9,
      transparent: true,
      opacity: 0.95,
      toneMapped: false,
    });
    this.windLine = new THREE.Line(windGeo, windMat);
    this.windLine.visible = false;

    const windHeadGeo = new THREE.ConeGeometry(0.16, 0.42, 10);
    windHeadGeo.rotateX(Math.PI / 2);
    const windHeadMat = new THREE.MeshBasicMaterial({
      color: 0x38d9a9,
      toneMapped: false,
    });
    this.windHead = new THREE.Mesh(windHeadGeo, windHeadMat);
    this.windHead.visible = false;

    this.group.add(this.pointerLine, this.pointerDot, this.windLine, this.windHead);
  }

  /**
   * Oyunçu ilə orbit hədəfi arasındakı Vahid Çevrə bucağını və rübünü hesablayır.
   * +X = 0 rad (+cos), -Z = π/2 rad (+sin)
   */
  getUnitCircleInfo(playerPos, targetPos) {
    const dx = targetPos.x - playerPos.x;
    const dz = targetPos.z - playerPos.z;
    let deg = (Math.atan2(-dz, dx) * 180) / Math.PI;
    if (deg < 0) deg += 360;

    // Ən yaxın standart Vahid Çevrə bucağını tap (π/6, π/4, 2π/3, 5π/4, 7π/4...)
    let nearest = UNIT_CIRCLE_ANGLES[0];
    let bestDiff = Infinity;
    for (const item of UNIT_CIRCLE_ANGLES) {
      let diff = Math.abs(item.deg - deg);
      if (diff > 180) diff = 360 - diff;
      if (diff < bestDiff) {
        bestDiff = diff;
        nearest = item;
      }
    }

    return {
      rawDeg: deg,
      snapped: nearest,
      radianVal: THREE.MathUtils.degToRad(deg),
    };
  }

  update(playerBasePos, activeTargetPos = null, elapsedTime = 0, windInfo = null) {
    this.group.position.set(playerBasePos.x, playerBasePos.y + 0.06, playerBasePos.z);

    // Xarici halqanın yüngül nəfəs parıltısı
    this.outerRing.material.opacity = 0.36 + 0.14 * Math.sin(elapsedTime * 2.5);

    if (windInfo && windInfo.active) {
      const wr = THREE.MathUtils.degToRad(windInfo.angleObj.deg);
      const wx = Math.cos(wr) * (this.radius * 0.88);
      const wz = -Math.sin(wr) * (this.radius * 0.88);
      const wAttr = this.windLine.geometry.attributes.position;
      wAttr.setXYZ(1, wx, 0.06, wz);
      wAttr.needsUpdate = true;

      this.windHead.position.set(wx, 0.08, wz);
      this.windHead.lookAt(
        this.group.position.x + wx * 1.3,
        this.group.position.y + 0.08,
        this.group.position.z + wz * 1.3
      );
      this.windLine.visible = true;
      this.windHead.visible = true;
    } else {
      this.windLine.visible = false;
      this.windHead.visible = false;
    }

    if (activeTargetPos) {
      const dx = activeTargetPos.x - playerBasePos.x;
      const dz = activeTargetPos.z - playerBasePos.z;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      const nx = (dx / len) * this.radius;
      const nz = (dz / len) * this.radius;

      const attr = this.pointerLine.geometry.attributes.position;
      attr.setXYZ(1, nx, 0.04, nz);
      attr.needsUpdate = true;

      this.pointerDot.position.set(nx, 0.08, nz);
      this.pointerLine.visible = true;
      this.pointerDot.visible = true;
    } else {
      this.pointerLine.visible = false;
      this.pointerDot.visible = false;
    }
  }
}
