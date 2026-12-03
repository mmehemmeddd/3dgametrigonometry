import * as THREE from 'three';

/**
 * PUBG TPS (Üçüncü Şəxs) Oyunçu Avatarı:
 * - Rəsmi Soldier.glb modeli (Idle və Run animasiyaları ilə)
 * - Oyunçu əlində 3D Snayper tüfəngi daşıyır
 * - WASD hərəkətində hamar Idle <-> Run keçidi
 */
export class PlayerAvatar {
  constructor(scene, soldierGLTF, sniperRifle) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.model = soldierGLTF.scene;
    this.model.scale.setScalar(1.0);

    // Soldier.glb standart olaraq -Z istiqamətinə baxır; kölgələri aktivləşdir
    this.model.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    this.root.add(this.model);

    // Snayper tüfəngini TPS rejimində əsgərin sağ çiyin/əl mövqeyinə bərkit
    this.weaponMount = new THREE.Group();
    this.weaponMount.position.set(0.24, 1.32, -0.18);
    this.root.add(this.weaponMount);

    if (sniperRifle) {
      this.sniperRifle = sniperRifle;
      this.weaponMount.add(sniperRifle.rifleGroup);
      sniperRifle.rifleGroup.position.set(0, 0, -0.18);
      sniperRifle.rifleGroup.rotation.set(0, 0, 0);
    }

    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    this.currentActionName = 'Idle';

    const clips = soldierGLTF.animations || [];
    const idleClip = THREE.AnimationClip.findByName(clips, 'Idle') || clips[0];
    const runClip =
      THREE.AnimationClip.findByName(clips, 'Run') ||
      THREE.AnimationClip.findByName(clips, 'Walk') ||
      clips[1] ||
      idleClip;

    if (idleClip) {
      this.actions.Idle = this.mixer.clipAction(idleClip);
      this.actions.Idle.play();
    }
    if (runClip) {
      this.actions.Run = this.mixer.clipAction(runClip);
      if (this.actions.Run !== this.actions.Idle) {
        this.actions.Run.setEffectiveWeight(0);
        this.actions.Run.play();
      }
    }

    this._targetQuat = new THREE.Quaternion();
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this.scene.add(this.root);
  }

  setVisible(visible) {
    this.root.visible = visible;
  }

  /**
   * Avatarın mövqeyini, baxış istiqamətini və Idle/Run animasiyasını yeniləyir.
   */
  update(deltaTime, { footPos, cameraYaw, isMoving, isSprinting, adsFactor, elevationDeg }) {
    this.root.position.copy(footPos);

    // Əsgərin gövdəsi kameranın üfüqi baxış istiqamətinə hamar dönür
    this._euler.set(0, cameraYaw, 0);
    this._targetQuat.setFromEuler(this._euler);
    this.root.quaternion.slerp(this._targetQuat, Math.min(1, deltaTime * 14));

    // TPS görünüşündə lülə bucağını göstərmək üçün silah dayağını tənzimlə
    const pitchRad = THREE.MathUtils.degToRad(elevationDeg || 0) * 0.65;
    this.weaponMount.rotation.x = THREE.MathUtils.lerp(
      this.weaponMount.rotation.x,
      pitchRad,
      Math.min(1, deltaTime * 10)
    );

    // Idle <-> Run animasiya keçidi
    const targetState = isMoving ? 'Run' : 'Idle';
    if (targetState !== this.currentActionName && this.actions.Idle && this.actions.Run) {
      const from = this.actions[this.currentActionName];
      const to = this.actions[targetState];
      if (from && to && from !== to) {
        to.reset();
        to.setEffectiveTimeScale(isSprinting ? 1.28 : 1.0);
        to.setEffectiveWeight(1);
        from.crossFadeTo(to, 0.2, true);
      }
      this.currentActionName = targetState;
    } else if (this.currentActionName === 'Run' && this.actions.Run) {
      this.actions.Run.setEffectiveTimeScale(isSprinting ? 1.28 : 1.0);
    }

    // 8x Dürbün aktiv olduqda avatarı gizlə
    this.root.visible = adsFactor < 0.72;
    this.mixer.update(deltaTime);
  }
}
