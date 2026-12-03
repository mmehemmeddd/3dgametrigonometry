/**
 * 4 Mərhələli Missiya Sistemi:
 * - Missiya 1 (Təlim): Yalnız 30°, 45°, 60° bucaqları ilə yaxın hədəflər
 * - Missiya 2 (Yüksəklik): Katet və hipotenuz hesablamaları ilə hündür qüllələrdəki radarlar
 * - Missiya 3 (Vahid Çevrə): 360° orbitdəki dronları radian dəyərləri ilə vurmaq
 * - Missiya 4 (Boss Döyüşü): Səmadakı Komanda Dirijablının 3 generatorunu vaxt bitmədən məhv etmək
 */
export const MISSIONS = [
  {
    id: 1,
    name: 'MİSSİYA 1 · TƏLİM',
    objective: '30°, 45° və 60° bucaqları ilə 3 yaxın hədəfi vurun',
    reminder:
      'Yüksəliş bucağı θ üçün katetlərin nisbəti tan θ = Qarşı (y) / Bitişik (x) düsturu ilə hesablanır (30°, 45°, 60°).',
    svg: `
      <svg viewBox="0 0 240 84" class="mb-svg" aria-hidden="true">
        <line x1="26" y1="70" x2="195" y2="70" stroke="#00ff88" stroke-width="2.5"/>
        <line x1="195" y1="70" x2="195" y2="16" stroke="#00b4ff" stroke-width="2.5"/>
        <line x1="26" y1="70" x2="195" y2="16" stroke="#ff5a2f" stroke-width="2.5"/>
        <text x="110" y="81" fill="#8ce99a" font-size="10" text-anchor="middle" font-family="Consolas">x (Üfüqi)</text>
        <text x="210" y="45" fill="#74c0fc" font-size="10" text-anchor="middle" font-family="Consolas">y</text>
        <text x="64" y="64" fill="#ffd43b" font-size="11" font-family="Consolas">θ = 30°/45°/60°</text>
      </svg>`,
    timeLimit: 0,
  },
  {
    id: 2,
    name: 'MİSSİYA 2 · YÜKSƏKLİK',
    objective: 'Hündür qüllələrdəki 3 radar modulunu məhv edin',
    reminder:
      'Hündür qüllələrdəki hədəflər üçün sin θ = y / d və cos θ = x / d katet-hipotenuz nisbətlərindən istifadə edin.',
    svg: `
      <svg viewBox="0 0 240 84" class="mb-svg" aria-hidden="true">
        <rect x="174" y="24" width="24" height="48" fill="none" stroke="#74c0fc" stroke-width="1.5"/>
        <circle cx="186" cy="18" r="6" fill="#00b4ff"/>
        <line x1="28" y1="72" x2="186" y2="72" stroke="#00ff88" stroke-width="2"/>
        <line x1="186" y1="72" x2="186" y2="18" stroke="#00b4ff" stroke-width="2"/>
        <line x1="28" y1="72" x2="186" y2="18" stroke="#ff5a2f" stroke-width="2.2"/>
        <text x="102" y="38" fill="#ffa8a8" font-size="11" text-anchor="middle" font-family="Consolas">sin θ = y / d</text>
      </svg>`,
    timeLimit: 0,
  },
  {
    id: 3,
    name: 'MİSSİYA 3 · VAHİD ÇEVRƏ',
    objective: '360° orbitdəki 4 hədəfi radian dəyərləri ilə vurun',
    reminder:
      'Vahid çevrədə rüb işarələrinə görə (cos θ, sin θ) koordinatları uyğun radianı (π/6, π/4, 2π/3, 5π/4, 7π/4) müəyyən edir.',
    svg: `
      <svg viewBox="0 0 240 84" class="mb-svg" aria-hidden="true">
        <circle cx="120" cy="42" r="32" fill="rgba(0,229,255,0.08)" stroke="#00e5ff" stroke-width="1.8"/>
        <line x1="76" y1="42" x2="164" y2="42" stroke="#00ff88" stroke-width="1.3"/>
        <line x1="120" y1="6" x2="120" y2="78" stroke="#00b4ff" stroke-width="1.3"/>
        <text x="142" y="28" fill="#a8ffda" font-size="10" text-anchor="middle" font-family="Consolas">I (+,+)</text>
        <text x="98" y="28" fill="#b2f7ff" font-size="10" text-anchor="middle" font-family="Consolas">II (-,+)</text>
        <text x="98" y="60" fill="#ffe0b2" font-size="10" text-anchor="middle" font-family="Consolas">III (-,-)</text>
        <text x="142" y="60" fill="#f3d9fa" font-size="10" text-anchor="middle" font-family="Consolas">IV (+,-)</text>
      </svg>`,
    timeLimit: 0,
  },
  {
    id: 4,
    name: 'MİSSİYA 4 · EPİK BOSS DÖYÜŞÜ',
    objective: 'Zirehli Komanda Kreyserinin 3 enerji qalxanını (sin, cos, tan) 60 saniyədə məhv edin',
    reminder:
      'Komanda Kreyserinin sin θ, cos θ və tan θ enerji qalxanlarını və külək vektorunu 60 saniyə ərzində ardıcıl məhv edin!',
    svg: `
      <svg viewBox="0 0 240 84" class="mb-svg" aria-hidden="true">
        <ellipse cx="120" cy="36" rx="68" ry="20" fill="rgba(201,42,42,0.22)" stroke="#ff6b6b" stroke-width="2"/>
        <circle cx="174" cy="42" r="5" fill="#00e5ff"/>
        <circle cx="120" cy="58" r="5" fill="#ff4d4f"/>
        <circle cx="68" cy="42" r="5" fill="#ff922b"/>
        <text x="120" y="78" fill="#ffd43b" font-size="10" text-anchor="middle" font-family="Consolas">SIN / COS / TAN QALXANLARI · LİMİT: 60s</text>
      </svg>`,
    timeLimit: 60,
  },
];

