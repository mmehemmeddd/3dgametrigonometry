/**
 * Oyunlaşdırma (Gamification) Sistemi:
 * - XP və Rütbə Sistemi: Əsgər -> Kəşfiyyatçı -> Snayper Ustası -> Baş Triqonometr
 * - Kombo (Streak): Ardıcıl 3 dəqiq atışda 2x Hiper-Lazer rejimi və parlayan nişangah
 * - 3 Enerji Qalxanı (Can) və XP xərcləyərək Vizual Düstur İpucu açma
 */
export const RANKS = [
  { name: 'Əsgər', minXP: 0, color: '#adb5bd' },
  { name: 'Kəşfiyyatçı', minXP: 150, color: '#69db7c' },
  { name: 'Baş Snayper', minXP: 350, color: '#74c0fc' },
  { name: 'Baş Triqonometr', minXP: 650, color: '#ffd43b' },
];

export const HINT_COST_XP = 50;

export class GamificationManager {
  constructor(audio, { onToast, onShieldBreakReset }) {
    this.audio = audio;
    this.onToast = onToast;
    this.onShieldBreakReset = onShieldBreakReset;

    this.xp = 0;
    this.maxXPReached = 0;
    this.streak = 0;
    this.shields = 3;
    this.maxShields = 3;
    this.hintTimer = 0;
    this.usedHintThisMission = false;

    // DOM elementləri
    this.rankNameEl = document.getElementById('hud-rank-name');
    this.xpValueEl = document.getElementById('hud-xp-val');
    this.xpFillEl = document.getElementById('hud-xp-fill');
    this.streakEl = document.getElementById('hud-streak');
    this.hyperBadgeEl = document.getElementById('hud-hyper-badge');
    this.shieldsEl = document.getElementById('hud-shields');

    this.crosshairEl = document.getElementById('crosshair');
    this.scopeOverlayEl = document.getElementById('scope-overlay');
    this.scopeHyperTagEl = document.getElementById('scope-hyper-tag');

    this.hintModalEl = document.getElementById('formula-hint-modal');
    this.hintBtnEl = document.getElementById('hint-unlock-btn');
    this.bpHintBtnEl = document.getElementById('bp-hint-btn');
    this.hintCloseBtnEl = document.getElementById('hint-close-btn');
    this.hintActiveTipEl = document.getElementById('hint-active-tip');

    this._bindEvents();
    this.refreshUI();
  }

