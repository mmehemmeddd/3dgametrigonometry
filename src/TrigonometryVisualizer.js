import * as THREE from 'three';

/**
 * 8x Snayper Dürbünü ilə hədəfə kilidlənərkən oyunçunun mövqeyi ilə hədəf arasında
 * 3D Düzbucaqlı Üçbucaq (qalın emissive/glow borular + bucaq qövsü + 3D holoqram etiketləri) çəkir:
 * - Bitişik tərəf / Üfüqi məsafə (x/z müstəvisi — #3A86FF)
 * - Qarşı tərəf / Hündürlük (y oxu — #FF2A6D)
 * - Hipotenuz / Düz xətt məsafəsi (d — #00F5D4)
 * - Bucaq qövsü (θ — #FFB703)
 */
export class TrigonometryVisualizer {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.scene.add(this.group);

    this._vA = new THREE.Vector3();
    this._vB = new THREE.Vector3();
    this._vC = new THREE.Vector3();
    this._tmpMid = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._rightVec = new THREE.Vector3();
    this._p1 = new THREE.Vector3();
    this._p2 = new THREE.Vector3();
    this._p3 = new THREE.Vector3();
    this._dirAB = new THREE.Vector3();
    this._dirAC = new THREE.Vector3();
    this._arcPrev = new THREE.Vector3();
    this._arcCurr = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);

    this.colors = {
      horizontal: 0x3a86ff, // Bitişik (#3A86FF)
      vertical: 0xff2a6d,   // Qarşı (#FF2A6D)
      hypotenuse: 0x00f5d4, // Hipotenuz (#00F5D4)
      angleArc: 0xffb703,   // Bucaq qövsü (#FFB703)
    };

    this._sharedUnitCylGeo = new THREE.CylinderGeometry(0.042, 0.042, 1, 10);
    this._sharedAuraCylGeo = new THREE.CylinderGeometry(0.095, 0.095, 1, 10, 1, true);

    this._createGlowSides();
    this._createRightAngleMarker();
    this._createAngleArc();
    this._createVertexNodes();
    this._createHologramLabels();
  }

  _makeGlowSide(color, coreRadiusScale = 1.0, auraRadiusScale = 1.0) {
    const coreMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      emissive: new THREE.Color(color),
      emissiveIntensity: 2.3,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.98,
      depthTest: false,
      toneMapped: false,
    });
    const core = new THREE.Mesh(this._sharedUnitCylGeo, coreMat);
    core.renderOrder = 991;
    core.frustumCulled = false;

    const auraMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(1.8),
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const aura = new THREE.Mesh(this._sharedAuraCylGeo, auraMat);
    aura.renderOrder = 989;
    aura.frustumCulled = false;

    this.group.add(aura, core);
    return { core, aura, coreRadiusScale, auraRadiusScale };
  }

  _createGlowSides() {
    this.horizSide = this._makeGlowSide(this.colors.horizontal, 1.0, 1.05);
    this.vertSide = this._makeGlowSide(this.colors.vertical, 1.0, 1.05);
    this.hypSide = this._makeGlowSide(this.colors.hypotenuse, 1.12, 1.18);
    this.previewLaserSide = this._makeGlowSide(this.colors.angleArc, 0.72, 0.85);
    this._setSideVisible(this.previewLaserSide, false);
  }

  _setSideVisible(side, visible) {
    side.core.visible = visible;
    side.aura.visible = visible;
  }

  _placeCylinderSegment(mesh, pStart, pEnd, radiusScale) {
    const len = pStart.distanceTo(pEnd);
    if (len < 0.04) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    mesh.position.copy(pStart).lerp(pEnd, 0.5);
    this._tmpDir.subVectors(pEnd, pStart).divideScalar(len);
    mesh.quaternion.setFromUnitVectors(this._up, this._tmpDir);
    mesh.scale.set(radiusScale, len, radiusScale);
  }

  _updateGlowSide(side, pStart, pEnd, thicknessScale, pulse) {
    side.core.material.opacity = 0.85 + 0.15 * pulse;
    side.core.material.emissiveIntensity = 1.9 + 0.7 * pulse;
    side.aura.material.opacity = 0.32 * pulse;

    this._placeCylinderSegment(side.core, pStart, pEnd, thicknessScale * side.coreRadiusScale);
    this._placeCylinderSegment(side.aura, pStart, pEnd, thicknessScale * side.auraRadiusScale);
  }

  _createRightAngleMarker() {
    this.rightAngleSeg1 = this._makeGlowSide(0xe2e8f0, 0.7, 0.75);
    this.rightAngleSeg2 = this._makeGlowSide(0xe2e8f0, 0.7, 0.75);
  }

  _createAngleArc() {
    this.arcSegmentCount = 18;
    this.arcSegments = [];
    for (let i = 0; i < this.arcSegmentCount; i++) {
      const seg = this._makeGlowSide(this.colors.angleArc, 0.85, 0.92);
      this._setSideVisible(seg, false);
      this.arcSegments.push(seg);
    }
  }

  _createGlowTexture(hexColor) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const c = new THREE.Color(hexColor);
    const rgb = `${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}`;

    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.25, `rgba(${rgb}, 0.9)`);
    grad.addColorStop(0.6, `rgba(${rgb}, 0.35)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _createVertexNodes() {
    const makeNode = (color) => {
      const mat = new THREE.SpriteMaterial({
        map: this._createGlowTexture(color),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 992;
      this.group.add(sprite);
      return sprite;
    };

    this.nodeB = makeNode(this.colors.vertical);
    this.nodeC = makeNode(this.colors.hypotenuse);
  }

  _createHologramLabel(borderCss, glowCss, textCss) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 112;
    const ctx = canvas.getContext('2d');

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;

    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 995;
    this.group.add(sprite);

    return {
      sprite,
      canvas,
      ctx,
      tex,
      borderCss,
      glowCss,
      textCss,
      lastText: '',
    };
  }

  _createHologramLabels() {
    this.horizLabel = this._createHologramLabel('#3A86FF', 'rgba(58, 134, 255, 0.55)', '#cfe2ff');
    this.vertLabel = this._createHologramLabel('#FF2A6D', 'rgba(255, 42, 109, 0.55)', '#ffd6e4');
    this.hypLabel = this._createHologramLabel('#00F5D4', 'rgba(0, 245, 212, 0.55)', '#ccfff6');
  }

  _drawHologramText(labelObj, mainText, subText = '') {
    const key = `${mainText}|${subText}`;
    if (labelObj.lastText === key) return;
    labelObj.lastText = key;

    const { ctx, canvas, tex, borderCss, glowCss, textCss } = labelObj;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Holoqram panel çərçivəsi
    const pad = 10;
    const rw = w - pad * 2;
    const rh = h - pad * 2;
    const r = 18;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pad, pad, rw, rh, r);
    ctx.fillStyle = 'rgba(12, 10, 32, 0.86)';
    ctx.shadowColor = glowCss;
    ctx.shadowBlur = 16;
    ctx.fill();

    ctx.lineWidth = 3;
    ctx.strokeStyle = borderCss;
    ctx.stroke();
    ctx.restore();

    // Skan xətti effekti
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    for (let y = pad + 8; y < h - pad; y += 8) {
      ctx.fillRect(pad + 6, y, rw - 12, 2);
    }

    // Mətn
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textCss;
    ctx.shadowColor = glowCss;
    ctx.shadowBlur = 8;

    if (subText) {
      ctx.font = 'bold 30px Consolas, "Segoe UI", monospace';
      ctx.fillText(mainText, w / 2, h * 0.39);
      ctx.font = '600 21px Consolas, "Segoe UI", monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(subText, w / 2, h * 0.72);
    } else {
      ctx.font = 'bold 33px Consolas, "Segoe UI", monospace';
      ctx.fillText(mainText, w / 2, h / 2);
    }

    tex.needsUpdate = true;
  }

  hide() {
    this.group.visible = false;
  }

  /**
   * Oyunçu mövqeyi ilə hədəf arasında 3D Düzbucaqlı Üçbucağı və bucaq qövsünü yeniləyir.
   */
  update({
    camera,
    playerBasePos,
    targetWorldPos,
    lockProgress,
    isLocked,
    elapsedTime,
    previewAngleDeg = null,
    hideTrueAngle = false,
  }) {
    this.group.visible = true;

    // A: Oyunçunun əsas mövqeyi, C: Hədəfin 3D mövqeyi, B: Düz bucaq təpəsi (T_x, A_y, T_z)
    this._vA.copy(playerBasePos);
    this._vC.copy(targetWorldPos);
    this._vB.set(this._vC.x, this._vA.y, this._vC.z);

    const horizDist = Math.hypot(this._vC.x - this._vA.x, this._vC.z - this._vA.z);
    const heightDiff = this._vC.y - this._vA.y;
    const absHeight = Math.abs(heightDiff);
    const hypDist = this._vA.distanceTo(this._vC);
    const angleDeg = (Math.atan2(heightDiff, Math.max(0.001, horizDist)) * 180) / Math.PI;

    const pulse = isLocked ? 0.88 + 0.14 * Math.sin(elapsedTime * 10) : 0.55 + 0.45 * lockProgress;
    const tubeScale = isLocked ? 1.35 : 0.95;

    // 3 tərəf üçün qalın emissive borular
    this._updateGlowSide(this.horizSide, this._vA, this._vB, tubeScale, pulse);
    this._updateGlowSide(this.vertSide, this._vB, this._vC, tubeScale, pulse);
    this._updateGlowSide(this.hypSide, this._vA, this._vC, tubeScale, pulse);

    // B təpəsində 90° düzbucaq işarəsi (qalın emissive boru seqmentləri)
    const dirHoriz = this._tmpDir.subVectors(this._vA, this._vB);
    const hLen = dirHoriz.length();
    if (hLen > 0.5 && absHeight > 0.5) {
      dirHoriz.normalize();
      const cornerSize = Math.min(1.6, hLen * 0.25, absHeight * 0.35);
      const ySign = heightDiff >= 0 ? 1 : -1;

      this._p1.copy(this._vB).addScaledVector(dirHoriz, cornerSize);
      this._p2.copy(this._p1).setY(this._p1.y + ySign * cornerSize);
      this._p3.copy(this._vB).setY(this._vB.y + ySign * cornerSize);

      this._updateGlowSide(this.rightAngleSeg1, this._p1, this._p2, 0.85, pulse);
      this._updateGlowSide(this.rightAngleSeg2, this._p2, this._p3, 0.85, pulse);
    } else {
      this._setSideVisible(this.rightAngleSeg1, false);
      this._setSideVisible(this.rightAngleSeg2, false);
    }

    // A təpəsində #FFB703 parıltılı 3D Bucaq Qövsü (Angle Arc)
    if (horizDist > 1.2 && hypDist > 1.2 && absHeight > 0.35) {
      this._dirAB.subVectors(this._vB, this._vA).normalize();
      this._dirAC.subVectors(this._vC, this._vA).normalize();
      const arcR = Math.min(8.5, Math.max(3.2, horizDist * 0.26));

      this._arcPrev.copy(this._vA).addScaledVector(this._dirAB, arcR);
      for (let i = 0; i < this.arcSegmentCount; i++) {
        const t = (i + 1) / this.arcSegmentCount;
        this._arcCurr
          .copy(this._dirAB)
          .lerp(this._dirAC, t)
          .normalize()
          .multiplyScalar(arcR)
          .add(this._vA);
        this._updateGlowSide(this.arcSegments[i], this._arcPrev, this._arcCurr, tubeScale * 0.92, pulse);
        this._arcPrev.copy(this._arcCurr);
      }
    } else {
      for (const seg of this.arcSegments) {
        this._setSideVisible(seg, false);
      }
    }

    // Təpə nöqtələrində neon parıltı (B və C)
    const distToCamC = camera.position.distanceTo(this._vC);
    const distToCamB = camera.position.distanceTo(this._vB);
    this.nodeB.position.copy(this._vB);
    this.nodeB.scale.setScalar(Math.max(0.85, distToCamB * 0.034));
    this.nodeC.position.copy(this._vC);
    this.nodeC.scale.setScalar(Math.max(0.95, distToCamC * (isLocked ? 0.05 : 0.036)));

    // 3D Holoqram Etiketlərinin Mətnləri və Mövqeləri
    this._drawHologramText(this.horizLabel, `Üfüqi: ${horizDist.toFixed(1)} m`, 'Bitişik (x/z)');
    this._drawHologramText(
      this.vertLabel,
      `Hündürlük: ${absHeight.toFixed(1)} m`,
      heightDiff >= 0 ? 'Qarşı (+y)' : 'Qarşı (-y)'
    );
    const sign = angleDeg >= 0 ? '+' : '';
    this._drawHologramText(
      this.hypLabel,
      `d = ${hypDist.toFixed(1)} m`,
      hideTrueAngle ? 'Bucaq: θ = ?' : `Bucaq: ${sign}${angleDeg.toFixed(1)}°`
    );

    // Real-Time Preview Laser Sight (#FFB703 qalın emissive önizləmə borusu)
    if (Number.isFinite(previewAngleDeg) && horizDist > 0.5) {
      const hDirX = (this._vC.x - this._vA.x) / horizDist;
      const hDirZ = (this._vC.z - this._vA.z) / horizDist;
      const rad = THREE.MathUtils.degToRad(previewAngleDeg);
      const rayLen = Math.min(20, horizDist * 0.65);
      const pStart = this._p1.copy(this._vA).add(new THREE.Vector3(0, 1.35, 0));
      const pEnd = this._p2.set(
        pStart.x + hDirX * Math.cos(rad) * rayLen,
        pStart.y + Math.sin(rad) * rayLen,
        pStart.z + hDirZ * Math.cos(rad) * rayLen
      );
      this._updateGlowSide(this.previewLaserSide, pStart, pEnd, 0.9, 1.0);
    } else {
      this._setSideVisible(this.previewLaserSide, false);
    }

    // Dürbün baxış bucağında (FOV 20°) etiketlərin rahat görünməsi
    this._tmpMid.lerpVectors(this._vA, this._vB, 0.84);
    this._tmpMid.y -= Math.max(0.45, distToCamB * 0.012);
    this.horizLabel.sprite.position.copy(this._tmpMid);

    this._rightVec.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const maxVisibleDrop = distToCamC * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.28));
    const vertOffset = Math.min(absHeight * 0.48, maxVisibleDrop);
    this._tmpMid.copy(this._vC);
    this._tmpMid.y -= (heightDiff >= 0 ? 1 : -1) * Math.max(0.4, vertOffset);
    this._tmpMid.addScaledVector(this._rightVec, Math.max(1.1, distToCamC * 0.032));
    this.vertLabel.sprite.position.copy(this._tmpMid);

    this._tmpMid.lerpVectors(this._vA, this._vC, 0.78);
    this._tmpMid.addScaledVector(this._rightVec, -Math.max(1.1, distToCamC * 0.032));
    this._tmpMid.y += Math.max(0.5, distToCamC * 0.014);
    this.hypLabel.sprite.position.copy(this._tmpMid);

    const fovScale = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) / Math.tan(THREE.MathUtils.degToRad(10));
    const placeScale = (sprite) => {
      const d = Math.max(6, camera.position.distanceTo(sprite.position));
      const h = d * 0.042 * fovScale;
      sprite.scale.set(h * (512 / 112), h, 1);
      sprite.material.opacity = 0.55 + 0.45 * lockProgress;
    };

    placeScale(this.horizLabel.sprite);
    placeScale(this.vertLabel.sprite);
    placeScale(this.hypLabel.sprite);
  }
}
