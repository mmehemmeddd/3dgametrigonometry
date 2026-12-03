import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ParticleSystem } from './ParticleSystem.js';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * PUBG Hərbi Təlim Poliqonu (Training Ground) üslubunda 3D Dünya:
 * - Geniş relyefli ərazi və təpələr (Octree toqquşmalı)
 * - Fərqli hündürlüklərdə 4 ədəd müşahidə qülləsi
 * - Beton sığınacaqlar, qabırğalı yük konteynerləri və ağaclar
 * - 5 ədəd hərəkətli/asılmış 3D Düşmən Dronu və fırlanan Radar Qülləsi
 */
export class World {
  constructor(scene, assets = null) {
    this.scene = scene;
    this.assets = assets;
    this.collisionGroup = new THREE.Group();
    this.visualGroup = new THREE.Group();
    this.shootableMeshes = [];
    this.targets = [];
    this.drones = [];
    this.robotMixers = [];
    this.particleSystem = new ParticleSystem(scene);
    this.tracers = [];
    this.plasmaBolts = [];
    this.scorePopups = [];

    this.radarDishPivot = null;
    this.radarTopBar = null;
    this.radarBeaconMat = null;
    this.bossAirship = null;
    this.bossProps = [];
    this.bossAngle = 0;
    this.activeMission = 1;
    this.mapObstacles = [];
    this.thermalActive = false;
    this.aiRaycaster = new THREE.Raycaster();
    this._aiTargetPos = new THREE.Vector3();
    this._aiDir = new THREE.Vector3();
    this.proceduralGroup = new THREE.Group();
    this.proceduralTargets = [];
    this.selectedTargetId = null;
    this.scene.add(this.proceduralGroup);

    this._initMaterials();
    this._buildTerrain();
    this._buildBoundaryWalls();
    this._buildFourWatchtowers();
    this._buildBunkers();
    this._buildContainersAndCover();
    this._buildTrees();
    this._buildRadarTower();
    this._buildTargetsAndBarrels();
    this._buildEnemyDrones();
    this._buildOrbitalTargets();
    this._buildMission1Targets();
    this._buildMission2TowerRadars();
    this._buildBossAirship();

    this.setActiveMission(1);

    this.scene.add(this.collisionGroup);
    this.scene.add(this.visualGroup);
  }

  /**
   * Koordinatlara görə ərazinin hündürlüyünü qaytarır.
   * Mərkəzi poliqon düz, kənarlar və uzaq snayper nöqtələri təpəlikdir.
   */
  getTerrainHeight(x, z) {
    // Mərkəzi poliqon zonası (düz təlim meydanı)
    const dx = Math.max(0, Math.abs(x) - 34);
    const dzFront = Math.max(0, z - 32);
    const dzBack = Math.max(0, -52 - z);
    const distFromFlat = Math.hypot(dx, dzFront + dzBack);
    const hillMask = smoothstep(4, 34, distFromFlat);

    // Təbii təpə dalğaları
    const wave1 = Math.sin(x * 0.042) * Math.cos(z * 0.038) * 4.8;
    const wave2 = Math.sin(x * 0.085 + 1.3) * Math.sin(z * 0.075 + 0.7) * 2.1;
    const backRidge = smoothstep(-58, -112, z) * 7.2;
    const sideRidge = smoothstep(55, 118, Math.abs(x)) * 4.5;

    const rawHeight = Math.max(0, wave1 + wave2 + 4.2) * hillMask + backRidge + sideRidge;
    return rawHeight;
  }

  _initMaterials() {
    const tex = this.assets?.textures;
    this.mats = {
      concrete: new THREE.MeshStandardMaterial({
        color: tex?.brickDiffuse ? 0xc8c4bc : 0x6c7278,
        map: tex?.brickDiffuse || null,
        bumpMap: tex?.brickBump || null,
        bumpScale: 0.055,
        roughnessMap: tex?.brickRoughness || null,
        roughness: 0.9,
        metalness: 0.06,
      }),
      darkConcrete: new THREE.MeshStandardMaterial({
        color: tex?.brickDiffuse ? 0x808387 : 0x43484e,
        map: tex?.brickDiffuse || null,
        bumpMap: tex?.brickBump || null,
        bumpScale: 0.05,
        roughnessMap: tex?.brickRoughness || null,
        roughness: 0.92,
        metalness: 0.08,
      }),
      steel: new THREE.MeshStandardMaterial({
        color: 0x2f3640,
        roughness: 0.45,
        metalness: 0.78,
      }),
      rustSteel: new THREE.MeshStandardMaterial({
        color: 0x5c4738,
        roughness: 0.7,
        metalness: 0.55,
      }),
      wood: new THREE.MeshStandardMaterial({
        color: 0x7a5c3e,
        roughness: 0.85,
        metalness: 0.05,
      }),
      sandbag: new THREE.MeshStandardMaterial({
        color: 0x948361,
        roughness: 0.94,
        metalness: 0.03,
      }),
      hazard: new THREE.MeshStandardMaterial({
        color: 0xd9822b,
        roughness: 0.65,
        metalness: 0.2,
      }),
      trunk: new THREE.MeshStandardMaterial({
        color: 0x4b382a,
        roughness: 0.95,
        metalness: 0.02,
      }),
      foliageDark: new THREE.MeshStandardMaterial({
        color: 0x2d4a2b,
        roughness: 0.88,
        metalness: 0.02,
      }),
      foliageMid: new THREE.MeshStandardMaterial({
        color: 0x3b5e34,
        roughness: 0.85,
        metalness: 0.02,
      }),
      radarWhite: new THREE.MeshStandardMaterial({
        color: 0xdce1e7,
        roughness: 0.4,
        metalness: 0.55,
      }),
    };
  }

  _createCyberGridTextures() {
    const createCanvasTex = (isEmissive) => {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');

      if (isEmissive) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, 512, 512);
      } else {
        ctx.fillStyle = '#11102a';
        ctx.fillRect(0, 0, 512, 512);

        // Taktiki mikro-kafel ton fərqi
        ctx.fillStyle = 'rgba(30, 27, 75, 0.35)';
        ctx.fillRect(0, 0, 256, 256);
        ctx.fillRect(256, 256, 256, 256);
      }

