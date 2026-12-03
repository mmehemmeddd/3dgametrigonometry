import * as THREE from 'three';

/**
 * PUBG Tərzi Dairəvi Taktiki Mini-Xəritə (Radar) + Kliklə Hədəf Seçimi:
 * - Oyunçunun baxış istiqamətinə (Yaw) görə fırlanır (yuxarı = irəli)
 * - Əsas hədəf (Qırmızı/Mavi qalxanlı), Məcburi Yan Düşmənlər (Narıncı romb), Bonus Düşmənlər (Mavi romb)
 * - Minimap üzərində düşmən işarəsinə klikləyərək onu "Aktiv Hədəf" seçmək mümkündür
 */
export class MiniMap {
  constructor(canvasId = 'minimap-canvas') {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.rangeMeters = 95;
    this._tmpPos = new THREE.Vector3();
    this.blipMarkers = [];
    this.onSelectTarget = null;

    if (this.canvas) {
      this.canvas.addEventListener('click', (e) => {
        if (!this.onSelectTarget || this.blipMarkers.length === 0) return;
        e.stopPropagation();
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = this.canvas.width / Math.max(1, rect.width);
        const scaleY = this.canvas.height / Math.max(1, rect.height);
        const cx = (e.clientX - rect.left) * scaleX;
        const cy = (e.clientY - rect.top) * scaleY;

        let best = null;
        let bestDist = 20;
        for (const m of this.blipMarkers) {
          const d = Math.hypot(m.x - cx, m.y - cy);
          if (d < bestDist) {
            bestDist = d;
            best = m.target;
          }
        }
        if (best) {
          this.onSelectTarget(best);
        }
      });
    }
  }

  setTargetClickHandler(fn) {
    this.onSelectTarget = fn;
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

    this.blipMarkers = [];
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    const bgGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, radius);
    bgGrad.addColorStop(0, 'rgba(15, 23, 42, 0.92)');
    bgGrad.addColorStop(1, 'rgba(2, 6, 23, 0.96)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.lineWidth = 1;
    [0.35, 0.68].forEach((rRatio) => {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * rRatio, 0, Math.PI * 2);
      ctx.stroke();
    });

    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    const fovGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, radius * 0.72);
    fovGrad.addColorStop(0, 'rgba(16, 185, 129, 0.25)');
    fovGrad.addColorStop(1, 'rgba(16, 185, 129, 0.0)');
    ctx.fillStyle = fovGrad;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius * 0.72, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
    ctx.closePath();
    ctx.fill();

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

    for (const obs of world.mapObstacles || []) {
      const p = toMap(obs.x, obs.z);
      if (Math.hypot(p.x - cx, p.y - cy) > radius + 14) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(cameraYaw - obs.rotY);
      const pw = Math.max(3, obs.w * scale);
      const pd = Math.max(3, obs.d * scale);
      if (obs.kind === 'bunker') {
        ctx.fillStyle = 'rgba(59, 130, 246, 0.42)';
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.75)';
      } else if (obs.kind === 'tower') {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.42)';
        ctx.strokeStyle = 'rgba(253, 230, 138, 0.8)';
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.34)';
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
      }
      ctx.fillRect(-pw / 2, -pd / 2, pw, pd);
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-pw / 2, -pd / 2, pw, pd);
      ctx.restore();
    }

    const activeList =
      world.proceduralTargets && world.proceduralTargets.length > 0
        ? world.proceduralTargets
        : world.targets || [];

    for (const t of activeList) {
      if (!t.alive || t.missionId !== missionNumber) continue;
      t.hitMesh.getWorldPosition(this._tmpPos);
      const mp = toMap(this._tmpPos.x, this._tmpPos.z);
      const distFromCenter = Math.hypot(mp.x - cx, mp.y - cy);
      let drawX = mp.x;
      let drawY = mp.y;
      if (distFromCenter > radius - 8) {
        const ang = Math.atan2(mp.y - cy, mp.x - cx);
        drawX = cx + Math.cos(ang) * (radius - 9);
        drawY = cy + Math.sin(ang) * (radius - 9);
      }

      this.blipMarkers.push({ target: t, x: drawX, y: drawY });

      if (t.id === world.selectedTargetId) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(drawX, drawY, 8.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (t.alertActive) {
        const pulse = 6 + Math.sin(elapsedTime * 14) * 2.5;
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.95)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(drawX, drawY, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (t.role === 'side') {
        // Yan düşmənlər: Romb işarəsi
        ctx.save();
        ctx.translate(drawX, drawY);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = t.mandatory ? '#f59e0b' : '#38bdf8';
        ctx.fillRect(-3.6, -3.6, 7.2, 7.2);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1;
        ctx.strokeRect(-3.6, -3.6, 7.2, 7.2);
        ctx.restore();
      } else {
        // Əsas hədəf
        if (t.shieldLocked) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(drawX, drawY, 6.2, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = t.kind === 'boss' ? '#f59e0b' : '#ef4444';
        ctx.beginPath();
        ctx.arc(drawX, drawY, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6.5);
    ctx.lineTo(cx + 4.5, cy + 4.5);
    ctx.lineTo(cx, cy + 2);
    ctx.lineTo(cx - 4.5, cy + 4.5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    const northAngle = -Math.PI / 2 - cameraYaw;
    const nx = cx + Math.cos(northAngle) * (radius + 6);
    const ny = cy + Math.sin(northAngle) * (radius + 6);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Ş', nx, ny);

    if (windInfo && windInfo.active) {
      const worldWindRad = THREE.MathUtils.degToRad(windInfo.angleObj.deg);
      const wx = Math.cos(worldWindRad);
      const wz = -Math.sin(worldWindRad);
      const localRight = wx * cosY - wz * sinY;
      const localForward = -wx * sinY - wz * cosY;
      const wAng = Math.atan2(-localForward, localRight);
      const ix = cx + Math.cos(wAng) * (radius - 2);
      const iy = cy + Math.sin(wAng) * (radius - 2);
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(ix, iy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
