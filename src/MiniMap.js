import * as THREE from 'three';

/**
 * PUBG Tərzi Dairəvi Taktiki Mini-Xəritə (Radar):
 * - Oyunçunun baxış istiqamətinə (Yaw) görə fırlanır (yuxarı = irəli)
 * - Beton sığınacaqları, qüllələri və yük konteynerlərini göstərir
 * - Canlı düşmən hədəflərini, həyəcan siqnallı düşmənləri və külək vektorunu əks etdirir
 */
export class MiniMap {
  constructor(canvasId = 'minimap-canvas') {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.rangeMeters = 95;
    this._tmpPos = new THREE.Vector3();
  }

  update({ playerPos, cameraYaw, world, missionNumber, windInfo, elapsedTime }) {
    if (!this.ctx || !this.canvas || !world) return;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const radius = w * 0.46;
    const scale = radius / this.rangeMeters;

    ctx.clearRect(0, 0, w, h);

    ctx.save();
    // Dairəvi radar maskası
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    // Tünd taktiki fon
    const bgGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, radius);
    bgGrad.addColorStop(0, 'rgba(12, 26, 36, 0.9)');
    bgGrad.addColorStop(1, 'rgba(6, 13, 19, 0.94)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Məsafə dairələri (30m, 60m)
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.16)';
    ctx.lineWidth = 1;
    [0.35, 0.68].forEach((rRatio) => {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * rRatio, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Kesişən radar oxları
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    // Baxış bucağı (FOV) konusu (həmişə yuxarı baxır)
    const fovGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, radius * 0.72);
    fovGrad.addColorStop(0, 'rgba(0, 255, 136, 0.24)');
    fovGrad.addColorStop(1, 'rgba(0, 255, 136, 0.0)');
    ctx.fillStyle = fovGrad;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius * 0.72, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
    ctx.closePath();
    ctx.fill();

    // Dünya koordinatını oyunçu kamerasının yerli (x = sağ, y = irəli) koordinatına çevir
    const cosY = Math.cos(cameraYaw);
    const sinY = Math.sin(cameraYaw);
    const toMap = (wx, wz) => {
      const dx = wx - playerPos.x;
      const dz = wz - playerPos.z;
      const localRight = dx * cosY - dz * sinY;
      const localForward = -dx * sinY - dz * cosY;
      return {
        x: cx + localRight * scale,
        y: cy - localForward * scale,
      };
    };

    // Maneələr (Sığınacaqlar, qüllələr, konteynerlər)
    for (const obs of world.mapObstacles || []) {
      const p = toMap(obs.x, obs.z);
      if (Math.hypot(p.x - cx, p.y - cy) > radius + 14) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(cameraYaw - obs.rotY);
      const pw = Math.max(3, obs.w * scale);
      const pd = Math.max(3, obs.d * scale);
      if (obs.kind === 'bunker') {
        ctx.fillStyle = 'rgba(116, 192, 252, 0.45)';
        ctx.strokeStyle = 'rgba(165, 216, 255, 0.75)';
      } else if (obs.kind === 'tower') {
        ctx.fillStyle = 'rgba(255, 212, 59, 0.42)';
        ctx.strokeStyle = 'rgba(255, 224, 102, 0.8)';
      } else {
        ctx.fillStyle = 'rgba(173, 181, 189, 0.34)';
        ctx.strokeStyle = 'rgba(206, 212, 218, 0.55)';
      }
      ctx.fillRect(-pw / 2, -pd / 2, pw, pd);
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-pw / 2, -pd / 2, pw, pd);
      ctx.restore();
    }

    // Aktiv missiyanın düşmən nöqtələri (qırmızı bliplər)
    for (const t of world.targets || []) {
      if (!t.alive || t.missionId !== missionNumber) continue;
      t.hitMesh.getWorldPosition(this._tmpPos);
      const mp = toMap(this._tmpPos.x, this._tmpPos.z);
      const distFromCenter = Math.hypot(mp.x - cx, mp.y - cy);
      let drawX = mp.x;
      let drawY = mp.y;
      const clipped = distFromCenter > radius - 6;
      if (clipped) {
        const ang = Math.atan2(mp.y - cy, mp.x - cx);
        drawX = cx + Math.cos(ang) * (radius - 7);
        drawY = cy + Math.sin(ang) * (radius - 7);
      }

      if (t.alertActive) {
        const pulse = 5 + Math.sin(elapsedTime * 14) * 2.5;
        ctx.strokeStyle = 'rgba(255, 65, 65, 0.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(drawX, drawY, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = t.type === 'bossGen' ? '#ffd43b' : '#ff3b30';
      ctx.beginPath();
      ctx.arc(drawX, drawY, t.type === 'bossGen' ? 4.4 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }

    // Oyunçu mərkəz oxu
    ctx.fillStyle = '#00ff88';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6.5);
    ctx.lineTo(cx + 4.5, cy + 4.5);
    ctx.lineTo(cx, cy + 2);
    ctx.lineTo(cx - 4.5, cy + 4.5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Xarici parlaq halqa
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Şimal ('Ş') göstəricisi (dünya -Z istiqaməti)
    const northAngle = -Math.PI / 2 - cameraYaw;
    const nx = cx + Math.cos(northAngle) * (radius + 6);
    const ny = cy + Math.sin(northAngle) * (radius + 6);
    ctx.fillStyle = '#ffd43b';
    ctx.font = 'bold 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Ş', nx, ny);

    // Külək istiqaməti iynəsi (Missiya 2+)
    if (windInfo && windInfo.active) {
      const worldWindRad = THREE.MathUtils.degToRad(windInfo.angleObj.deg);
      const wx = Math.cos(worldWindRad);
      const wz = -Math.sin(worldWindRad);
      const localRight = wx * cosY - wz * sinY;
      const localForward = -wx * sinY - wz * cosY;
      const wAng = Math.atan2(-localForward, localRight);
      const ix = cx + Math.cos(wAng) * (radius - 2);
      const iy = cy + Math.sin(wAng) * (radius - 2);
      ctx.fillStyle = '#38d9a9';
      ctx.beginPath();
      ctx.arc(ix, iy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
