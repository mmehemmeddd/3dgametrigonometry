/**
 * PUBG Tərzi İnventar, Silah Təkmilləşdirmə (Arsenal) və Can / Zireh Sistemi:
 * - [B] düyməsi ilə açılan Arsenal mağazası
 * - M24 Standart (8x Dürbün) — pulsuz standart silah
 * - AWM Hiper-Snayper (150 XP): 15x Termal Dürbün (divar arxasından düşməni işıqlandırır) + Lazer Məsafəölçən
 * - Zireh Dəsti / Level 3 Vest (100 XP): Canı (100 HP) + Zirehi (100) tam bərpa edir
 */
export const WEAPON_SPECS = {
  m24: {
    id: 'm24',
    name: 'M24 STANDART',
    hudTitle: 'M24 STANDART · 7.62mm',
    scopeLabel: '8x SNAYPER DÜRBÜNÜ',
    scopeFov: 20,
    maxAmmo: 5,
    thermal: false,
    laserRangefinder: false,
    lockSpeedMult: 1.0,
    costXP: 0,
  },
  awm: {
    id: 'awm',
    name: 'AWM HİPER-SNAYPER',
    hudTitle: 'AWM HİPER · .338 MAGNUM',
    scopeLabel: '15x TERMAL DÜRBÜN + LAZER',
    scopeFov: 11,
    maxAmmo: 6,
    thermal: true,
    laserRangefinder: true,
    lockSpeedMult: 1.55,
    costXP: 150,
  },
};

export const VEST_COST_XP = 100;

export class ArsenalManager {
  constructor(audio, gamification, { onToast, onEquipWeapon, onHealthZero, onCloseRequest }) {
    this.audio = audio;
    this.gamification = gamification;
    this.onToast = onToast;
    this.onEquipWeapon = onEquipWeapon;
    this.onHealthZero = onHealthZero;
    this.onCloseRequest = onCloseRequest;

    this.isOpen = false;
    this.unlockedAWM = false;
    this.activeWeaponId = 'm24';

    this.hp = 100;
    this.maxHp = 100;
    this.armor = 50;
    this.maxArmor = 100;

    // DOM Elementləri
    this.modalEl = document.getElementById('arsenal-modal');
    this.xpTextEl = document.getElementById('arsenal-xp-val');
    this.closeBtnEl = document.getElementById('arsenal-close-btn');
    this.hudOpenBtnEl = document.getElementById('arsenal-open-btn');

    this.btnM24 = document.getElementById('buy-m24-btn');
    this.btnAWM = document.getElementById('buy-awm-btn');
    this.btnVest = document.getElementById('buy-vest-btn');

    this.hpFillEl = document.getElementById('hud-hp-fill');
    this.hpValEl = document.getElementById('hud-hp-val');
    this.armorFillEl = document.getElementById('hud-armor-fill');
    this.armorValEl = document.getElementById('hud-armor-val');
    this.ammoTitleEl = document.getElementById('hud-weapon-title');
    this.scopeLabelEl = document.getElementById('scope-type-label');
    this.damageVignetteEl = document.getElementById('damage-vignette');

    this.damageFlashTimer = 0;

    this._bindEvents();
    this.refreshUI();
  }

