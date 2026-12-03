const STORAGE_KEY = 'trigsniper_score_state_v1';

export const SCORE_RANKS = [
  { name: 'Şagird', minScore: 0 },
  { name: 'Nişançı', minScore: 500 },
  { name: 'Triqonometriya Ustası', minScore: 1500 },
  { name: 'Pifaqor Əfsanəsi', minScore: 3000 },
];

/**
 * Dinamik Xal, Kombo Çarpanı (1x->2x->3x->5x), Kritik Lazer (Overcharge)
 * və localStorage əsaslı Riyazi Rütbə İdarəçisi.
 */
export class ScoreManager {
  constructor() {
    this.totalScore = 0;
    this.highScore = 0;
    this.streak = 0;
    this.overchargeReady = false;
    this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Number.isFinite(parsed?.totalScore)) {
        this.totalScore = Math.max(0, Math.round(parsed.totalScore));
      }
      if (Number.isFinite(parsed?.highScore)) {
        this.highScore = Math.max(this.totalScore, Math.round(parsed.highScore));
      }
    } catch {
      // localStorage əlçatmaz olarsa yaddaşda davam et
    }
  }

  _save() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          totalScore: this.totalScore,
          highScore: this.highScore,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  getMultiplier(streakVal = this.streak) {
    if (streakVal >= 6) return 5;
    if (streakVal >= 4) return 3;
    if (streakVal >= 2) return 2;
    return 1;
  }

  getRank(scoreVal = this.totalScore) {
    let current = SCORE_RANKS[0];
    for (const r of SCORE_RANKS) {
      if (scoreVal >= r.minScore) current = r;
    }
    return current;
  }

  /**
   * Düzgün vuruşda xal, kombo mükafatları (+15 HP / Overcharge) və rütbə artımını hesablayır.
   */
  recordHit({ role = 'primary', isPerfect = false, answerTimeSec = 999 }) {
    const prevRank = this.getRank(this.totalScore).name;
    const prevMult = this.getMultiplier(this.streak);
    const consumedOvercharge = this.overchargeReady;
    if (consumedOvercharge) {
      this.overchargeReady = false;
    }

    this.streak += 1;
    const mult = this.getMultiplier(this.streak);

    const base = role === 'side' ? 50 : 100;
    const perfectBonus = isPerfect ? 50 : 0;
    const speedBonus = answerTimeSec > 0 && answerTimeSec <= 10 ? 30 : 0;
    const overchargeMult = consumedOvercharge ? 2 : 1;

    const gained = (base + perfectBonus + speedBonus) * mult * overchargeMult;
    this.totalScore = Math.max(0, this.totalScore + gained);
    if (this.totalScore > this.highScore) {
      this.highScore = this.totalScore;
    }
    this._save();

    const healTrigger = prevMult < 3 && mult >= 3;
    let overchargeArmed = false;
    if (prevMult < 5 && mult >= 5) {
      this.overchargeReady = true;
      overchargeArmed = true;
    }

    const nextRank = this.getRank(this.totalScore).name;
    const rankUpName = nextRank !== prevRank ? nextRank : null;

    return {
      gained,
      base,
      perfectBonus,
      speedBonus,
      mult,
      streak: this.streak,
      healTrigger,
      overchargeArmed,
      usedOvercharge: consumedOvercharge,
      rankUpName,
      totalScore: this.totalScore,
      highScore: this.highScore,
      rankName: nextRank,
    };
  }

  /**
   * İpucusuz missiya tamamlama bonusu (+75 Xal).
   */
  recordNoHintBonus() {
    const prevRank = this.getRank(this.totalScore).name;
    const gained = 75;
    this.totalScore = Math.max(0, this.totalScore + gained);
    if (this.totalScore > this.highScore) {
      this.highScore = this.totalScore;
    }
    this._save();
    const nextRank = this.getRank(this.totalScore).name;
    return {
      gained,
      rankUpName: nextRank !== prevRank ? nextRank : null,
      totalScore: this.totalScore,
    };
  }

  /**
   * Səhv atışda -20 Xal (minimum 0) və kombo sıfırlanması.
   */
  recordMiss() {
    this.streak = 0;
    this.overchargeReady = false;
    this.totalScore = Math.max(0, this.totalScore - 20);
    this._save();
    return {
      penalty: -20,
      totalScore: this.totalScore,
    };
  }

  resetStreak() {
    this.streak = 0;
    this.overchargeReady = false;
  }
}
