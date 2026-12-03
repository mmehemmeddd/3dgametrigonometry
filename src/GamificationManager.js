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
    return this.streak >= 3;
  }

  getScoreMultiplier() {
    return this.isHyperLaserActive() ? 3 : 1;
  }

  /**
   * Dəqiq atışda XP və Kombo artırır, rütbə və 3x Kombo / Hiper-Lazer yoxlayır.
   */
  recordAccurateHit(baseXP = 85) {
    const prevRankIdx = this.getCurrentRankIndex();
    const wasHyper = this.isHyperLaserActive();

    this.streak += 1;
    const isNowHyper = this.isHyperLaserActive();
    const mult = isNowHyper ? 3 : 1;
    const gainedXP = baseXP * mult;

    this.xp += gainedXP;
    if (this.xp > this.maxXPReached) {
      this.maxXPReached = this.xp;
    }

    if (!wasHyper && isNowHyper) {
      this.audio.playRankUp();
      this.onToast?.('3 ARDICIL DƏQİQ ATIŞ! 3x KOMBO · HİPER-LAZER AKTİVDİR!');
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
   * XP xərcləyərək Vizual Düstur İpucunu açır.
   */
  toggleOrBuyHint(contextType = null) {
    if (!this.hintModalEl.classList.contains('hidden')) {
      this.hideHint();
      return false;
    }

    if (this.xp < HINT_COST_XP) {
      this.audio.playDryFire();
      this.onToast?.(`İPUCU ÜÇÜN ${HINT_COST_XP} XP LAZIMDIR (HAZIRDA: ${this.xp} XP)`);
      return false;
    }

    this.xp -= HINT_COST_XP;
    this.hintTimer = 16;
    this.audio.playHintUnlock();
    this.hintModalEl.classList.remove('hidden');

    if (contextType === 'orbit') {
      this.hintActiveTipEl.innerHTML =
        '<b>AKTİV HƏDƏF (VAHİD ÇEVRƏ):</b> I Rüb (+, +), II Rüb (-, +), III Rüb (-, -), IV Rüb (+, -).';
    } else if (contextType) {
      this.hintActiveTipEl.innerHTML =
        '<b>AKTİV HƏDƏF (DÜZBUCAQLI ÜÇBUCAQ):</b> tan θ = Hündürlük (y) / Üfüqi (x), sin θ = y / d, cos θ = x / d.';
    } else {
      this.hintActiveTipEl.innerHTML =
        '<b>İPUCU AKTİVDİR:</b> Düsturları və Vahid Çevrə rüblərini yoxlayın!';
    }

    this.onToast?.(`DÜSTUR İPUCU AÇILDI (-${HINT_COST_XP} XP)`);
    this.refreshUI();
    return true;
  }

  hideHint() {
    this.hintTimer = 0;
    this.hintModalEl?.classList.add('hidden');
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

    const hyper = this.isHyperLaserActive();
    if (this.streakEl) {
      this.streakEl.textContent = `${this.streak} / 3`;
      this.streakEl.classList.toggle('hyper', hyper);
    }
    if (this.hyperBadgeEl) {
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