  _bindEvents() {
    this.closeBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.close(true);
    });

    this.hudOpenBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.open();
    });

    this.btnM24?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.equipWeapon('m24');
    });

    this.btnAWM?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.unlockedAWM) {
        this.equipWeapon('awm');
      } else {
        this.buyAWM();
      }
    });

    this.btnVest?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.buyVest();
    });
  }

  getActiveWeaponSpec() {
    return WEAPON_SPECS[this.activeWeaponId] || WEAPON_SPECS.m24;
  }

  open() {
    this.isOpen = true;
    this.modalEl?.classList.remove('hidden');
    this.refreshUI();
  }

  close(requestLock = false) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.modalEl?.classList.add('hidden');
    if (requestLock) {
      this.onCloseRequest?.();
    }
  }

  equipWeapon(id) {
    if (id === 'awm' && !this.unlockedAWM) return false;
    this.activeWeaponId = id;
    const spec = this.getActiveWeaponSpec();
    this.audio.playPurchase();
    this.onToast?.(`${spec.name} TƏCHİZ EDİLDİ!`);
    this.onEquipWeapon?.(spec);
    this.refreshUI();
    return true;
  }

  buyAWM() {
    const cost = WEAPON_SPECS.awm.costXP;
    if (this.gamification.xp < cost) {
      this.audio.playDryFire();
      this.onToast?.(`AWM ÜÇÜN ${cost} XP LAZIMDIR (HAZIRDA: ${this.gamification.xp} XP)`);
      return false;
    }
    this.gamification.xp -= cost;
    this.gamification.refreshUI();
    this.unlockedAWM = true;
    this.equipWeapon('awm');
    this.onToast?.('AWM HİPER-SNAYPER (15x TERMAL + LAZER) AÇILDI!');
    return true;
  }

  buyVest() {
    if (this.hp >= this.maxHp && this.armor >= this.maxArmor && this.gamification.shields >= 3) {
      this.onToast?.('CAN VƏ LEVEL 3 ZİREH ARTIQ TAMDIR!');
      return false;
    }
    if (this.gamification.xp < VEST_COST_XP) {
      this.audio.playDryFire();
      this.onToast?.(`LEVEL 3 ZİREH ÜÇÜN ${VEST_COST_XP} XP LAZIMDIR`);
      return false;
    }
    this.gamification.xp -= VEST_COST_XP;
    this.hp = this.maxHp;
    this.armor = this.maxArmor;
    this.gamification.shields = this.gamification.maxShields;
    this.gamification.refreshUI();
    this.audio.playPurchase();
    this.onToast?.('LEVEL 3 ZİREH DƏSTİ AKTİV! CAN VƏ QALXANLAR BƏRPA OLUNDU!');
    this.refreshUI();
    return true;
  }

  /**
   * Düşmən əks-hücumunda birbaşa 25 HP azaldır və 0.4s qırmızı zərbə effekti yaradır.
   */
  applyCounterDamage(amount = 25) {
    this.hp = Math.max(0, this.hp - amount);
    this.damageFlashTimer = 0.4;
    this.audio.playEnemyShot();
    this.audio.playPlayerHit();
    this.refreshUI();

    if (this.hp <= 0) {
      this.onHealthZero?.();
    }
    return { hp: this.hp };
  }

  healHp(amount = 15) {
    const prev = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.refreshUI();
    return this.hp - prev;
  }

  applyDamage(rawAmount = 25) {
    return this.applyCounterDamage(rawAmount);
  }

  resetHealth() {
    this.hp = this.maxHp;
    this.armor = 50;
    this.damageFlashTimer = 0;
    this.refreshUI();
  }

  resetAll() {
    this.unlockedAWM = false;
    this.activeWeaponId = 'm24';
    this.resetHealth();
    this.onEquipWeapon?.(this.getActiveWeaponSpec());
    this.refreshUI();
  }

  update(deltaTime) {
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - deltaTime);
    }
    if (this.damageVignetteEl) {
      const lowHpPulse = this.hp <= 25 ? 0.2 + 0.14 * Math.abs(Math.sin(performance.now() * 0.006)) : 0;
      const flashAlpha = (this.damageFlashTimer / 0.4) * 0.85;
      const opacity = Math.max(lowHpPulse, flashAlpha);
      this.damageVignetteEl.style.opacity = opacity.toFixed(3);
    }
  }

  refreshUI() {
    const spec = this.getActiveWeaponSpec();
    if (this.xpTextEl) {
      this.xpTextEl.textContent = `${this.gamification.xp} XP`;
    }
    if (this.hpFillEl) {
      this.hpFillEl.style.width = `${Math.round((this.hp / this.maxHp) * 100)}%`;
      this.hpFillEl.style.background =
        this.hp > 50
          ? 'linear-gradient(90deg, #20c997, #00ff88)'
          : this.hp > 25
            ? 'linear-gradient(90deg, #ff922b, #ffd43b)'
            : 'linear-gradient(90deg, #e03131, #ff6b6b)';
    }
    if (this.hpValEl) {
      this.hpValEl.textContent = `${this.hp} HP`;
    }
    if (this.armorFillEl) {
      this.armorFillEl.style.width = `${Math.round((this.armor / this.maxArmor) * 100)}%`;
    }
    if (this.armorValEl) {
      this.armorValEl.textContent = `${this.armor} ZİREH`;
    }
    if (this.ammoTitleEl) {
      this.ammoTitleEl.textContent = spec.hudTitle;
    }
    if (this.scopeLabelEl) {
      this.scopeLabelEl.textContent = spec.scopeLabel;
    }

    if (this.btnM24) {
      const isM24 = this.activeWeaponId === 'm24';
      this.btnM24.textContent = isM24 ? 'TƏCHİZ EDİLİB ✓' : 'SEÇ (PULSUZ)';
      this.btnM24.disabled = isM24;
    }
    if (this.btnAWM) {
      if (this.unlockedAWM) {
        const isAWM = this.activeWeaponId === 'awm';
        this.btnAWM.textContent = isAWM ? 'TƏCHİZ EDİLİB ✓' : 'TƏCHİZ ET';
        this.btnAWM.disabled = isAWM;
      } else {
        this.btnAWM.textContent = `AÇ (${WEAPON_SPECS.awm.costXP} XP)`;
        this.btnAWM.disabled = false;
      }
    }
    if (this.btnVest) {
      this.btnVest.textContent = `AL VƏ BƏRPA ET (${VEST_COST_XP} XP)`;
    }
  }
}