export class MissionManager {
  constructor({ onStartMission }) {
    this.onStartMission = onStartMission;
    this.currentMission = 1;
    this.isBriefingOpen = true;
    this.isFinished = false;
    this.bossTimeLeft = 60;

    // HUD & Overlay DOM
    this.hudTitleEl = document.getElementById('hud-mission-title');
    this.hudProgressEl = document.getElementById('hud-mission-progress');
    this.bossTimerWrapEl = document.getElementById('hud-boss-timer-wrap');
    this.bossTimerEl = document.getElementById('hud-boss-timer');

    this.briefingOverlay = document.getElementById('mission-briefing');
    this.briefBadgeEl = document.getElementById('mb-badge');
    this.briefTitleEl = document.getElementById('mb-title');
    this.briefObjEl = document.getElementById('mb-objective');
    this.briefDiagramEl = document.getElementById('mb-diagram');
    this.briefReminderEl = document.getElementById('mb-reminder');
    this.briefBtnEl = document.getElementById('mb-start-btn');

    this.briefBtnEl?.addEventListener('click', () => {
      this.startCurrentMission();
    });
  }

  getMissionConfig(missionNum = this.currentMission) {
    return MISSIONS[missionNum - 1] || MISSIONS[0];
  }

  showBriefing(missionNum, customState = null) {
    this.currentMission = missionNum;
    const cfg = this.getMissionConfig(missionNum);
    this.isBriefingOpen = true;

    if (customState === 'victory') {
      this.isFinished = true;
      this.briefBadgeEl.textContent = 'BÜTÜN MİSSİYALAR TAMAMLANDI';
      this.briefTitleEl.textContent = 'QƏLƏBƏ! KOMANDA DİRİJABLI MƏHV EDİLDİ';
      this.briefObjEl.textContent = 'Bütün 4 mərhələni uğurla tamamladınız.';
      this.briefDiagramEl.innerHTML = cfg.svg;
      this.briefReminderEl.textContent =
        'Triqonometriya ustası olaraq bütün yüksəliş bucaqlarını, nisbətləri və vahid çevrə radianlarını dəqiq hesabladınız!';
      this.briefBtnEl.textContent = 'YENİDƏN BAŞLA (MİSSİYA 1)';
    } else if (customState === 'timeout') {
      this.briefBadgeEl.textContent = 'VAXT BİTDİ · MİSSİYA 4';
      this.briefTitleEl.textContent = 'KOMANDA KREYSERİ QAÇDI!';
      this.briefObjEl.textContent = '60 saniyə ərzində 3 enerji qalxanının hamısı məhv edilmədi.';
      this.briefDiagramEl.innerHTML = cfg.svg;
      this.briefReminderEl.textContent = cfg.reminder;
      this.briefBtnEl.textContent = 'MİSSİYA 4-Ü TƏKRARLA';
    } else {
      this.isFinished = false;
      this.briefBadgeEl.textContent = `MƏRHƏLƏ ${missionNum} / 4`;
      this.briefTitleEl.textContent = cfg.name;
      this.briefObjEl.textContent = cfg.objective;
      this.briefDiagramEl.innerHTML = cfg.svg;
      this.briefReminderEl.textContent = cfg.reminder;
      this.briefBtnEl.textContent = `MİSSİYA ${missionNum}-Ə BAŞLA`;
    }

    this.briefingOverlay.classList.remove('hidden');
  }