  _bindEvents() {
    this.hintBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleOrBuyHint();
    });
    this.bpHintBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleOrBuyHint();
    });
    this.hintCloseBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideHint();
    });
  }

  getCurrentRankIndex() {
    let idx = 0;
    for (let i = 0; i < RANKS.length; i++) {
      if (this.maxXPReached >= RANKS[i].minXP) {
        idx = i;
      }
    }
    return idx;
  }

  isHyperLaserActive() {
    return this.streak >= 2;
  }

  getScoreMultiplier() {
    if (this.streak >= 6) return 5;
    if (this.streak >= 4) return 3;
    if (this.streak >= 2) return 2;
    return 1;
  }

  /**
   * Dəqiq atışda XP və Kombo artırır: 2x, 3x, 5x Triqonometriya Kombo Çarpanı.
   */
  recordAccurateHit(baseXP = 85) {
    const prevRankIdx = this.getCurrentRankIndex();
    const prevMult = this.getScoreMultiplier();

    this.streak += 1;
    const mult = this.getScoreMultiplier();
    const gainedXP = baseXP * mult;

    this.xp += gainedXP;
    if (this.xp > this.maxXPReached) {
      this.maxXPReached = this.xp;
    }

    if (mult > prevMult) {
      if (this.audio.comboUp) {
        this.audio.comboUp(mult);
      } else {
        this.audio.playRankUp();
      }
      this.onToast?.(`KOMBO ÇARPANI YÜKSƏLDİ: ${mult}x TRİQONOMETRİYA KOMBO!`);
    }

    const newRankIdx = this.getCurrentRankIndex();
    if (newRankIdx > prevRankIdx) {
      this.shields = this.maxShields;
      this.audio.playRankUp();
      this.onToast?.(`RÜTBƏ YÜKSƏLDİ: ${RANKS[newRankIdx].name.toUpperCase()}!`);
    }

    this.refreshUI();
    return { gainedXP, mult };
  }

  resetMissionHintFlag() {
    this.usedHintThisMission = false;
  }

  checkPureMathematicianBonus() {
    if (this.usedHintThisMission) {
      return { awarded: false, bonusPoints: 0, bonusXP: 0 };
    }
    const bonusXP = 150;
    const bonusPoints = 250;
    this.xp += bonusXP;
    if (this.xp > this.maxXPReached) {
      this.maxXPReached = this.xp;
    }
    this.refreshUI();
    return { awarded: true, bonusPoints, bonusXP };
  }

  /**
   * Səhv atışda Kombo sıfırlanır və 1 Enerji Qalxanı itirilir.
   */
  recordMiss() {
    this.streak = 0;
    this.shields = Math.max(0, this.shields - 1);

    if (this.shields === 0) {
      this.onToast?.('ENERJİ QALXANI TÜKƏNDİ! (-50 XAL · BƏRPA OLUNUR)');
      this.onShieldBreakReset?.();
      setTimeout(() => {
        this.shields = this.maxShields;
        this.refreshUI();
        this.onToast?.('ENERJİ QALXANLARI BƏRPA OLUNDU (3/3)');
      }, 2000);
    }

    this.refreshUI();
    return this.shields;
  }

  reset() {
    this.xp = 0;
    this.maxXPReached = 0;
    this.streak = 0;
    this.shields = this.maxShields;
    this.hideHint();
    this.refreshUI();
  }

  /**
   * [H] Formula və Vahid Çevrə köməkçisini açır/bağlayır. İpucu açılarsa Saf Riyaziyyatçı bonusu bağlanır.
   */
  toggleOrBuyHint(contextType = null) {
    if (!this.hintModalEl.classList.contains('hidden')) {
      this.hideHint();
      return false;
    }

    this.usedHintThisMission = true;
    this.hintTimer = 20;
    this.audio.modalOpen?.();
    this.audio.playHintUnlock();
    this.hintModalEl.classList.remove('hidden');

    if (contextType === 'orbit' || contextType === 'radian') {
      this.hintActiveTipEl.innerHTML =
        '<b>VAHİD ÇEVRƏ:</b> I Rüb (+,+), II Rüb (-,+), III Rüb (-,-), IV Rüb (+,-).';
    } else {
      this.hintActiveTipEl.innerHTML =
        '<b>FORMULA KÖMƏKÇİSİ:</b> tan θ = Qarşı/Bitişik, sin θ = Qarşı/Hip, cos θ = Bitişik/Hip.';
    }

    this.onToast?.('FORMULA KÖMƏKÇİSİ AÇILDI ("Saf Riyaziyyatçı" bonusu deaktiv)');
    this.refreshUI();
    return true;
  }

  hideHint() {
    const wasOpen = this.hintModalEl && !this.hintModalEl.classList.contains('hidden');
    this.hintTimer = 0;
    this.hintModalEl?.classList.add('hidden');
    if (wasOpen) this.audio.modalClose?.();
  }

  update(deltaTime) {
    if (this.hintTimer > 0) {
      this.hintTimer -= deltaTime;
      if (this.hintTimer <= 0) {
        this.hideHint();
      }
    }
  }

  refreshUI() {
    const rankIdx = this.getCurrentRankIndex();
    const rank = RANKS[rankIdx];
    const nextRank = RANKS[rankIdx + 1];

    if (this.rankNameEl) {
      this.rankNameEl.textContent = rank.name.toUpperCase();
      this.rankNameEl.style.color = rank.color;
    }

    if (this.xpValueEl && this.xpFillEl) {
      if (nextRank) {
        this.xpValueEl.textContent = `${this.xp} XP · Növbəti: ${nextRank.minXP}`;
        const span = nextRank.minXP - rank.minXP;
        const progress = Math.max(0, Math.min(1, (this.maxXPReached - rank.minXP) / span));
        this.xpFillEl.style.width = `${Math.round(progress * 100)}%`;
      } else {
        this.xpValueEl.textContent = `${this.xp} XP · MAKSİMUM RÜTBƏ`;
        this.xpFillEl.style.width = '100%';
      }
    }

    const mult = this.getScoreMultiplier();
    const hyper = mult >= 2;
    if (this.streakEl) {
      this.streakEl.textContent = `${this.streak} (${mult}x)`;
      this.streakEl.classList.toggle('hyper', hyper);
    }
    if (this.hyperBadgeEl) {
      this.hyperBadgeEl.textContent = `${mult}x KOMBO`;
      this.hyperBadgeEl.classList.toggle('hidden', !hyper);
    }

    // Parlayan Hiper-Lazer Nişangahı
    this.crosshairEl?.classList.toggle('hyper-laser', hyper);
    this.scopeOverlayEl?.classList.toggle('hyper-laser', hyper);
    this.scopeHyperTagEl?.classList.toggle('hidden', !hyper);

    // 3 Enerji Qalxanı (Can)
    if (this.shieldsEl) {
      const nodes = this.shieldsEl.querySelectorAll('.shield-pip');
      nodes.forEach((el, i) => {
        el.classList.toggle('active', i < this.shields);
        el.classList.toggle('lost', i >= this.shields);
      });
    }

    const canAfford = this.xp >= HINT_COST_XP;
    if (this.hintBtnEl) {
      this.hintBtnEl.classList.toggle('affordable', canAfford);
    }
    if (this.bpHintBtnEl) {
      this.bpHintBtnEl.classList.toggle('affordable', canAfford);
    }
  }
}
