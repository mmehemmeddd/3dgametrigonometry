import * as THREE from 'three';

/**
 * 8x Snayper Dürbünü ilə hədəfə kilidlənərkən oyunçunun mövqeyi ilə hədəf arasında
 * 3D Düzbucaqlı Üçbucaq (THREE.Line neon xətləri + 3D holoqram etiketləri) çəkir:
 * - Üfüqi məsafə kateti (x/z müstəvisi — yaşıl neon)
 * - Hündürlük kateti (y oxu — mavi neon)
 * - Düz xətt məsafəsi / Hipotenuz (d — qırmızı/narıncı neon)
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
    this._up = new THREE.Vector3(0, 1, 0);

    this.colors = {
      horizontal: 0x3b82f6, // Bitişik tərəf (Mavi #3B82F6)
      vertical: 0xef4444,   // Qarşı tərəf (Qırmızı #EF4444)
      hypotenuse: 0x10b981, // Hipotenuz (Yaşıl #10B981)
    };

    this._createLines();
    this._createGlowTubes();
    this._createRightAngleMarker();
    this._createVertexNodes();
    this._createHologramLabels();
  }

  _makeLine(color) {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(2.3),
      transparent: true,
      opacity: 0.96,
      toneMapped: false,
      depthTest: false,
    });
    const line = new THREE.Line(geo, mat);
    line.renderOrder = 990;
    line.frustumCulled = false;
    this.group.add(line);
    return line;
  }

  _makeGlowTube(color) {
    const geo = new THREE.CylinderGeometry(0.032, 0.032, 1, 8, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(1.9),
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 989;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  _createLines() {
    this.horizLine = this._makeLine(this.colors.horizontal);
    this.vertLine = this._makeLine(this.colors.vertical);
    this.hypLine = this._makeLine(this.colors.hypotenuse);
    this.previewLaserLine = this._makeLine(0xf59e0b);
    this.previewLaserLine.visible = false;
  }

  _createGlowTubes() {
    this.horizTube = this._makeGlowTube(this.colors.horizontal);
    this.vertTube = this._makeGlowTube(this.colors.vertical);
    this.hypTube = this._makeGlowTube(this.colors.hypotenuse);
  }

  _createRightAngleMarker() {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const mat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      toneMapped: false,
      depthTest: false,
    });
    this.rightAngleLine = new THREE.Line(geo, mat);
    this.rightAngleLine.renderOrder = 991;
    this.rightAngleLine.frustumCulled = false;
    this.group.add(this.rightAngleLine);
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
    this.horizLabel = this._createHologramLabel('#00ff88', 'rgba(0, 255, 136, 0.45)', '#b8ffe0');
    this.vertLabel = this._createHologramLabel('#00b4ff', 'rgba(0, 180, 255, 0.45)', '#cceeff');
    this.hypLabel = this._createHologramLabel('#ff5a2f', 'rgba(255, 90, 47, 0.45)', '#ffd9cc');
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
    ctx.fillStyle = 'rgba(6, 14, 22, 0.84)';
    ctx.shadowColor = glowCss;
    ctx.shadowBlur = 16;
    ctx.fill();

    ctx.lineWidth = 3;
    ctx.strokeStyle = borderCss;
    ctx.stroke();
    ctx.restore();

    // Skan xətti effekti (holoqram teksturası)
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

  _updateLineAndTube(line, tube, pStart, pEnd, tubeThickness) {
    const attr = line.geometry.attributes.position;
    attr.setXYZ(0, pStart.x, pStart.y, pStart.z);
    attr.setXYZ(1, pEnd.x, pEnd.y, pEnd.z);
    attr.needsUpdate = true;

    const len = pStart.distanceTo(pEnd);
    if (len < 0.05) {
      tube.visible = false;
      return;
    }

    tube.visible = true;
    tube.position.copy(pStart).lerp(pEnd, 0.5);
    this._tmpDir.subVectors(pEnd, pStart).normalize();
    tube.quaternion.setFromUnitVectors(this._up, this._tmpDir);
    tube.scale.set(tubeThickness, len, tubeThickness);
  }

  hide() {
    this.group.visible = false;
  }

  /**
   * Oyunçu mövqeyi ilə hədəf arasında 3D Düzbucaqlı Üçbucağı yeniləyir.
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

    // Kilidlənmə irəlilədikcə neon parıltısı artır
    const pulse = isLocked ? 0.85 + 0.15 * Math.sin(elapsedTime * 10) : 0.45 + 0.45 * lockProgress;
    const tubeScale = isLocked ? 1.45 : 0.95;

    this.horizLine.material.opacity = pulse;
    this.vertLine.material.opacity = pulse;
    this.hypLine.material.opacity = pulse;
    this.horizTube.material.opacity = 0.38 * pulse;
    this.vertTube.material.opacity = 0.38 * pulse;
    this.hypTube.material.opacity = 0.44 * pulse;

    this._updateLineAndTube(this.horizLine, this.horizTube, this._vA, this._vB, tubeScale);
    this._updateLineAndTube(this.vertLine, this.vertTube, this._vB, this._vC, tubeScale);
    this._updateLineAndTube(this.hypLine, this.hypTube, this._vA, this._vC, tubeScale * 1.15);

    // B təpəsində 90° düzbucaq işarəsi
    const dirHoriz = this._tmpDir.subVectors(this._vA, this._vB);
    const hLen = dirHoriz.length();
    if (hLen > 0.5 && absHeight > 0.5) {
      dirHoriz.normalize();
      const cornerSize = Math.min(1.6, hLen * 0.25, absHeight * 0.35);
      const ySign = heightDiff >= 0 ? 1 : -1;

      this._p1.copy(this._vB).addScaledVector(dirHoriz, cornerSize);
      this._p2.copy(this._p1).setY(this._p1.y + ySign * cornerSize);
      this._p3.copy(this._vB).setY(this._vB.y + ySign * cornerSize);

      const raAttr = this.rightAngleLine.geometry.attributes.position;
      raAttr.setXYZ(0, this._p1.x, this._p1.y, this._p1.z);
      raAttr.setXYZ(1, this._p2.x, this._p2.y, this._p2.z);
      raAttr.setXYZ(2, this._p3.x, this._p3.y, this._p3.z);
      raAttr.needsUpdate = true;
      this.rightAngleLine.visible = true;
    } else {
      this.rightAngleLine.visible = false;
    }

    // Təpə nöqtələrində neon parıltı (B və C)
    const distToCamC = camera.position.distanceTo(this._vC);
    const distToCamB = camera.position.distanceTo(this._vB);
    this.nodeB.position.copy(this._vB);
    this.nodeB.scale.setScalar(Math.max(0.8, distToCamB * 0.032));
    this.nodeC.position.copy(this._vC);
    this.nodeC.scale.setScalar(Math.max(0.9, distToCamC * (isLocked ? 0.048 : 0.035)));

    // 3D Holoqram Etiketlərinin Mətnləri və Mövqeləri
    this._drawHologramText(this.horizLabel, `Üfüqi: ${horizDist.toFixed(1)} m`, 'x/z kateti');
    this._drawHologramText(
      this.vertLabel,
      `Hündürlük: ${absHeight.toFixed(1)} m`,
      heightDiff >= 0 ? 'y oxu (+)' : 'y oxu (-)'
    );
    const sign = angleDeg >= 0 ? '+' : '';
    this._drawHologramText(
      this.hypLabel,
      `d = ${hypDist.toFixed(1)} m`,
      hideTrueAngle ? 'Bucaq: θ = ?' : `Bucaq: ${sign}${angleDeg.toFixed(1)}°`
    );

    // Real-Time Preview Laser Sight: oyuncu bucaq yazdıqda/seçdikdə hədəfə tam çatmayan önizləmə şüası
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
      const pAttr = this.previewLaserLine.geometry.attributes.position;
      pAttr.setXYZ(0, pStart.x, pStart.y, pStart.z);
      pAttr.setXYZ(1, pEnd.x, pEnd.y, pEnd.z);
      pAttr.needsUpdate = true;
      this.previewLaserLine.visible = true;
    } else {
      this.previewLaserLine.visible = false;
    }

    // Dürbün baxış bucağında (FOV 20°) etiketlərin rahat görünməsi üçün hədəfə yaxın yerləşdirmə
    // Üfüqi katet etiketi: A -> B xəttinin hədəfə yaxın hissəsində (84%)
    this._tmpMid.lerpVectors(this._vA, this._vB, 0.84);
    this._tmpMid.y -= Math.max(0.45, distToCamB * 0.012);
    this.horizLabel.sprite.position.copy(this._tmpMid);

    // Hündürlük kateti etiketi: B -> C xətti üzərində, lakin dürbün çərçivəsində qalması üçün C-dən məhdud məsafədə
    this._rightVec.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const maxVisibleDrop = distToCamC * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.28));
    const vertOffset = Math.min(absHeight * 0.48, maxVisibleDrop);
    this._tmpMid.copy(this._vC);
    this._tmpMid.y -= (heightDiff >= 0 ? 1 : -1) * Math.max(0.4, vertOffset);
    this._tmpMid.addScaledVector(this._rightVec, Math.max(1.1, distToCamC * 0.032));
    this.vertLabel.sprite.position.copy(this._tmpMid);

    // Hipotenuz (d) etiketi: A -> C xəttinin 78%-ində, sol-üst tərəfə azca sürüşdürülmüş
    this._tmpMid.lerpVectors(this._vA, this._vC, 0.78);
    this._tmpMid.addScaledVector(this._rightVec, -Math.max(1.1, distToCamC * 0.032));
    this._tmpMid.y += Math.max(0.5, distToCamC * 0.014);
    this.hypLabel.sprite.position.copy(this._tmpMid);

    // Kamera məsafəsinə və FOV-a uyğun mütənasib holoqram ölçüsü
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