  startCurrentMission() {
    const isFreshRestart = this.isFinished;
    if (this.isFinished) {
      this.currentMission = 1;
      this.isFinished = false;
    }
    const cfg = this.getMissionConfig(this.currentMission);
    this.bossTimeLeft = cfg.timeLimit || 0;
    this.isBriefingOpen = false;
    this.briefingOverlay.classList.add('hidden');
    this.onStartMission(this.currentMission, isFreshRestart);
  }

  updateHUDProgress({ destroyed, total }) {
    const cfg = this.getMissionConfig(this.currentMission);
    if (this.hudTitleEl) {
      this.hudTitleEl.textContent = cfg.name;
    }
    if (this.hudProgressEl) {
      this.hudProgressEl.textContent =
        this.currentMission === 4
          ? `Generator: ${destroyed} / ${total}`
          : `Hədəf: ${destroyed} / ${total}`;
    }

    if (this.bossTimerWrapEl && this.bossTimerEl) {
      const showTimer = this.currentMission === 4 && !this.isBriefingOpen;
      this.bossTimerWrapEl.classList.toggle('hidden', !showTimer);
      if (showTimer) {
        const secs = Math.max(0, Math.ceil(this.bossTimeLeft));
        const mm = String(Math.floor(secs / 60)).padStart(2, '0');
        const ss = String(secs % 60).padStart(2, '0');
        this.bossTimerEl.textContent = `${mm}:${ss}`;
        this.bossTimerEl.classList.toggle('urgent', secs <= 20);
      }
    }
  }

  tickTimer(deltaTime, isPaused) {
    if (this.currentMission !== 4 || this.isBriefingOpen || isPaused || this.isFinished) {
      return false;
    }
    this.bossTimeLeft = Math.max(0, this.bossTimeLeft - deltaTime);
    if (this.bossTimerEl) {
      const secs = Math.ceil(this.bossTimeLeft);
      const mm = String(Math.floor(secs / 60)).padStart(2, '0');
      const ss = String(secs % 60).padStart(2, '0');
      this.bossTimerEl.textContent = `${mm}:${ss}`;
      this.bossTimerEl.classList.toggle('urgent', secs <= 20);
    }
    return this.bossTimeLeft <= 0;
  }
}