      // İncə alt-şəbəkə xətləri (4x4 daxili taktiki bölmələr)
      ctx.strokeStyle = isEmissive ? 'rgba(58, 134, 255, 0.24)' : 'rgba(58, 134, 255, 0.2)';
      ctx.lineWidth = 1.5;
      for (let i = 128; i < 512; i += 128) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 512);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(512, i);
        ctx.stroke();
      }

      // Əsas neon cyber-grid çərçivə xətləri
      ctx.strokeStyle = isEmissive ? 'rgba(0, 245, 212, 0.62)' : 'rgba(0, 245, 212, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(0, 0, 512, 512);

      // Kəsişmə nöqtələrində incə + nişanı
      ctx.strokeStyle = isEmissive ? 'rgba(255, 183, 3, 0.72)' : 'rgba(255, 183, 3, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(244, 256);
      ctx.lineTo(268, 256);
      ctx.moveTo(256, 244);
      ctx.lineTo(256, 268);
      ctx.stroke();

      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(36, 36);
      tex.anisotropy = 4;
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    return {
      map: createCanvasTex(false),
      emissiveMap: createCanvasTex(true),
    };
  }

  _buildTerrain() {
    const size = 260;
    const segments = 64;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const flatCyber = new THREE.Color(0xdbeafe);
    const laneCyber = new THREE.Color(0xbfdbfe);
    const slopeCyber = new THREE.Color(0xc4b5fd);
    const ridgeCyber = new THREE.Color(0xa78bfa);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.getTerrainHeight(x, z);
      pos.setY(i, y);

      // Cyber-grid taktiki poliqon relyef rəngləndirməsi
      if (Math.abs(x) < 12 && z > -50 && z < 30) {
        tmpColor.copy(laneCyber);
      } else if (y < 0.8) {
        tmpColor.copy(flatCyber);
      } else if (y < 6.5) {
        tmpColor.copy(flatCyber).lerp(slopeCyber, smoothstep(0.8, 6.5, y));
      } else {
        tmpColor.copy(slopeCyber).lerp(ridgeCyber, smoothstep(6.5, 12.5, y));
      }

      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const cyberTex = this._createCyberGridTextures();
    const terrainMat = new THREE.MeshStandardMaterial({
      map: cyberTex.map,
      emissiveMap: cyberTex.emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.62,
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.28,
    });

    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.collisionGroup.add(terrainMesh);
    this.shootableMeshes.push(terrainMesh);

    // Təlim poliqonu neon məsafə xətləri (10m, 25m, 45m)
    const rangeStripMat = new THREE.MeshStandardMaterial({
      color: 0x00f5d4,
      emissive: 0x00f5d4,
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.3,
    });
    [-10, -25, -45].forEach((z) => {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(24, 0.04, 0.24),
        rangeStripMat
      );
      strip.position.set(0, 0.03, z);
      strip.receiveShadow = true;
      this.visualGroup.add(strip);
    });
  }

  _addSolidBox(w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0, parent = this.collisionGroup) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    this.shootableMeshes.push(mesh);
    return mesh;
  }

  _buildBoundaryWalls() {
    const half = 128;
    const h = 14;
    this._addSolidBox(260, h, 3, 0, h / 2, -half, this.mats.darkConcrete);
    this._addSolidBox(260, h, 3, 0, h / 2, half, this.mats.darkConcrete);
    this._addSolidBox(3, h, 260, -half, h / 2, 0, this.mats.darkConcrete);
    this._addSolidBox(3, h, 260, half, h / 2, 0, this.mats.darkConcrete);
  }

  /**
   * Fərqli hündürlüklərdə 4 ədəd hərbi müşahidə qülləsi
   */
  _buildFourWatchtowers() {
    // 1. Oyunçunun yaxınlığında qalxıla bilən snayper qülləsi (4.5m)
    this._buildWatchtower(-20, 14, 4.5, 0, true);
    // 2. Sağ orta məsafə müşahidə qülləsi (7.0m, rampa ilə)
    this._buildWatchtower(30, -24, 7.0, Math.PI, true);
    // 3. Sol təpə müşahidə qülləsi (9.5m)
    this._buildWatchtower(-48, -64, 9.5, Math.PI / 6, false);
    // 4. Sağ uzaq yüksək qüllə (12.0m)
    this._buildWatchtower(50, -78, 12.0, -Math.PI / 5, false);
  }

  _buildWatchtower(x, z, deckHeight, rotY = 0, hasRamp = false) {
    const groundY = this.getTerrainHeight(x, z);
    const tower = new THREE.Group();
    tower.position.set(x, groundY, z);
    tower.rotation.y = rotY;

    const w = 6.4;
    const legOff = w / 2 - 0.35;

    // Beton bünövrə (maili təpədə boşluq qalmaması üçün dərin)
    this._addSolidBox(w + 1.2, 3.0, w + 1.2, 0, -1.2, 0, this.mats.darkConcrete, 0, 0, 0, tower);

    // 4 əsas polad ayaq (dam dayağı ilə birlikdə)
    const totalPillarH = deckHeight + 3.2;
    [
      [-legOff, -legOff],
      [legOff, -legOff],
      [-legOff, legOff],
      [legOff, legOff],
    ].forEach(([lx, lz]) => {
      this._addSolidBox(0.45, totalPillarH, 0.45, lx, totalPillarH / 2, lz, this.mats.steel, 0, 0, 0, tower);
    });

    // Qüllə platforması (Deck)
    this._addSolidBox(w, 0.4, w, 0, deckHeight, 0, this.mats.wood, 0, 0, 0, tower);

    // Məhəccərlər (Railings) — rampa tərəfində giriş boşluğu buraxılır
    const railY = deckHeight + 0.75;
    this._addSolidBox(w, 1.1, 0.22, 0, railY, -w / 2 + 0.12, this.mats.rustSteel, 0, 0, 0, tower);
    this._addSolidBox(w, 1.1, 0.22, 0, railY, w / 2 - 0.12, this.mats.rustSteel, 0, 0, 0, tower);
    this._addSolidBox(0.22, 1.1, w, -w / 2 + 0.12, railY, 0, this.mats.rustSteel, 0, 0, 0, tower);
    if (!hasRamp) {
      this._addSolidBox(0.22, 1.1, w, w / 2 - 0.12, railY, 0, this.mats.rustSteel, 0, 0, 0, tower);
    } else {
      // Giriş üçün sağ tərəfdə qısa hissə + uzun rampa
      this._addSolidBox(0.22, 1.1, 2.6, w / 2 - 0.12, railY, -1.8, this.mats.rustSteel, 0, 0, 0, tower);
      const rampLen = deckHeight * 2.55;
      const angle = Math.asin(Math.min(0.95, deckHeight / rampLen));
      const horizSpan = Math.cos(angle) * rampLen;
      this._addSolidBox(
        rampLen,
        0.35,
        2.6,
        w / 2 + horizSpan / 2 - 0.1,
        deckHeight / 2,
        1.5,
        this.mats.concrete,
        0,
        0,
        -angle,
        tower
      );
    }

    // Ara mərtəbə dəstək tirləri (visual)
    const midY = deckHeight * 0.5;
    this._addSolidBox(w - 0.4, 0.2, 0.2, 0, midY, -legOff, this.mats.steel, 0, 0, 0, tower);
    this._addSolidBox(w - 0.4, 0.2, 0.2, 0, midY, legOff, this.mats.steel, 0, 0, 0, tower);

    // Dam örtüyü (Roof canopy)
    this._addSolidBox(w + 0.9, 0.24, w + 0.9, 0, deckHeight + 3.2, 0, this.mats.rustSteel, 0.06, 0, 0, tower);

    this.mapObstacles.push({ x, z, w, d: w, rotY, kind: 'tower' });
    this.collisionGroup.add(tower);
  }

  /**
   * Hərbi beton sığınacaqlar (Bunkers)
   */
  _buildBunkers() {
    this._buildBunker(-8, -14, 0.12);
    this._buildBunker(14, -18, -0.25);
    this._buildBunker(-26, -38, 0.42);
  }

  _buildBunker(x, z, rotY) {
    const y = this.getTerrainHeight(x, z);
    const bunker = new THREE.Group();
    bunker.position.set(x, y, z);
    bunker.rotation.y = rotY;

    // Bünövrə döşəməsi
    this._addSolidBox(8.4, 1.4, 6.4, 0, -0.5, 0, this.mats.darkConcrete, 0, 0, 0, bunker);
    // Dam plitəsi
    this._addSolidBox(8.8, 0.6, 6.8, 0, 3.1, 0, this.mats.concrete, 0, 0, 0, bunker);

    // Ön divar (atəş yarığı - firing slit ilə)
    this._addSolidBox(8.4, 1.3, 0.55, 0, 0.75, -2.9, this.mats.concrete, 0, 0, 0, bunker);
    this._addSolidBox(8.4, 0.85, 0.55, 0, 2.55, -2.9, this.mats.concrete, 0, 0, 0, bunker);
    this._addSolidBox(0.9, 0.8, 0.55, -3.75, 1.75, -2.9, this.mats.concrete, 0, 0, 0, bunker);
    this._addSolidBox(0.9, 0.8, 0.55, 3.75, 1.75, -2.9, this.mats.concrete, 0, 0, 0, bunker);
    this._addSolidBox(0.6, 0.8, 0.55, 0, 1.75, -2.9, this.mats.concrete, 0, 0, 0, bunker);

    // Yan divarlar
    this._addSolidBox(0.55, 2.8, 6.0, -3.9, 1.5, 0, this.mats.concrete, 0, 0, 0, bunker);
    this._addSolidBox(0.55, 2.8, 6.0, 3.9, 1.5, 0, this.mats.concrete, 0, 0, 0, bunker);

    // Arxa divar (giriş qapısı boşluğu ilə)
    this._addSolidBox(2.8, 2.8, 0.55, -2.8, 1.5, 2.9, this.mats.concrete, 0, 0, 0, bunker);
    this._addSolidBox(2.8, 2.8, 0.55, 2.8, 1.5, 2.9, this.mats.concrete, 0, 0, 0, bunker);
    this._addSolidBox(2.8, 0.65, 0.55, 0, 2.58, 2.9, this.mats.concrete, 0, 0, 0, bunker);

    // Giriş qarşısında qum kisələri
    this._addSolidBox(3.4, 1.0, 1.0, 0, 0.5, 4.6, this.mats.sandbag, 0, 0, 0, bunker);

    this.mapObstacles.push({ x, z, w: 8.6, d: 6.6, rotY, kind: 'bunker' });
    this.collisionGroup.add(bunker);
  }

  /**
   * PUBG üslubunda qabırğalı yük konteynerləri və taktiki sipərlər
   */
  _buildContainersAndCover() {
    // Alt sıra konteynerlər
    this._buildContainer(18, 0, 4, 0.18, 0x9b2c2c); // Qırmızı
    this._buildContainer(22.5, 0, 5.2, 0.18, 0x2b5b84); // Mavi
    this._buildContainer(20.2, 2.75, 4.6, -0.08, 0x4b5d3b); // Üst-üstə hərbi yaşıl

    this._buildContainer(-18, 0, -28, -0.35, 0xb86f28); // Narıncı
    this._buildContainer(-13, 0, -32, 0.1, 0x2b5b84); // Mavi
    this._buildContainer(6, 0, -40, 1.35, 0x9b2c2c); // Qırmızı (enli maneə)
    this._buildContainer(-30, 0, 2, 0.55, 0x4b5d3b); // Yaşıl

    // Konteynerlərin yanına çıxmaq üçün taxta yeşiklər və rampa
    const crates = [
      [2.2, 1.4, 2.2, 14.5, 0.7, 3.0],
      [2.0, 2.5, 2.0, 14.8, 1.25, 5.4],
      [2.4, 1.8, 2.4, -4.5, 0.9, -22],
      [2.4, 1.8, 2.4, 8.5, 0.9, -28],
    ];
    crates.forEach(([w, h, d, cx, cy, cz], idx) => {
      const ty = this.getTerrainHeight(cx, cz);
      this._addSolidBox(w, h, d, cx, ty + cy, cz, idx % 2 === 0 ? this.mats.wood : this.mats.sandbag);
    });

    // Qum kisəsi səngərləri
    this._addSolidBox(6.5, 1.15, 1.2, 0, 0.55, 4, this.mats.sandbag);
    this._addSolidBox(5.5, 1.25, 1.2, -10, 0.6, -4, this.mats.sandbag, 0, 0.25, 0);
    this._addSolidBox(5.5, 1.25, 1.2, 10, 0.6, -6, this.mats.sandbag, 0, -0.22, 0);
  }

  _buildContainer(x, yOffset, z, rotY, hexColor) {
    const groundY = this.getTerrainHeight(x, z);
    const group = new THREE.Group();
    group.position.set(x, groundY + yOffset, z);
    group.rotation.y = rotY;

    const w = 2.6;
    const h = 2.75;
    const len = 6.4;
    if (yOffset === 0) {
      this.mapObstacles.push({ x, z, w, d: len, rotY, kind: 'container' });
    }

    const bodyMat = new THREE.MeshStandardMaterial({
      color: hexColor,
      roughness: 0.62,
      metalness: 0.45,
    });

    // Əsas konteyner gövdəsi
    this._addSolidBox(w, h, len, 0, h / 2, 0, bodyMat, 0, 0, 0, group);

    // Yan qabırğa detalları (visual)
    for (let pz = -2.6; pz <= 2.6; pz += 0.65) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, h - 0.3, 0.14), bodyMat);
      rib.position.set(0, h / 2, pz);
      rib.castShadow = true;
      rib.receiveShadow = true;
      group.add(rib);
    }

    // Künc dayaqları
    [
      [-w / 2, -len / 2],
      [w / 2, -len / 2],
      [-w / 2, len / 2],
      [w / 2, len / 2],
    ].forEach(([cx, cz]) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, h + 0.04, 0.16), this.mats.steel);
      post.position.set(cx, h / 2, cz);
      group.add(post);
    });

    this.collisionGroup.add(group);
  }

  /**
   * Poliqon ətrafındakı təpələrdə 3D ağaclar
   */
  _buildTrees() {
    const treeCoords = [
      [-38, 22, 1.1],
      [-46, 8, 1.3],
      [-42, -12, 0.95],
      [-55, -28, 1.25],
      [-62, -46, 1.35],
      [-36, -54, 1.05],
      [-74, -70, 1.4],
      [-66, -92, 1.2],
      [-28, -88, 1.15],
      [-18, -74, 1.0],
      [38, 20, 1.2],
      [48, 2, 1.3],
      [44, -14, 1.0],
      [56, -34, 1.25],
      [64, -52, 1.35],
      [38, -58, 1.1],
      [72, -74, 1.4],
      [62, -96, 1.2],
      [26, -92, 1.15],
      [18, -76, 0.95],
      [-12, 48, 1.25],
      [16, 46, 1.15],
      [-44, 44, 1.3],
      [44, 42, 1.25],
      [-78, 16, 1.35],
      [78, -10, 1.3],
    ];

    treeCoords.forEach(([x, z, scale], idx) => {
      const y = this.getTerrainHeight(x, z);
      const trunkH = 3.2 * scale;

      // Gövdə toqquşma qrupundadır
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24 * scale, 0.36 * scale, trunkH, 8),
        this.mats.trunk
      );
      trunk.position.set(x, y + trunkH / 2 - 0.2, z);
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      this.collisionGroup.add(trunk);
      this.shootableMeshes.push(trunk);

      // Yarpaq tacı (çoxqatlı şam və ya enliyarpaq ağac)
      const foliageGroup = new THREE.Group();
      foliageGroup.position.set(x, y + trunkH - 0.3, z);

      if (idx % 3 === 0) {
        // Enliyarpaq ağac
        const c1 = new THREE.Mesh(
          new THREE.DodecahedronGeometry(2.1 * scale, 1),
          this.mats.foliageMid
        );
        c1.position.y = 1.2 * scale;
        const c2 = new THREE.Mesh(
          new THREE.DodecahedronGeometry(1.5 * scale, 1),
          this.mats.foliageDark
        );
        c2.position.set(0.8 * scale, 0.5 * scale, 0.5 * scale);
        c1.castShadow = true;
        c2.castShadow = true;
        foliageGroup.add(c1, c2);
      } else {
        // Şam ağacı (3 konus qatı)
        const tiers = [
          { r: 2.1, h: 3.0, y: 0.9, mat: this.mats.foliageDark },
          { r: 1.6, h: 2.6, y: 2.5, mat: this.mats.foliageMid },
          { r: 1.05, h: 2.1, y: 3.9, mat: this.mats.foliageDark },
        ];
        tiers.forEach((t) => {
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(t.r * scale, t.h * scale, 8),
            t.mat
          );
          cone.position.y = t.y * scale;
          cone.castShadow = true;
          cone.receiveShadow = true;
          foliageGroup.add(cone);
        });
      }

      this.visualGroup.add(foliageGroup);
    });
  }

  /**
   * Uzaq yüksəklikdə fırlanan çanaqlı Hərbi Radar Qülləsi
   */
  _buildRadarTower() {
    const rx = 0;
    const rz = -96;
    const groundY = this.getTerrainHeight(rx, rz);

    const tower = new THREE.Group();
    tower.position.set(rx, groundY, rz);

    // Beton bünövrə
    this._addSolidBox(9, 3.0, 9, 0, -1.0, 0, this.mats.darkConcrete, 0, 0, 0, tower);

    // 4 əsas karkas ayaq (14m hündürlük)
    const h = 14;
    const spread = 2.8;
    [
      [-spread, -spread],
      [spread, -spread],
      [-spread, spread],
      [spread, spread],
    ].forEach(([lx, lz]) => {
      this._addSolidBox(0.55, h, 0.55, lx, h / 2, lz, this.mats.steel, 0, 0, 0, tower);
    });

    // Üfüqi qüllə kəmərləri
    [4, 8, 12].forEach((ly) => {
      this._addSolidBox(spread * 2, 0.28, 0.28, 0, ly, -spread, this.mats.rustSteel, 0, 0, 0, tower);
      this._addSolidBox(spread * 2, 0.28, 0.28, 0, ly, spread, this.mats.rustSteel, 0, 0, 0, tower);
      this._addSolidBox(0.28, 0.28, spread * 2, -spread, ly, 0, this.mats.rustSteel, 0, 0, 0, tower);
      this._addSolidBox(0.28, 0.28, spread * 2, spread, ly, 0, this.mats.rustSteel, 0, 0, 0, tower);
    });

    // Üst radar kabinəsi və platforması
    this._addSolidBox(7.2, 0.5, 7.2, 0, h, 0, this.mats.concrete, 0, 0, 0, tower);
    this._addSolidBox(4.2, 2.6, 4.2, 0, h + 1.5, 0, this.mats.darkConcrete, 0, 0, 0, tower);

    // Fırlanan Parabolik Radar Çanağı
    this.radarDishPivot = new THREE.Group();
    this.radarDishPivot.position.set(0, h + 4.3, 0);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 2.2, 12), this.mats.steel);
    mast.position.y = -0.9;
    this.radarDishPivot.add(mast);

    // Parabolik çanaq (kəsilmiş sfera)
    const dishGeo = new THREE.SphereGeometry(2.7, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.42);
    const dishMat = new THREE.MeshStandardMaterial({
      color: 0xe2e6ea,
      roughness: 0.35,
      metalness: 0.6,
      side: THREE.DoubleSide,
    });
    const dish = new THREE.Mesh(dishGeo, dishMat);
    dish.rotation.x = Math.PI * 0.42;
    dish.castShadow = true;
    this.radarDishPivot.add(dish);

    // Çanaq mərkəzində vurula bilən radar nüvəsi
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xff922b,
      emissive: 0xff5500,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const radarCore = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 14), coreMat);
    radarCore.position.set(0, 0.35, 1.55);
    this.radarDishPivot.add(radarCore);

    const radarTargetObj = {
      id: 'radar-core',
      type: 'radar',
      group: radarCore,
      hitMesh: radarCore,
      basePos: radarCore.position.clone(),
      patrolAmp: 0,
      phase: 0,
      alive: true,
      respawnTimer: 0,
    };
    radarCore.userData.targetRef = radarTargetObj;
    dish.userData.targetRef = radarTargetObj;
    this.shootableMeshes.push(radarCore, dish);
    this.targets.push(radarTargetObj);

    // Üst fırlanan skaner çubuğu
    this.radarTopBar = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.3, 0.35), this.mats.radarWhite);
    this.radarTopBar.position.set(0, 2.5, 0);
    this.radarDishPivot.add(this.radarTopBar);

    // Yanıb-sönən qırmızı xəbərdarlıq mayakı
    this.radarBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff0000,
      emissiveIntensity: 2.2,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), this.radarBeaconMat);
    beacon.position.set(0, 2.9, 0);
    this.radarDishPivot.add(beacon);

    tower.add(this.radarDishPivot);
    this.collisionGroup.add(tower);
  }

  /**
   * Müxtəlif məsafələrdə partlayıcı çəlləklər və nişan lövhələri
   */
  _buildTargetsAndBarrels() {
    const configs = [
      { type: 'barrel', x: 7, z: -20, yOff: 0, patrol: 0 },
      { type: 'barrel', x: -8, z: -28, yOff: 0, patrol: 0 },
      { type: 'target', x: 0, z: -25, yOff: 1.5, patrol: 0 },
      { type: 'target', x: 10, z: -45, yOff: 1.7, patrol: 4.5 },
      { type: 'barrel', x: 30, z: -24, yOff: 7.2, patrol: 0 }, // 2-ci qüllənin üstündə çəllək
      { type: 'target', x: -20, z: -56, yOff: 2.2, patrol: 5.0 },
      { type: 'barrel', x: -48, z: -64, yOff: 9.7, patrol: 0 }, // 3-cü qüllənin üstündə çəllək
      { type: 'target', x: 24, z: -68, yOff: 2.4, patrol: 5.5 },
    ];

    configs.forEach((cfg, idx) => {
      const y = this.getTerrainHeight(cfg.x, cfg.z) + cfg.yOff;
      const pos = new THREE.Vector3(cfg.x, y, cfg.z);
      if (cfg.type === 'barrel') {
        this._spawnBarrel(pos, `barrel-${idx}`);
      } else {
        this._spawnBullseyeTarget(pos, cfg.patrol, `target-${idx}`);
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

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.35, 16), redMat);
    body.position.y = 0.675;
    body.castShadow = true;
    body.receiveShadow = true;

    const topBand = new THREE.Mesh(new THREE.CylinderGeometry(0.495, 0.495, 0.12, 16), bandMat);
    topBand.position.y = 1.05;
    const botBand = new THREE.Mesh(new THREE.CylinderGeometry(0.495, 0.495, 0.12, 16), bandMat);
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

    const outerMat = new THREE.MeshStandardMaterial({ color: 0xe9ecef, roughness: 0.6 });
    const midMat = new THREE.MeshStandardMaterial({ color: 0x1c7ed6, roughness: 0.5 });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xf03e3e,
      emissive: 0x5c0a0a,
      emissiveIntensity: 0.5,
      roughness: 0.4,
    });

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.4, 10), this.mats.steel);
    post.position.y = -0.7;

    const board = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.12, 22), outerMat);
    board.rotation.x = Math.PI / 2;
    board.castShadow = true;

    const midRing = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.14, 22), midMat);
    midRing.rotation.x = Math.PI / 2;

    const bullseye = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 18), coreMat);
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
   * 5 ədəd 3D Düşmən Dronu (uzaq və hündür nöqtələrdə asılmış/yavaş patrul edən)
   */
  _buildEnemyDrones() {
    const droneConfigs = [
      // 1. Sağ orta qüllənin (#2) üstündə yavaş dövrə vuran dron
      { x: 30, z: -24, altAboveTerrain: 12.8, radiusX: 4.5, radiusZ: 3.5, speed: 0.35 },
      // 2. Sol hündür qüllənin (#3) üstündə asılmış və yavaş yellənən dron
      { x: -48, z: -64, altAboveTerrain: 15.5, radiusX: 2.0, radiusZ: 1.5, speed: 0.22 },
      // 3. Mərkəzi dərə/təpə üzərində yavaş patrul edən dron
      { x: 6, z: -62, altAboveTerrain: 11.5, radiusX: 9.0, radiusZ: 3.0, speed: 0.28 },
      // 4. Radar Qülləsinin yaxınlığında mühafizə dronu
      { x: -10, z: -88, altAboveTerrain: 17.5, radiusX: 6.5, radiusZ: 5.5, speed: 0.32 },
      // 5. Sağ uzaq 12m-lik qüllə (#4) və təpə üzərində yüksək dron
      { x: 48, z: -76, altAboveTerrain: 18.0, radiusX: 4.0, radiusZ: 4.0, speed: 0.25 },
    ];

    droneConfigs.forEach((cfg, idx) => {
      const baseTerrain = this.getTerrainHeight(cfg.x, cfg.z);
      const centerPos = new THREE.Vector3(cfg.x, baseTerrain + cfg.altAboveTerrain, cfg.z);
      this._spawnEnemyDrone(centerPos, cfg, idx);
    });
  }

  _spawnEnemyDrone(centerPos, cfg, idx) {
    const group = new THREE.Group();
    group.position.copy(centerPos);

    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x1e2229,
      metalness: 0.78,
      roughness: 0.32,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xd9480f,
      metalness: 0.4,
      roughness: 0.45,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff0000,
      emissiveIntensity: 1.8,
      roughness: 0.15,
    });
    const rotorMat = new THREE.MeshStandardMaterial({
      color: 0xced4da,
      transparent: true,
      opacity: 0.55,
      metalness: 0.6,
      roughness: 0.3,
    });

    // Mərkəzi dron gövdəsi
    const core = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.38, 1.35), chassisMat);
    core.castShadow = true;
    const topArmor = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.62, 0.22, 8), accentMat);
    topArmor.position.y = 0.28;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), eyeMat);
    eye.position.set(0, -0.05, 0.68);
    group.add(core, topArmor, eye);

    // 4 qol və fırlanan pər (Rotor)
    const rotors = [];
    const armAngles = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
    armAngles.forEach((ang) => {
      const armPivot = new THREE.Group();
      armPivot.rotation.y = ang;

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 1.45), chassisMat);
      arm.position.z = 0.78;
      armPivot.add(arm);

      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.22, 10), accentMat);
      pod.position.set(0, 0.1, 1.42);
      armPivot.add(pod);

      // Fırlanan pər qrupu
      const rotorGroup = new THREE.Group();
      rotorGroup.position.set(0, 0.24, 1.42);

      const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.02, 0.1), rotorMat);
      const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.95), rotorMat);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.01, 14), rotorMat);
      rotorGroup.add(blade1, blade2, disc);

      armPivot.add(rotorGroup);
      group.add(armPivot);
      rotors.push(rotorGroup);
    });

    this.scene.add(group);

    const droneTarget = {
      id: `drone-${idx}`,
      type: 'drone',
      group,
      hitMesh: core,
      basePos: centerPos.clone(),
      radiusX: cfg.radiusX,
      radiusZ: cfg.radiusZ,
      speed: cfg.speed,
      phase: idx * 1.35,
      rotors,
      alive: true,
      respawnTimer: 0,
    };

    core.userData.targetRef = droneTarget;
    topArmor.userData.targetRef = droneTarget;
    eye.userData.targetRef = droneTarget;
    eye.userData.isHeadshot = true;

    this.shootableMeshes.push(core, topArmor, eye);
    this._attachTargetHighlight(droneTarget, group, 0xff2a6d, 1.5, 3.8);
    this.targets.push(droneTarget);
    this.drones.push(droneTarget);
  }

  /**
   * Oyunçunun ətrafında 360 dərəcəlik dairəvi orbitdə fırlanan Vahid Çevrə Hədəfləri
   */
  _buildOrbitalTargets() {
    const orbitConfigs = [
      { radius: 28, alt: 6.5, angle: Math.PI / 4, speed: 0.085, color: 0x00e5ff },
      { radius: 34, alt: 8.2, angle: (3 * Math.PI) / 4, speed: 0.075, color: 0xff4dff },
      { radius: 30, alt: 7.0, angle: (5 * Math.PI) / 4, speed: 0.09, color: 0x00ff88 },
      { radius: 36, alt: 9.0, angle: (7 * Math.PI) / 4, speed: 0.08, color: 0xffd43b },
    ];

    orbitConfigs.forEach((cfg, idx) => {
      const group = new THREE.Group();
      const x = Math.cos(cfg.angle) * cfg.radius;
      const z = 16 - Math.sin(cfg.angle) * cfg.radius;
      const y = this.getTerrainHeight(x, z) + cfg.alt;
      group.position.set(x, y, z);

      const coreMat = new THREE.MeshStandardMaterial({
        color: cfg.color,
        emissive: cfg.color,
        emissiveIntensity: 1.15,
        metalness: 0.5,
        roughness: 0.2,
      });
      const ringMat = new THREE.MeshStandardMaterial({
        color: 0xe9ecef,
        metalness: 0.85,
        roughness: 0.25,
      });

      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 1), coreMat);
      core.castShadow = true;

      const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.06, 10, 28), ringMat);
      const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.28, 0.05, 10, 28), coreMat);
      ringB.rotation.x = Math.PI / 2;

      group.add(core, ringA, ringB);
      this.scene.add(group);

      const orbitTarget = {
        id: `orbit-${idx}`,
        type: 'orbit',
        missionId: 3,
        group,
        hitMesh: core,
        ringA,
        ringB,
        orbitRadius: cfg.radius,
        orbitAlt: cfg.alt,
        orbitStartAngle: cfg.angle,
        orbitSpeed: cfg.speed,
        alive: true,
        respawnTimer: Infinity,
      };

      core.userData.targetRef = orbitTarget;
      core.userData.isHeadshot = true;
      ringA.userData.targetRef = orbitTarget;
      ringB.userData.targetRef = orbitTarget;

      this.shootableMeshes.push(core, ringA, ringB);
      this._attachRobotToTarget(orbitTarget, group, { x: 0, y: 0.25, z: 0 }, 0.48, 'Idle');
      this._attachThermalAndAlert(orbitTarget, group);
      this._attachTargetHighlight(orbitTarget, group, cfg.color, 1.65, 4.0);
      this.targets.push(orbitTarget);
    });
  }

  /**
   * Hədəfə AWM 15x Termal Dürbün parıltısı (divar arxasından görünən) və Düşmən AI Lazeri əlavə edir.
   */
  _attachThermalAndAlert(targetObj, parentGroup) {
    const thermalMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff5500).multiplyScalar(2.6),
      transparent: true,
      opacity: 0.72,
      depthTest: false,
      depthWrite: false,
      wireframe: true,
      toneMapped: false,
    });
    const thermalMesh = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), thermalMat);
    thermalMesh.renderOrder = 999;
    thermalMesh.visible = false;
    parentGroup.add(thermalMesh);
    targetObj.thermalMesh = thermalMesh;

    // Düşmən AI Lazer xətti (səhv atəşdə oyunçuya yönəlir)
    const laserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, -1),
    ]);
    const laserMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xff2a2a).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.92,
      toneMapped: false,
    });
    const alertLaser = new THREE.Line(laserGeo, laserMat);
    alertLaser.frustumCulled = false;
    alertLaser.visible = false;
    this.scene.add(alertLaser);

    targetObj.alertActive = false;
    targetObj.alertTimer = 4.0;
    targetObj.alertLaser = alertLaser;
  }

  /**
   * Düşmən və hədəf 3D obyektlərinin üzərinə yavaşca fırlanan hədəf halqaları və PointLight əlavə edir.
   */
  _attachTargetHighlight(targetObj, parentGroup, colorHex = 0xff2a6d, ringRadius = 1.65, lightIntensity = 1.4) {
    const ringRig = new THREE.Group();
    ringRig.position.y = 0.72;

    const outerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.72,
      toneMapped: false,
    });
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(ringRadius, 0.028, 10, 44),
      outerMat
    );
    outerRing.rotation.x = Math.PI / 2 - 0.22;

    const innerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x00f5d4),
      transparent: true,
      opacity: 0.58,
      toneMapped: false,
    });
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(ringRadius * 0.76, 0.02, 8, 36),
      innerMat
    );
    innerRing.rotation.x = Math.PI / 2 + 0.26;
    innerRing.rotation.z = 0.3;

    ringRig.add(outerRing, innerRing);
    parentGroup.add(ringRig);

    const pointLight = new THREE.PointLight(colorHex, lightIntensity, 16, 1.5);
    pointLight.position.set(0, 1.85, 0.35);
    parentGroup.add(pointLight);

    targetObj.targetRingRig = ringRig;
    targetObj.outerTargetRing = outerRing;
    targetObj.innerTargetRing = innerRing;
    targetObj.targetLight = pointLight;
    targetObj.targetLightBaseIntensity = lightIntensity;
  }

  /**
   * RobotExpressive.glb düşmən robotunu klonlayıb hədəfə bərkidir.
   */
  _attachRobotToTarget(targetObj, parentGroup, offset = { x: 0, y: 0, z: 0 }, scale = 0.54, clipName = 'Idle') {
    const robotGLTF = this.assets?.robotGLTF;
    if (!robotGLTF) return;

    const robot = SkeletonUtils.clone(robotGLTF.scene);
    robot.scale.setScalar(scale);
    robot.position.set(offset.x, offset.y, offset.z);

    robot.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        child.userData.targetRef = targetObj;
        this.shootableMeshes.push(child);
      }
    });

    parentGroup.add(robot);

    const clips = robotGLTF.animations || [];
    const clip = THREE.AnimationClip.findByName(clips, clipName) || clips[0];
    if (clip) {
      const mixer = new THREE.AnimationMixer(robot);
      const action = mixer.clipAction(clip);
      action.time = Math.random() * clip.duration;
      action.play();
      this.robotMixers.push({ mixer, target: targetObj, robotRoot: robot });
    }
  }

  /**
   * Missiya 1 (Təlim): Yalnız 30°, 45°, 60° bucaqlarında 3 yaxın təlim hədəfi
   */
  _buildMission1Targets() {
    const configs = [
      // Başlanğıc mövqeyindən (0,0,16) dəqiq 30°, 45°, 60° yüksəliş bucaqları
      { x: -15, y: 15.4, z: -6, fixedAngleDeg: 30, color: 0x00ff88 },
      { x: 0, y: 22.0, z: -6, fixedAngleDeg: 45, color: 0xffd43b },
      { x: 12, y: 31.2, z: 2.5, fixedAngleDeg: 60, color: 0xff6b6b },
    ];

    configs.forEach((cfg, idx) => {
      const group = new THREE.Group();
      group.position.set(cfg.x, cfg.y, cfg.z);

      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x222831,
        metalness: 0.8,
        roughness: 0.3,
      });
      const glowMat = new THREE.MeshStandardMaterial({
        color: cfg.color,
        emissive: cfg.color,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      });

      const board = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.2, 24), frameMat);
      board.rotation.x = Math.PI / 2;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.08, 10, 28), glowMat);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.26, 20), glowMat);
      core.rotation.x = Math.PI / 2;

      group.add(board, ring, core);
      this.scene.add(group);

      const m1Target = {
        id: `m1-${idx}`,
        type: 'training',
        missionId: 1,
        fixedAngleDeg: cfg.fixedAngleDeg,
        group,
        hitMesh: core,
        basePos: group.position.clone(),
        patrolAmp: 1.5,
        phase: idx * 2.1,
        alive: true,
        respawnTimer: Infinity,
      };

      board.userData.targetRef = m1Target;
      ring.userData.targetRef = m1Target;
      core.userData.targetRef = m1Target;
      core.userData.isHeadshot = true;

      this.shootableMeshes.push(board, ring, core);
      this._attachRobotToTarget(m1Target, group, { x: 0, y: -1.15, z: 0.4 }, 0.56, 'Walking');
      this._attachThermalAndAlert(m1Target, group);
      this._attachTargetHighlight(m1Target, group, cfg.color, 1.55, 3.8);
      this.targets.push(m1Target);
    });
  }

  /**
   * Missiya 2 (Yüksəklik): Hündür qüllələrin üstündə 3 ədəd Radar Modulu
   */
  _buildMission2TowerRadars() {
    const towerCoords = [
      { x: 30, z: -24, roofOff: 10.9 },  // Qüllə #2 (7.0m + 3.2m dam + 0.7)
      { x: -48, z: -64, roofOff: 13.4 }, // Qüllə #3 (9.5m + dam)
      { x: 50, z: -78, roofOff: 15.9 },  // Qüllə #4 (12.0m + dam)
    ];

    towerCoords.forEach((cfg, idx) => {
      const ty = this.getTerrainHeight(cfg.x, cfg.z);
      const group = new THREE.Group();
      group.position.set(cfg.x, ty + cfg.roofOff, cfg.z);

      const dishPivot = new THREE.Group();
      const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.28, 1.4, 10),
        this.mats.steel
      );
      const dish = new THREE.Mesh(
        new THREE.SphereGeometry(1.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
        this.mats.radarWhite
      );
      dish.rotation.x = Math.PI * 0.42;
      dish.position.y = 0.8;

      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x00b4ff,
        emissive: 0x0088ff,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      });
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 14), coreMat);
      core.position.set(0, 1.0, 0.9);

      dishPivot.add(dish, core);
      group.add(stand, dishPivot);
      this.scene.add(group);

      const radarTarget = {
        id: `m2-radar-${idx}`,
        type: 'towerRadar',
        missionId: 2,
        group,
        dishPivot,
        hitMesh: core,
        alive: true,
        respawnTimer: Infinity,
      };

      dish.userData.targetRef = radarTarget;
      core.userData.targetRef = radarTarget;
      core.userData.isHeadshot = true;

      this.shootableMeshes.push(dish, core);
      this._attachRobotToTarget(radarTarget, group, { x: 1.55, y: -0.65, z: 0 }, 0.52, 'Walking');
      this._attachThermalAndAlert(radarTarget, group);
      this._attachTargetHighlight(radarTarget, group, 0x00f5d4, 1.85, 4.2);
      this.targets.push(radarTarget);
    });
  }

  /**
   * Missiya 4 (Boss Döyüşü): Səmada dövrə vuran nəhəng Komanda Dirijablı (3 enerji generatoru ilə)
   */
  _buildBossAirship() {
    const airship = new THREE.Group();
    this.bossAirship = airship;

    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      metalness: 0.65,
      roughness: 0.38,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xc92a2a,
      metalness: 0.45,
      roughness: 0.45,
    });
    const gondolaMat = new THREE.MeshStandardMaterial({
      color: 0x1e2228,
      metalness: 0.78,
      roughness: 0.3,
    });

    // Nəhəng Dirijabl Gövdəsi (~28m uzunluq)
    const hullGeo = new THREE.SphereGeometry(4.2, 28, 20);
    hullGeo.scale(3.3, 1.0, 1.0);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.castShadow = true;
    airship.add(hull);

    // Zirehli kəmərlər
    [-7, 0, 7].forEach((x) => {
      const band = new THREE.Mesh(new THREE.TorusGeometry(3.85, 0.22, 10, 28), trimMat);
      band.rotation.y = Math.PI / 2;
      band.position.x = x;
      const scaleF = x === 0 ? 1.12 : 0.92;
      band.scale.set(scaleF, scaleF, 1);
      airship.add(band);
    });

    // Quyruq stabilizatorları
    const topFin = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 0.28), trimMat);
    topFin.position.set(-10.5, 3.6, 0);
    const leftFin = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 3.2), trimMat);
    leftFin.position.set(-10.5, 0, 3.2);
    const rightFin = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 3.2), trimMat);
    rightFin.position.set(-10.5, 0, -3.2);
    airship.add(topFin, leftFin, rightFin);

    // Alt Komanda Gondolası
    const gondola = new THREE.Mesh(new THREE.BoxGeometry(9.5, 2.2, 2.8), gondolaMat);
    gondola.position.set(0.5, -4.6, 0);
    airship.add(gondola);

    // Yan fırlanan pərlər
    [-2.4, 2.4].forEach((zOff) => {
      const propPivot = new THREE.Group();
      propPivot.position.set(-1.5, -4.4, zOff);
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.4, 0.28), trimMat);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.28, 2.4), trimMat);
      propPivot.add(b1, b2);
      airship.add(propPivot);
      this.bossProps.push(propPivot);
    });

    // Zirehli Komanda Kreyseri qanadları
    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.35, 4.6), gondolaMat);
      wing.position.set(1.2, -1.2, side * 5.2);
      wing.rotation.y = side * 0.18;
      airship.add(wing);
    });

    // 3 Enerji Qalxanı Generatoru (sin θ, cos θ, tan θ)
    const genSpecs = [
      { id: 'boss-gen-0', trigMode: 'sin', shieldName: 'SIN θ ENERJİ QALXANI', pos: new THREE.Vector3(10.5, -1.8, 0), color: 0x00e5ff },
      { id: 'boss-gen-1', trigMode: 'cos', shieldName: 'COS θ ENERJİ QALXANI', pos: new THREE.Vector3(0.5, -6.2, 0), color: 0xff4d4f },
      { id: 'boss-gen-2', trigMode: 'tan', shieldName: 'TAN θ ENERJİ QALXANI', pos: new THREE.Vector3(-9.5, -1.8, 0), color: 0xff922b },
    ];

    genSpecs.forEach((gs) => {
      const genGroup = new THREE.Group();
      genGroup.position.copy(gs.pos);

      const coreMat = new THREE.MeshStandardMaterial({
        color: gs.color,
        emissive: gs.color,
        emissiveIntensity: 1.7,
        roughness: 0.18,
      });
      const shieldMat = new THREE.MeshBasicMaterial({
        color: gs.color,
        transparent: true,
        opacity: 0.24,
        wireframe: true,
        toneMapped: false,
      });
      const cageMat = new THREE.MeshStandardMaterial({
        color: 0xe9ecef,
        metalness: 0.85,
        roughness: 0.25,
      });

      const core = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 16), coreMat);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.1, 10, 24), cageMat);
      const shieldDome = new THREE.Mesh(new THREE.IcosahedronGeometry(1.92, 1), shieldMat);
      genGroup.add(core, ring, shieldDome);
      airship.add(genGroup);

      const genTarget = {
        id: gs.id,
        type: 'bossGen',
        trigMode: gs.trigMode,
        shieldName: gs.shieldName,
        missionId: 4,
        group: genGroup,
        hitMesh: core,
        ring,
        shieldDome,
        alive: true,
        respawnTimer: Infinity,
      };

      core.userData.targetRef = genTarget;
      core.userData.isHeadshot = true;
      ring.userData.targetRef = genTarget;
      shieldDome.userData.targetRef = genTarget;

      this.shootableMeshes.push(core, ring, shieldDome);
      this._attachThermalAndAlert(genTarget, genGroup);
      this.targets.push(genTarget);
    });

    airship.position.set(0, 36, -42);
    this.scene.add(airship);
  }

  /**
   * Aktiv missiyaya uyğun hədəfləri açır, digər missiya hədəflərini gizlədir.
   */
  setActiveMission(missionNum) {
    this.activeMission = missionNum;
    if (missionNum === 4) {
      this.bossAngle = 0;
    }
    if (this.bossAirship) {
      this.bossAirship.visible = missionNum === 4;
    }

    for (const t of this.targets) {
      t.alertActive = false;
      t.alertTimer = 4.0;
      if (t.alertLaser) t.alertLaser.visible = false;
      if (t.missionId) {
        const match = t.missionId === missionNum;
        t.alive = match;
        t.group.visible = match;
        if (t.targetLight) t.targetLight.visible = match;
        t.respawnTimer = Infinity;
      } else {
        // Arxa plan əyləncə çəlləkləri/hədəfləri: diqqəti yayındırmamaq üçün gizli saxla
        t.alive = false;
        t.group.visible = false;
        if (t.targetLight) t.targetLight.visible = false;
        t.respawnTimer = Infinity;
      }
    }
    this.setThermalVision(this.thermalActive);
  }

  /**
   * AWM 15x Termal Dürbün aktiv olduqda bütün canlı hədəfləri divar arxasından işıqlandırır.
   */
  setThermalVision(active) {
    this.thermalActive = Boolean(active);
    for (const t of this.targets) {
      if (t.thermalMesh) {
        t.thermalMesh.visible = this.thermalActive && t.alive && t.group.visible;
      }
    }
  }

  /**
   * Səhv atəşdən sonra səsə reaksiya verən ən yaxın düşməni həyəcanlandırır (4s əks-hücum).
   */
  triggerEnemyAlert(playerPos) {
    if (this.proceduralTargets.length > 0) return false;
    const candidates = this.targets.filter(
      (t) => t.alive && t.missionId === this.activeMission && t.alertLaser
    );
    if (candidates.length === 0) return false;

    let closest = null;
    let bestDist = Infinity;
    for (const t of candidates) {
      t.hitMesh.getWorldPosition(this._aiTargetPos);
      const d = this._aiTargetPos.distanceTo(playerPos);
      if (!t.alertActive && d < bestDist) {
        bestDist = d;
        closest = t;
      }
    }

    const picked = closest || candidates[0];
    const wasActive = picked.alertActive;
    picked.alertActive = true;
    if (!wasActive) {
      picked.alertTimer = 4.0;
    }
    return !wasActive;
  }

  resetAlerts() {
    for (const t of this.targets) {
      t.alertActive = false;
      t.alertTimer = 4.0;
      if (t.alertLaser) t.alertLaser.visible = false;
    }
  }

  getMissionProgress(missionNum) {
    if (this.proceduralTargets.length > 0) {
      const mandatoryList = this.proceduralTargets.filter((t) => t.mandatory);
      const total = mandatoryList.length;
      const remaining = mandatoryList.filter((t) => t.alive).length;
      return { total, destroyed: total - remaining, remaining };
    }
    const list = this.targets.filter((t) => t.missionId === missionNum);
    const total = list.length;
    const remaining = list.filter((t) => t.alive).length;
    return { total, destroyed: total - remaining, remaining };
  }

  clearProceduralMission() {
    for (const pt of this.proceduralTargets) {
      if (pt.alertLaser) {
        this.scene.remove(pt.alertLaser);
        pt.alertLaser.geometry.dispose();
        pt.alertLaser.material.dispose();
      }
      const tIdx = this.targets.indexOf(pt);
      if (tIdx !== -1) this.targets.splice(tIdx, 1);
    }

    // Köhnə AnimationMixer resurslarını tam azad et (skelet sızmasının qarşısını almaq üçün)
    this.robotMixers = this.robotMixers.filter((m) => {
      if (this.proceduralTargets.includes(m.target)) {
        m.mixer.stopAllAction();
        if (m.robotRoot) m.mixer.uncacheRoot(m.robotRoot);
        return false;
      }
      return true;
    });

    // Müvəqqəti şüa, plazma, hissəcik və üzən xal pop-up resurslarını təmizlə
    for (const tr of this.tracers) {
      this.scene.remove(tr.mesh);
      tr.mesh.geometry?.dispose?.();
      tr.mesh.material?.dispose?.();
    }
    this.tracers = [];
    for (const pb of this.plasmaBolts) {
      this.scene.remove(pb.mesh);
      pb.mesh.geometry?.dispose?.();
      pb.mesh.material?.dispose?.();
    }
    this.plasmaBolts = [];
    for (const pop of this.scorePopups) {
      this.scene.remove(pop.sprite);
      pop.sprite.material.map?.dispose?.();
      pop.sprite.material?.dispose?.();
    }
    this.scorePopups = [];
    this.particleSystem.clearAll();

    this.shootableMeshes = this.shootableMeshes.filter(
      (mesh) => !this.proceduralTargets.includes(mesh.userData?.targetRef)
    );

    while (this.proceduralGroup.children.length > 0) {
      const rootChild = this.proceduralGroup.children[0];
      rootChild.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose?.();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m?.dispose?.());
          } else {
            obj.material?.dispose?.();
          }
        } else if (obj.isLight) {
          obj.dispose?.();
        }
      });
      this.proceduralGroup.remove(rootChild);
    }
    this.proceduralTargets = [];
    this.selectedTargetId = null;
  }

  /**
   * Sonsuz prosedural missiyanın əsas və yan düşmənlərini 3D səhnədə yaradır.
   */
  loadProceduralMission(missionData, playerBasePos = new THREE.Vector3(0, 0, 16)) {
    this.clearProceduralMission();
    this.activeMission = missionData.level;

    // Köhnə statik hədəfləri gizlət
    if (this.bossAirship) this.bossAirship.visible = false;
    for (const t of this.targets) {
      t.alive = false;
      t.group.visible = false;
      t.alertActive = false;
      if (t.alertLaser) t.alertLaser.visible = false;
    }

    missionData.targets.forEach((spec, idx) => {
      const group = new THREE.Group();
      const tx = THREE.MathUtils.clamp(spec.worldPos.x, -108, 108);
      const tz = THREE.MathUtils.clamp(spec.worldPos.z, -108, 108);
      const terrainY = this.getTerrainHeight(tx, tz);
      const ty = Math.max(terrainY + 1.4, (playerBasePos?.y || 0) + spec.worldPos.yOffset);

      group.position.set(tx, ty, tz);

      const isSide = spec.role === 'side';
      const coreColor = isSide
        ? spec.mandatory
          ? 0xffb703
          : 0x00f5d4
        : spec.kind === 'boss'
          ? 0xff2a6d
          : 0xff2a6d;

      // Dayaq platforması / qüllə özülü (kənardakı düşmən havada asılı qalmasın deyə)
      if (!isSide || spec.kind !== 'drone') {
        const pillarH = Math.max(0.5, ty - terrainY);
        const pillarMat = new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          metalness: 0.72,
          roughness: 0.38,
        });
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, 0.75, pillarH, 10),
          pillarMat
        );
        pillar.position.y = -pillarH / 2;
        pillar.castShadow = true;
        group.add(pillar);
      }

      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        metalness: 0.82,
        roughness: 0.25,
      });
      const coreMat = new THREE.MeshStandardMaterial({
        color: coreColor,
        emissive: coreColor,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      });

      const baseRing = new THREE.Mesh(
        new THREE.TorusGeometry(isSide ? 1.15 : 1.55, 0.08, 10, 28),
        frameMat
      );
      baseRing.rotation.x = Math.PI / 2;

      const core = new THREE.Mesh(
        isSide ? new THREE.OctahedronGeometry(0.62, 0) : new THREE.SphereGeometry(0.95, 16, 16),
        coreMat
      );
      core.position.y = isSide ? 0.55 : 0.75;
      core.castShadow = true;

      // Aktiv Seçim Halqası (Oyunçu 3D və ya Minimapdan seçdikdə parlayır)
      const selMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x38bdf8).multiplyScalar(2.4),
        transparent: true,
        opacity: 0.92,
        toneMapped: false,
      });
      const selectionRing = new THREE.Mesh(
        new THREE.TorusGeometry(isSide ? 1.65 : 2.15, 0.07, 10, 32),
        selMat
      );
      selectionRing.rotation.x = Math.PI / 2;
      selectionRing.position.y = 0.2;
      selectionRing.visible = false;

      group.add(baseRing, core, selectionRing);

      // Məcburi yan düşmən varsa, əsas hədəfdə qoruyucu Enerji Qalxanı göstər
      let shieldDome = null;
      if (spec.shielded) {
        const shieldMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.28,
          wireframe: true,
          toneMapped: false,
        });
        shieldDome = new THREE.Mesh(new THREE.IcosahedronGeometry(2.45, 1), shieldMat);
        shieldDome.position.y = 0.75;
        group.add(shieldDome);
      }

      this.proceduralGroup.add(group);

      const procTarget = {
        id: spec.id,
        type: 'procedural',
        role: spec.role,
        mandatory: spec.mandatory,
        kind: spec.kind,
        name: spec.name,
        missionId: missionData.level,
        group,
        hitMesh: core,
        selectionRing,
        shieldDome,
        shieldLocked: Boolean(spec.shielded),
        basePos: group.position.clone(),
        patrolAmp: spec.patrolAmp || 0,
        phase: idx * 1.9,
        mathSpec: spec.mathSpec,
        alive: true,
        respawnTimer: Infinity,
      };

      baseRing.userData.targetRef = procTarget;
      core.userData.targetRef = procTarget;
      core.userData.isHeadshot = true;
      if (shieldDome) shieldDome.userData.targetRef = procTarget;

      this.shootableMeshes.push(baseRing, core);
      if (shieldDome) this.shootableMeshes.push(shieldDome);

      this._attachRobotToTarget(
        procTarget,
        group,
        { x: 0, y: 0.08, z: 0.55 },
        isSide ? 0.52 : 0.65,
        spec.patrolAmp > 0 ? 'Walking' : 'Idle'
      );
      this._attachThermalAndAlert(procTarget, group);
      this._attachTargetHighlight(
        procTarget,
        group,
        coreColor,
        isSide ? 1.45 : 1.95,
        isSide ? 4.2 : 5.5
      );
      this.targets.push(procTarget);
      this.proceduralTargets.push(procTarget);
    });

    // İlk aktiv hədəfi seç (məcburi yan düşmən varsa o, yoxsa əsas hədəf)
    const firstTarget =
      this.proceduralTargets.find((t) => t.role === 'side' && t.mandatory) ||
      this.proceduralTargets.find((t) => t.role === 'primary') ||
      this.proceduralTargets[0];
    if (firstTarget) {
      this.setSelectedTarget(firstTarget.id);
    }

    this.setThermalVision(this.thermalActive);
  }

  setSelectedTarget(targetId) {
    this.selectedTargetId = targetId;
    for (const pt of this.proceduralTargets) {
      if (pt.selectionRing) {
        pt.selectionRing.visible = pt.alive && pt.id === targetId;
      }
    }
  }

  getSelectedTarget() {
    return (
      this.proceduralTargets.find((t) => t.id === this.selectedTargetId && t.alive) ||
      this.proceduralTargets.find((t) => t.alive && t.role === 'side' && t.mandatory) ||
      this.proceduralTargets.find((t) => t.alive) ||
      null
    );
  }

  getProceduralProgress() {
    const sides = this.proceduralTargets.filter((t) => t.role === 'side');
    const primaries = this.proceduralTargets.filter((t) => t.role === 'primary');
    const mandatorySidesAlive = sides.filter((t) => t.mandatory && t.alive).length;
    const mandatorySidesTotal = sides.filter((t) => t.mandatory).length;
    const killedSide = sides.filter((t) => !t.alive).length;
    const killedPrimary = primaries.filter((t) => !t.alive).length;
    const remainingMandatory = this.proceduralTargets.filter((t) => t.mandatory && t.alive).length;
    return {
      totalSide: sides.length,
      killedSide,
      mandatorySidesTotal,
      mandatorySidesAlive,
      totalPrimary: primaries.length,
      killedPrimary,
      remainingMandatory,
      missionComplete: primaries.length > 0 && killedPrimary === primaries.length,
    };
  }

  triggerBossDestruction() {
    if (!this.bossAirship) return;
    const center = this.bossAirship.position.clone();
    this.spawnExplosion(center, 3.0);
    this.spawnExplosion(center.clone().add(new THREE.Vector3(7, 1, 2)), 2.2);
    this.spawnExplosion(center.clone().add(new THREE.Vector3(-7, -1, -2)), 2.2);
    this.bossAirship.visible = false;
  }

  /**
   * Hədəfə, çəlləyə, drona və ya radar nüvəsinə dəymə
   */
  hitTarget(targetObj, hitPoint, isBullseye = false) {
    if (!targetObj.alive) return { hit: false, exploded: false };

    if (targetObj.shieldLocked) {
      const center = targetObj.hitMesh.getWorldPosition(new THREE.Vector3());
      this.spawnImpactSparks(center, 0x38bdf8, 16);
      return { hit: false, blockedByShield: true, type: targetObj.type };
    }

    targetObj.alive = false;
    targetObj.group.visible = false;
    targetObj.alertActive = false;
    if (targetObj.targetLight) targetObj.targetLight.visible = false;
    if (targetObj.alertLaser) targetObj.alertLaser.visible = false;
    if (targetObj.thermalMesh) targetObj.thermalMesh.visible = false;

    if (targetObj.type === 'procedural') {
      targetObj.respawnTimer = Infinity;
      const center = targetObj.hitMesh.getWorldPosition(new THREE.Vector3());
      this.spawnExplosion(center, targetObj.role === 'primary' ? 2.1 : 1.5);

      let unlockedPrimaryShield = false;
      if (targetObj.role === 'side' && targetObj.mandatory) {
        const remainingMand = this.proceduralTargets.filter(
          (t) => t.role === 'side' && t.mandatory && t.alive
        ).length;
        if (remainingMand === 0) {
          for (const pt of this.proceduralTargets) {
            if (pt.role === 'primary' && pt.shieldLocked) {
              pt.shieldLocked = false;
              if (pt.shieldDome) pt.shieldDome.visible = false;
              this.spawnImpactSparks(pt.group.position, 0x38bdf8, 22);
              unlockedPrimaryShield = true;
            }
          }
        }
      }

      const nextAlive =
        this.proceduralTargets.find((t) => t.alive && t.role === 'side' && t.mandatory) ||
        this.proceduralTargets.find((t) => t.alive && t.role === 'primary') ||
        this.proceduralTargets.find((t) => t.alive);
      if (nextAlive) {
        this.setSelectedTarget(nextAlive.id);
      }

      return {
        hit: true,
        exploded: true,
        type: 'procedural',
        role: targetObj.role,
        mandatory: targetObj.mandatory,
        unlockedPrimaryShield,
        points: targetObj.role === 'primary' ? 350 : 200,
        center,
      };
    }

    if (targetObj.type === 'bossGen') {
      targetObj.respawnTimer = Infinity;
      const center = targetObj.hitMesh.getWorldPosition(new THREE.Vector3());
      this.spawnExplosion(center, 2.0);
      return { hit: true, exploded: true, type: 'bossGen', points: 500, center };
    }

    if (targetObj.type === 'towerRadar') {
      targetObj.respawnTimer = Infinity;
      const center = targetObj.group.position.clone();
      this.spawnExplosion(center, 1.65);
      return { hit: true, exploded: true, type: 'towerRadar', points: 300, center };
    }

    if (targetObj.type === 'training') {
      targetObj.respawnTimer = Infinity;
      const center = targetObj.group.position.clone();
      this.spawnExplosion(center, 1.35);
      return { hit: true, exploded: true, type: 'training', points: 200, center };
    }

    if (targetObj.type === 'orbit') {
      targetObj.respawnTimer = targetObj.missionId ? Infinity : 7.5;
      const center = targetObj.group.position.clone();
      this.spawnExplosion(center, 1.55);
      return { hit: true, exploded: true, type: 'orbit', points: 350, center };
    }

    if (targetObj.type === 'drone') {
      targetObj.respawnTimer = 8.0;
      const center = targetObj.group.position.clone();
      this.spawnExplosion(center, 1.45);
      return { hit: true, exploded: true, type: 'drone', points: 300, center };
    }

    if (targetObj.type === 'radar') {
      targetObj.respawnTimer = 10.0;
      const center = hitPoint.clone();
      this.spawnExplosion(center, 1.7);
      return { hit: true, exploded: true, type: 'radar', points: 250, center };
    }

    if (targetObj.type === 'barrel') {
      targetObj.respawnTimer = 6.5;
      const center = targetObj.group.position.clone().add(new THREE.Vector3(0, 0.7, 0));
      this.spawnExplosion(center, 1.35);
      return { hit: true, exploded: true, type: 'barrel', points: 150, center };
    }

    targetObj.respawnTimer = 5.0;
    this.spawnImpactSparks(hitPoint, isBullseye ? 0xff4d4f : 0x4dabf7, 18);
    return {
      hit: true,
      exploded: false,
      type: 'target',
      points: isBullseye ? 200 : 100,
      bullseye: isBullseye,
    };
  }

  spawnTracer(startPos, endPos) {
    const dist = startPos.distanceTo(endPos);
    if (dist < 0.5) return;

    const geo = new THREE.CylinderGeometry(0.014, 0.014, dist, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffe082).multiplyScalar(2.2),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(startPos).lerp(endPos, 0.5);
    mesh.lookAt(endPos);
    this.scene.add(mesh);

    this.tracers.push({ mesh, life: 0.14, maxLife: 0.14 });
  }

  /**
   * Səhv cavabda düşməndən oyunçuya doğru parlaq qırmızı (#FF2A6D) plazma/lazer şüası göndərir,
   * oyunçu mövqeyində qığılcım çıxarır və 1.5s içində yaddaşdan təmizləyir.
   */
  spawnCounterLaser(startPos, endPos) {
    const dist = startPos.distanceTo(endPos);
    if (dist < 0.5) return;

    // 1. Daxili ağ-qırmızı nüvə şüası (incə, təmiz)
    const coreGeo = new THREE.CylinderGeometry(0.024, 0.024, dist, 8);
    coreGeo.rotateX(Math.PI / 2);
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff9ebb).multiplyScalar(1.8),
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      toneMapped: false,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.copy(startPos).lerp(endPos, 0.5);
    coreMesh.lookAt(endPos);
    this.scene.add(coreMesh);
    this.tracers.push({ mesh: coreMesh, life: 0.42, maxLife: 0.42 });

    // 2. Xarici #FF2A6D plazma halo şüası
    const auraGeo = new THREE.CylinderGeometry(0.038, 0.038, dist, 8, 1, true);
    auraGeo.rotateX(Math.PI / 2);
    const auraMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff2a6d).multiplyScalar(1.25),
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const auraMesh = new THREE.Mesh(auraGeo, auraMat);
    auraMesh.position.copy(startPos).lerp(endPos, 0.5);
    auraMesh.lookAt(endPos);
    this.scene.add(auraMesh);
    this.tracers.push({ mesh: auraMesh, life: 0.55, maxLife: 0.55 });

    // 3. Düşməndən oyunçuya doğru sürətlə uçan #FF2A6D plazma kürəsi
    const boltGeo = new THREE.SphereGeometry(0.11, 10, 10);
    const boltMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff2a6d).multiplyScalar(1.8),
      transparent: true,
      opacity: 1,
      toneMapped: false,
    });
    const boltMesh = new THREE.Mesh(boltGeo, boltMat);
    boltMesh.position.copy(startPos);
    this.scene.add(boltMesh);
    this.plasmaBolts.push({
      mesh: boltMesh,
      startPos: startPos.clone(),
      endPos: endPos.clone(),
      progress: 0,
      duration: 0.2,
    });

    // Düşmən lüləsində və oyunçu mövqeyində (#FF2A6D) qığılcım + zərbə halqası
    this.spawnImpactSparks(startPos, 0xff2a6d, 10);
    this.particleSystem.spawnSparks(endPos, 0xff2a6d, 22, 1.35);
    this.particleSystem.spawnImpactRing(endPos, 0xff2a6d, 0.95);
  }

  /**
   * 5x Kombo Kritik Lazer (Overcharge) zəncirvari şüası
   */
  spawnCriticalChainLaser(startPos, endPos) {
    const dist = startPos.distanceTo(endPos);
    if (dist < 0.4) return;
    const geo = new THREE.CylinderGeometry(0.08, 0.08, dist, 8);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x00f5d4).multiplyScalar(3.0),
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(startPos).lerp(endPos, 0.5);
    mesh.lookAt(endPos);
    this.scene.add(mesh);
    this.tracers.push({ mesh, life: 0.48, maxLife: 0.48 });
    this.spawnImpactSparks(endPos, 0x00f5d4, 18);
  }

  /**
   * Hədəfin üzərində yuxarı doğru süzülüb 1 saniyədə yox olan 3D üzən xal yazısı
   */
  spawnFloatingScorePopup(worldPos, text, colorHex = '#00f5d4') {
    const canvas = document.createElement('canvas');
    canvas.width = 340;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 36px "Segoe UI", Consolas, sans-serif';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(8, 6, 26, 0.9)';
    ctx.strokeText(text, canvas.width / 2, canvas.height / 2);
    ctx.fillStyle = colorHex;
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 1,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 998;
    sprite.position.copy(worldPos).add(new THREE.Vector3(0, 1.8, 0));
    sprite.scale.set(5.4, 1.52, 1);
    this.scene.add(sprite);

    this.scorePopups.push({ sprite, life: 1.0, maxLife: 1.0 });
  }

  spawnImpactSparks(position, color = 0xffbe55, count = 12) {
    this.particleSystem.spawnSparks(position, color, count);
  }

  spawnExplosion(position, scale = 1.0) {
    this.particleSystem.spawnExplosion(position, scale);
  }

  spawnDust(position, scale = 1.0) {
    this.particleSystem.spawnDust(position, scale);
  }

  getActiveTargetCount() {
    return this.targets.filter((t) => t.alive).length;
  }

  getActiveDroneCount() {
    return this.drones.filter((d) => d.alive).length;
  }

  update(delta, elapsedTime, playerBasePos = null, playerEyePos = null, onEnemyCounterFire = null) {
    // Radar qülləsinin fırlanması və mayak işığı
    if (this.radarDishPivot) {
      this.radarDishPivot.rotation.y += delta * 0.42;
    }
    if (this.radarTopBar) {
      this.radarTopBar.rotation.y += delta * 2.4;
    }
    if (this.radarBeaconMat) {
      const pulse = 0.6 + 1.8 * Math.max(0, Math.sin(elapsedTime * 3.8));
      this.radarBeaconMat.emissiveIntensity = pulse;
    }

    const cx = playerBasePos ? playerBasePos.x : 0;
    const cz = playerBasePos ? playerBasePos.z : 16;
    const cy = playerBasePos ? playerBasePos.y : 0;

    // Boss Dirijabl hərəkəti (Missiya 4)
    if (this.bossAirship && this.bossAirship.visible) {
      this.bossAngle += delta * 0.11;
      const bx = Math.cos(this.bossAngle) * 46;
      const bz = -30 + Math.sin(this.bossAngle) * 34;
      const by = 35 + Math.sin(elapsedTime * 0.9) * 1.6;
      const nextBx = Math.cos(this.bossAngle + 0.02) * 46;
      const nextBz = -30 + Math.sin(this.bossAngle + 0.02) * 34;
      this.bossAirship.position.set(bx, by, bz);
      this.bossAirship.rotation.y = Math.atan2(-(nextBz - bz), nextBx - bx);
      for (const prop of this.bossProps) {
        prop.rotation.x += delta * 24;
      }
    }

    // Hədəflərin, dronların, orbit hədəflərinin və patrulun yenilənməsi
    for (const t of this.targets) {
      if (!t.alive) {
        if (Number.isFinite(t.respawnTimer)) {
          t.respawnTimer -= delta;
          if (t.respawnTimer <= 0) {
            t.alive = true;
            t.group.visible = true;
            if (t.targetLight) t.targetLight.visible = true;
          }
        }
        continue;
      }

      // Yavaşca fırlanan hədəf halqaları (target rings) və PointLight nəbzi
      if (t.outerTargetRing) {
        t.outerTargetRing.rotation.z += delta * 0.65;
        t.outerTargetRing.rotation.y += delta * 0.35;
      }
      if (t.innerTargetRing) {
        t.innerTargetRing.rotation.z -= delta * 0.85;
        t.innerTargetRing.rotation.x += delta * 0.25;
      }
      if (t.targetLight && t.targetLight.visible) {
        t.targetLight.intensity =
          (t.targetLightBaseIntensity || 1.4) * (0.9 + 0.18 * Math.sin(elapsedTime * 3.2 + (t.phase || 0)));
      }

      if (t.type === 'procedural') {
        if (t.patrolAmp > 0) {
          t.group.position.x = t.basePos.x + Math.sin(elapsedTime * 1.1 + t.phase) * t.patrolAmp;
        }
        if (t.selectionRing && t.selectionRing.visible) {
          const s = 1 + Math.sin(elapsedTime * 5) * 0.08;
          t.selectionRing.scale.set(s, s, 1);
        }
        if (t.shieldDome && t.shieldLocked) {
          t.shieldDome.rotation.y += delta * 1.4;
          t.shieldDome.rotation.x += delta * 0.7;
        }
      } else if (t.type === 'towerRadar' && t.dishPivot) {
        t.dishPivot.rotation.y += delta * 0.9;
      } else if (t.type === 'bossGen' && t.ring) {
        t.ring.rotation.x += delta * 2.2;
        t.ring.rotation.y += delta * 1.6;
        if (t.shieldDome) {
          t.shieldDome.rotation.y -= delta * 1.4;
          t.shieldDome.rotation.z += delta * 0.8;
        }
      } else if (t.type === 'orbit') {
        const angle = t.orbitStartAngle + elapsedTime * t.orbitSpeed;
        const ox = cx + Math.cos(angle) * t.orbitRadius;
        const oz = cz - Math.sin(angle) * t.orbitRadius;
        const terrainY = this.getTerrainHeight(ox, oz);
        const oy =
          Math.max(terrainY + 3.5, cy + t.orbitAlt) +
          Math.sin(elapsedTime * 1.6 + t.orbitStartAngle) * 0.6;

        t.group.position.set(ox, oy, oz);
        t.ringA.rotation.x += delta * 1.9;
        t.ringA.rotation.y += delta * 1.2;
        t.ringB.rotation.y -= delta * 2.2;
        t.ringB.rotation.z += delta * 0.9;
      } else if (t.type === 'drone') {
        const angle = elapsedTime * t.speed + t.phase;
        const nextX = t.basePos.x + Math.cos(angle) * t.radiusX;
        const nextZ = t.basePos.z + Math.sin(angle * 0.8) * t.radiusZ;
        const hoverY = t.basePos.y + Math.sin(elapsedTime * 1.9 + t.phase) * 0.55;

        const vx = nextX - t.group.position.x;
        const vz = nextZ - t.group.position.z;
        t.group.position.set(nextX, hoverY, nextZ);

        // Hərəkət istiqamətinə doğru yüngül əyilmə
        t.group.rotation.y = Math.atan2(vx, vz);
        t.group.rotation.x = 0.06;

        for (const r of t.rotors) {
          r.rotation.y += delta * 28;
        }
      } else if (t.patrolAmp > 0) {
        t.group.position.x = t.basePos.x + Math.sin(elapsedTime * 1.1 + t.phase) * t.patrolAmp;
      }
    }

    // Mərmi izləri (<= 1.5s ömürlü, sonra dispose olunur)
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

    // Düşməndən oyunçuya doğru uçan #FF2A6D plazma topları
    for (let i = this.plasmaBolts.length - 1; i >= 0; i--) {
      const pb = this.plasmaBolts[i];
      pb.progress += delta / pb.duration;
      const t = Math.min(1, pb.progress);
      pb.mesh.position.lerpVectors(pb.startPos, pb.endPos, t);
      if (pb.progress >= 1) {
        this.scene.remove(pb.mesh);
        pb.mesh.geometry.dispose();
        pb.mesh.material.dispose();
        this.plasmaBolts.splice(i, 1);
      }
    }

    // 3D Üzən Xal Animasiyaları (1 saniyə yuxarı süzülür və yox olur)
    for (let i = this.scorePopups.length - 1; i >= 0; i--) {
      const pop = this.scorePopups[i];
      pop.life -= delta;
      pop.sprite.position.y += delta * 2.8;
      pop.sprite.material.opacity = Math.max(0, pop.life / pop.maxLife);
      if (pop.life <= 0) {
        this.scene.remove(pop.sprite);
        pop.sprite.material.map?.dispose?.();
        pop.sprite.material.dispose();
        this.scorePopups.splice(i, 1);
      }
    }

    // RobotExpressive animasiyalarını yenilə
    for (const item of this.robotMixers) {
      if (item.target.alive) {
        item.mixer.update(delta);
      }
    }

    // Düşmən AI Lazer Nişangahı, Sığınacaq Yoxlaması və 4s Əks-Hücum
    let alertedCount = 0;
    let minTimer = Infinity;
    let allInCover = true;

    for (const t of this.targets) {
      if (!t.alertLaser) continue;
      if (!t.alive || !t.alertActive || !playerEyePos || t.missionId !== this.activeMission) {
        t.alertLaser.visible = false;
        continue;
      }

      alertedCount += 1;
      t.hitMesh.getWorldPosition(this._aiTargetPos);
      this._aiDir.subVectors(playerEyePos, this._aiTargetPos);
      const distToPlayer = this._aiDir.length();

      let inCover = false;
      let laserEnd = playerEyePos;

      if (distToPlayer > 0.5) {
        this._aiDir.divideScalar(distToPlayer);
        this.aiRaycaster.set(this._aiTargetPos, this._aiDir);
        this.aiRaycaster.far = Math.max(0.1, distToPlayer - 0.65);
        const hits = this.aiRaycaster.intersectObjects(this.collisionGroup.children, true);
        if (hits.length > 0) {
          inCover = true;
          laserEnd = hits[0].point;
        }
      }

      if (!inCover) {
        allInCover = false;
        t.alertTimer -= delta;
        if (t.alertTimer <= 0) {
          t.alertTimer = 4.0;
          this.spawnCounterLaser(this._aiTargetPos, playerEyePos);
          onEnemyCounterFire?.(t);
        }
      } else {
        // Sığınacaqda olduqda nişangah kilidi yavaşca sıfırlanır
        t.alertTimer = Math.min(4.0, t.alertTimer + delta * 0.55);
      }

      if (t.alertTimer < minTimer) {
        minTimer = t.alertTimer;
      }

      const attr = t.alertLaser.geometry.attributes.position;
      attr.setXYZ(0, this._aiTargetPos.x, this._aiTargetPos.y, this._aiTargetPos.z);
      attr.setXYZ(1, laserEnd.x, laserEnd.y, laserEnd.z);
      attr.needsUpdate = true;
      t.alertLaser.visible = true;
      t.alertLaser.material.opacity = inCover ? 0.35 : 0.65 + 0.35 * Math.sin(elapsedTime * 16);
    }

    // 3D Hissəcik Sistemi (alov, tüstü, toz, qığılcım)
    this.particleSystem.update(delta);

    return {
      alertedCount,
      minTimer: Number.isFinite(minTimer) ? minTimer : 0,
      inCover: alertedCount > 0 ? allInCover : false,
    };
  }
}
