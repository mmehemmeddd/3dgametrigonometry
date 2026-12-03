import { InfiniteMissionGenerator } from './MissionGenerator.js';

/**
 * Sonsuz Prosedural Missiya İdarəçisi (Level 1 -> ∞):
 * - Tier 1 (Level 1–5): Asan / Təməl
 * - Tier 2 (Level 6–15): Orta / Taktiki (Yan düşmənlər)
 * - Tier 3 (Level 16–30): Çətin / Vahid Çevrə
 * - Tier 4 (Level 31+): Ekspert / Sinuslar-Kosinuslar teoremi
 * - Ekranda Dəqiq Təlimat, Verilən Məlumatlar və Canlı Yoxlama Siyahısı (Live Checklist)
 */
export class MissionManager {
  constructor({ onStartMission }) {
    this.onStartMission = onStartMission;
    this.generator = new InfiniteMissionGenerator();
    this.currentMission = 1;
    this.currentMissionData = null;
    this.isBriefingOpen = true;
    this.isFinished = false;
    this.bossTimeLeft = 0;

    // HUD & Briefing DOM Elementləri
    this.hudTitleEl = document.getElementById('hud-mission-title');
    this.hudProgressEl = document.getElementById('hud-mission-progress');
    this.hudObjectiveEl = document.getElementById('hud-mission-objective');
    this.hudKnownParamsEl = document.getElementById('hud-known-params');
    this.hudChecklistEl = document.getElementById('hud-checklist');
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

  prepareMission(level = this.currentMission, playerPos = null, weakestCategory = null) {
    this.currentMission = level;
    this.currentMissionData = this.generator.generateMission(
      level,
      playerPos || undefined,
      weakestCategory
    );
    return this.currentMissionData;
  }

  getMissionConfig(missionNum = this.currentMission) {
    if (this.currentMissionData && this.currentMissionData.level === missionNum) {
      return {
        ...this.currentMissionData,
        name: this.currentMissionData.badgeText,
        objective: this.currentMissionData.objectiveText,
        reminder: this.currentMissionData.reminderFormula,
      };
    }
    const tierInfo = this.generator.getTierInfo(missionNum);
    return {
      id: missionNum,
      name: `MİSSİYA #${missionNum} • ${tierInfo.difficultyLabel}`,
      objective: 'Hədəfləri triqonometrik hesablama ilə məhv edin.',
      reminder: 'tan(θ) = Qarşı / Bitişik · sin(θ) = Qarşı / Hipotenuz',
      timeLimit: tierInfo.timeLimit,
    };
  }

  _buildBriefingSvg(missionData) {
    const primary = missionData.targets.find((t) => t.role === 'primary');
    const formula = primary?.mathSpec?.formulaHint || 'tan(θ) = y / x';
    const sideBadge =
      missionData.sideCount > 0
        ? `${missionData.sideCount} Yan Düşmən (${missionData.sideMode === 'mandatory' ? 'Məcburi Qalxan' : 'Bonus'})`
        : 'Tək Hədəf · Təməl Hesablama';

    return `
      <svg viewBox="0 0 240 86" class="mb-svg" aria-hidden="true">
        <line x1="26" y1="68" x2="188" y2="68" stroke="#3B82F6" stroke-width="2.5"/>
        <line x1="188" y1="68" x2="188" y2="16" stroke="#EF4444" stroke-width="2.5"/>
        <line x1="26" y1="68" x2="188" y2="16" stroke="#10B981" stroke-width="2.5"/>
        <text x="108" y="80" fill="#60A5FA" font-size="9.5" text-anchor="middle" font-family="Consolas">Bitişik (x)</text>
        <text x="206" y="44" fill="#F87171" font-size="9.5" text-anchor="middle" font-family="Consolas">Qarşı (y)</text>
        <text x="100" y="34" fill="#34D399" font-size="9.5" text-anchor="middle" font-family="Consolas">${formula}</text>
        <text x="120" y="12" fill="#F59E0B" font-size="9.5" text-anchor="middle" font-family="Consolas">${sideBadge}</text>
      </svg>`;
  }

  showBriefing(level = this.currentMission, customState = null, playerPos = null, weakestCategory = null) {
    this.currentMission = level;
    const data = this.prepareMission(level, playerPos, weakestCategory);
    this.isBriefingOpen = true;
    this.isFinished = false;

    if (customState === 'defeat') {
      this.briefBadgeEl.textContent = `CAN BİTDİ (0 HP) • MİSSİYA #${level}`;
      this.briefTitleEl.textContent = 'MƏĞLUB OLDUN';
      this.briefObjEl.textContent = 'Düşmən əks-hücumu canını bitirdi. Yenidən cəhd et!';
      this.briefDiagramEl.innerHTML = this._buildBriefingSvg(data);
      this.briefReminderEl.textContent = `Düstur: ${data.reminderFormula}`;
      this.briefBtnEl.textContent = 'MƏĞLUB OLDUN — YENİDƏN CƏHD ET';
    } else if (customState === 'timeout') {
      this.briefBadgeEl.textContent = `VAXT BİTDİ • MİSSİYA #${level}`;
      this.briefTitleEl.textContent = 'KOMANDA KREYSERİ QAÇDI!';
      this.briefObjEl.textContent = data.objectiveText;
      this.briefDiagramEl.innerHTML = this._buildBriefingSvg(data);
      this.briefReminderEl.textContent = `Düstur: ${data.reminderFormula}`;
      this.briefBtnEl.textContent = `MİSSİYA #${level}-İ TƏKRARLA`;
    } else {
      this.briefBadgeEl.textContent = `TIER ${data.tier} • ${data.difficultyLabel}`;
      this.briefTitleEl.textContent = data.badgeText;
      this.briefObjEl.textContent = data.objectiveText;
      this.briefDiagramEl.innerHTML = this._buildBriefingSvg(data);
      this.briefReminderEl.textContent = `Əsas Düstur: ${data.reminderFormula}`;
      this.briefBtnEl.textContent = `MİSSİYA #${level}-Ə BAŞLA`;
    }

    this.briefingOverlay.classList.remove('hidden');
  }

  startCurrentMission() {
    const isFreshRestart = this.isFinished;
    if (this.isFinished) {
      this.currentMission = 1;
      this.isFinished = false;
    }
    if (!this.currentMissionData || this.currentMissionData.level !== this.currentMission) {
      this.prepareMission(this.currentMission);
    }
    this.bossTimeLeft = this.currentMissionData.timeLimit || 0;
    this.isBriefingOpen = false;
    this.briefingOverlay.classList.add('hidden');
    this.onStartMission(this.currentMission, isFreshRestart, this.currentMissionData);
  }

  updateProceduralHUD({ missionData, progress, activeTarget }) {
    if (!missionData) return;
    if (this.hudTitleEl) {
      const levelTag = String(missionData.level).padStart(2, '0');
      const taskShort = activeTarget?.mathSpec?.unknownLabel?.includes('θ')
        ? 'Bucağı tap'
        : activeTarget?.mathSpec?.unknownLabel || 'Hədəfi vur';
      this.hudTitleEl.textContent = `MİSSİYA ${levelTag} — ${taskShort}`;
    }
    if (this.hudObjectiveEl) {
      this.hudObjectiveEl.textContent = missionData.objectiveText;
    }

    if (this.hudKnownParamsEl) {
      const targetSpec = activeTarget?.mathSpec;
      if (targetSpec) {
        this.hudKnownParamsEl.innerHTML = `
          <span class="kp-pill adj">Bitişik (x): <b>${targetSpec.x} m</b></span>
          <span class="kp-pill opp">Qarşı (y): <b>${targetSpec.y} m</b></span>
          <span class="kp-pill hyp">Hip (d): <b>${targetSpec.d} m</b></span>
          <span class="kp-pill theta">Axtarılan: <b>${targetSpec.unknownLabel}</b></span>
        `;
      } else {
        this.hudKnownParamsEl.innerHTML = '';
      }
    }

    if (this.hudChecklistEl && progress) {
      const items = [];
      if (progress.totalSide > 0) {
        const sideDone =
          missionData.sideMode === 'mandatory'
            ? progress.mandatorySidesAlive === 0
            : progress.killedSide > 0;
        const modeTag = missionData.sideMode === 'mandatory' ? 'Məcburi' : 'Bonus';
        items.push(`
          <div class="cl-item ${sideDone ? 'done' : ''}">
            <span class="cl-box">${sideDone ? '✓' : ' '}</span>
            <span>Yan düşməni məhv et (${progress.killedSide}/${progress.totalSide} · ${modeTag})</span>
          </div>
        `);
      }
      const primDone = progress.killedPrimary === progress.totalPrimary && progress.totalPrimary > 0;
      items.push(`
        <div class="cl-item ${primDone ? 'done' : ''}">
          <span class="cl-box">${primDone ? '✓' : ' '}</span>
          <span>Əsas hədəfi vur (${progress.killedPrimary}/${progress.totalPrimary})</span>
        </div>
      `);
      this.hudChecklistEl.innerHTML = items.join('');
    }

    if (this.hudProgressEl && progress) {
      const totalReq = progress.totalPrimary + progress.mandatorySidesTotal;
      const doneReq = totalReq - progress.remainingMandatory;
      this.hudProgressEl.textContent = `${doneReq} / ${totalReq}`;
    }

    if (this.bossTimerWrapEl && this.bossTimerEl) {
      const showTimer = (missionData.timeLimit || 0) > 0 && !this.isBriefingOpen;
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

  updateHUDProgress({ destroyed, total }) {
    if (this.hudProgressEl) {
      this.hudProgressEl.textContent = `${destroyed} / ${total}`;
    }
  }

  tickTimer(deltaTime, isPaused) {
    const limit = this.currentMissionData?.timeLimit || 0;
    if (limit <= 0 || this.isBriefingOpen || isPaused || this.isFinished) {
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
