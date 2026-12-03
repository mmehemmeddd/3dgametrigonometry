const STORAGE_KEY = 'trigsniper_skill_profile_v1';

const CATEGORY_META = {
  ratios: { label: 'sin / cos / tan Nisbətləri', color: '#38bdf8' },
  angles: { label: 'Yüksəliş və Eniş Bucaqları', color: '#f59e0b' },
  unitCircle: { label: 'Vahid Çevrə (Radian / Dərəcə)', color: '#10b981' },
  theorems: { label: 'Sinuslar və Kosinuslar Teoremi', color: '#ef4444' },
};

/**
 * Zəif Nöqtə Diaqnostikası və Adaptiv Təlim Profili (localStorage):
 * - 4 mövzu üzrə dəqiqlik faizini izləyir
 * - Ən zəif mövzunu aşkarlayıb MissionGenerator-a ötürür
 * - "Saf Riyaziyyatçı" (No-Hint Mastery) nişanlarını sayır
 */
export class SkillTracker {
  constructor() {
    this.data = this._load();
    this.modalEl = document.getElementById('stats-modal');
    this.barsEl = document.getElementById('stats-bars');
    this.weakestEl = document.getElementById('stats-weakest');
    this.pureCountEl = document.getElementById('stats-pure-count');
    this.openBtnEl = document.getElementById('stats-open-btn');
    this.closeBtnEl = document.getElementById('stats-close-btn');
    this.resetBtnEl = document.getElementById('stats-reset-btn');
    this.isOpen = false;
  }

  _defaultData() {
    return {
      ratios: { hit: 0, total: 0 },
      angles: { hit: 0, total: 0 },
      unitCircle: { hit: 0, total: 0 },
      theorems: { hit: 0, total: 0 },
      pureMathematicianCount: 0,
    };
  }

  _load() {
    const defaults = this._defaultData();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return defaults;
      }
      const clean = { ...defaults };
      for (const key of Object.keys(CATEGORY_META)) {
        const entry = parsed[key];
        if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
          const total = Number.isFinite(entry.total) ? Math.max(0, Math.round(entry.total)) : 0;
          const hit = Number.isFinite(entry.hit) ? Math.max(0, Math.min(total, Math.round(entry.hit))) : 0;
          clean[key] = { hit, total };
        }
      }
      if (Number.isFinite(parsed.pureMathematicianCount)) {
        clean.pureMathematicianCount = Math.max(0, Math.round(parsed.pureMathematicianCount));
      }
      return clean;
    } catch {
      return defaults;
    }
  }

  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // localStorage əlçatan deyilsə səssiz davam et
    }
  }

  mapModeToCategory(mode) {
    if (mode === 'radian') return 'unitCircle';
    if (mode === 'law_cosines' || mode === 'law_sines') return 'theorems';
    if (mode === 'ratio' || mode === 'side') return 'ratios';
    return 'angles';
  }

  recordAttempt(mode, isCorrect) {
    const cat = this.mapModeToCategory(mode);
    if (!this.data[cat]) this.data[cat] = { hit: 0, total: 0 };
    this.data[cat].total += 1;
    if (isCorrect) this.data[cat].hit += 1;
    this._save();
    if (this.isOpen) this.render();
  }

  recordPureMathematician() {
    this.data.pureMathematicianCount = (this.data.pureMathematicianCount || 0) + 1;
    this._save();
    if (this.isOpen) this.render();
  }

  getWeakestCategory() {
    let weakest = null;
    let lowestPct = 101;
    for (const key of Object.keys(CATEGORY_META)) {
      const item = this.data[key] || { hit: 0, total: 0 };
      if (item.total < 2) continue;
      const pct = Math.round((item.hit / item.total) * 100);
      if (pct < lowestPct) {
        lowestPct = pct;
        weakest = { key, pct, label: CATEGORY_META[key].label, total: item.total };
      }
    }
    return weakest && weakest.pct < 85 ? weakest : null;
  }

  resetStats() {
    this.data = this._defaultData();
    this._save();
    this.render();
  }

  open() {
    this.isOpen = true;
    this.render();
    this.modalEl?.classList.remove('hidden');
  }

  close() {
    this.isOpen = false;
    this.modalEl?.classList.add('hidden');
  }

  render() {
    if (this.pureCountEl) {
      this.pureCountEl.textContent = String(this.data.pureMathematicianCount || 0);
    }

    if (this.barsEl) {
      this.barsEl.innerHTML = Object.entries(CATEGORY_META)
        .map(([key, meta]) => {
          const stat = this.data[key] || { hit: 0, total: 0 };
          const pct = stat.total === 0 ? 0 : Math.round((stat.hit / stat.total) * 100);
          return `
            <div class="stat-bar-row">
              <div class="stat-bar-head">
                <span>${meta.label}</span>
                <strong class="mono">${stat.total === 0 ? 'Məlumat yoxdur' : `${pct}% (${stat.hit}/${stat.total})`}</strong>
              </div>
              <div class="stat-track">
                <div class="stat-fill" style="width:${pct}%; background:${meta.color};"></div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    if (this.weakestEl) {
      const weak = this.getWeakestCategory();
      if (weak) {
        this.weakestEl.innerHTML =
          `<b>Adaptiv Diaqnostika:</b> Ən zəif mövzu — <b>${weak.label} (${weak.pct}%)</b>. ` +
          `Növbəti missiyalar bu mövzuya uyğunlaşdırılır!`;
      } else {
        this.weakestEl.innerHTML =
          `<b>Adaptiv Diaqnostika:</b> Bütün mövzular üzrə performans balanslıdır!`;
      }
    }
  }
}
