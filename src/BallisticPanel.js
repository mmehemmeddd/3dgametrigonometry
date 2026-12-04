import * as THREE from 'three';
import { SniperRifle } from './SniperRifle.js';
import { UNIT_CIRCLE_ANGLES } from './UnitCircleRadar.js';

/**
 * Dürbünlə hədəfə kilidlənərkən sağ tərəfdə açılan Ballistik Hesablama Paneli.
 * - Verilmiş katetlərə/hipotenuza əsasən yüksəliş bucağı (θ) və ya
 *   triqonometrik nisbət (sin θ, cos θ, tan θ) sualları yaradır.
 * - Seçilən cavaba uyğun olaraq həm oyunçunun 3D tüfənginin, həm də
 *   paneldəki 3D yan görünüş snayper modelinin lüləsini həmin bucağa tənzimləyir.
 */
export class BallisticPanel {
  constructor(audio, onSelectAngle, onSubmitFire = null, onValidationToast = null) {
    this.audio = audio;
    this.onSelectAngle = onSelectAngle;
    this.onSubmitFire = onSubmitFire;
    this.onValidationToast = onValidationToast;

    this.panelEl = document.getElementById('ballistic-panel');
    this.modeEl = document.getElementById('bp-mode');
    this.valXEl = document.getElementById('bp-val-x');
    this.valYEl = document.getElementById('bp-val-y');
    this.valDEl = document.getElementById('bp-val-d');
    this.questionEl = document.getElementById('bp-question');
    this.windRowEl = document.getElementById('bp-wind-row');
    this.laserAssistEl = document.getElementById('bp-laser-assist');
    this.optionsEl = document.getElementById('bp-options');
    this.feedbackEl = document.getElementById('bp-feedback');
    this.barrelAngleEl = document.getElementById('bp-barrel-angle');
    this.previewBoxEl = document.getElementById('barrel-preview-box');
    this.angleInputEl = document.getElementById('bp-angle-input');
    this.submitBtnEl = document.getElementById('bp-submit-btn');
    this.shortGivenEl = document.getElementById('bp-short-given');

    this.isOpen = false;
    this.currentTargetId = null;
    this.currentChallenge = null;
    this.currentMode = 'angle';
    this.currentHorizDist = 20;
    this.pendingStage2Context = null;
    this.stage = 1;
    this.solvedCorrectly = false;
    this.hasSelectedAnswer = false;
    this.selectedOption = null;
    this.trueAngleDeg = 0;
    this.previewAngleDeg = null;
    this.questionCounter = 0;
    this.questionStartTime = performance.now();
    this.lastAnswerTimeSec = 0;
    this.isPerfectAnswer = false;

    this.selectedAngleDeg = 0;
    this.visualAngleDeg = 0;

    this._init3DBarrelPreview();
    this._bindInputControls();
  }

  _bindInputControls() {
    this.angleInputEl?.addEventListener('input', () => {
      this.audio.inputTick?.();
      const cleaned = this.angleInputEl.value.replace(/°/g, '').replace(',', '.').trim();
      if (cleaned === '' || cleaned === '-' || cleaned === '+') {
        this.previewAngleDeg = null;
        return;
      }
      const num = Number(cleaned);
      if (Number.isFinite(num) && num >= -85 && num <= 85) {
        this.previewAngleDeg = num;
        this.selectedAngleDeg = num;
        this.onSelectAngle(num, false);
        this.audio.laserAim?.(num);
      }
    });

    this.angleInputEl?.addEventListener('keydown', (e) => {
      if (e.code === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        this.submitAnswerAndFire();
      }
    });

    this.submitBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.submitAnswerAndFire();
    });
  }

  submitAnswerAndFire() {
    if (!this.isOpen) return false;
    const raw = (this.angleInputEl?.value || '').replace(/°/g, '').replace(',', '.').trim();

    if (raw === '') {
      if (this.hasSelectedAnswer) {
        this.onSubmitFire?.();
        return true;
      }
      this.audio.playDryFire();
      this.audio.wrongAnswer?.();
      this.feedbackEl.className = 'bp-feedback err';
      this.feedbackEl.textContent = 'Boş göndərmək olmaz — bucaq daxil edin!';
      this.onValidationToast?.('BUCAĞI DAXİL EDİN!');
      this.angleInputEl?.focus();
      return false;
    }

    if (!/^[-+]?\d*\.?\d+$/.test(raw)) {
      this.audio.playDryFire();
      this.audio.wrongAnswer?.();
      this.feedbackEl.className = 'bp-feedback err';
      this.feedbackEl.textContent = 'Yalnız rəqəmlə düzgün bucaq daxil edin (məs: 36.9)!';
      this.onValidationToast?.('YALNIZ RƏQƏMLƏ BUCAQ YAZIN!');
      this.angleInputEl?.focus();
      return false;
    }

    const val = Number(raw);
    const expectsLength =
      this.currentMode === 'side' ||
      this.currentMode === 'law_cosines' ||
      this.currentMode === 'law_sines';
    const minVal = expectsLength ? 0.5 : -85;
    const maxVal = expectsLength ? 500 : 85;
    if (!Number.isFinite(val) || val < minVal || val > maxVal) {
      this.audio.playDryFire();
      this.audio.wrongAnswer?.();
      this.feedbackEl.className = 'bp-feedback err';
      const errMsg = expectsLength
        ? 'Məsafə 0.5 m ilə 500 m arasında olmalıdır!'
        : 'Bucaq -85° ilə +85° arasında olmalıdır!';
      this.feedbackEl.textContent = errMsg;
      this.onValidationToast?.(errMsg.toUpperCase());
      this.angleInputEl?.focus();
      return false;
    }

    let isCorrect = false;
    let isPerfect = false;
    let fireAngleDeg = val;

    if (expectsLength && Number.isFinite(this.expectedLengthVal)) {
      const lenDiff = Math.abs(val - this.expectedLengthVal);
      const angDiff = Math.abs(val - this.trueAngleDeg);
      if (lenDiff <= 0.6) {
        isCorrect = true;
        isPerfect = lenDiff <= 0.08;
        fireAngleDeg = this.trueAngleDeg;
      } else if (angDiff <= 1.8) {
        isCorrect = true;
        isPerfect = angDiff <= 0.35;
        fireAngleDeg = val;
      }
    } else {
      isCorrect = Math.abs(val - this.trueAngleDeg) <= 1.8;
      isPerfect = isCorrect && Math.abs(val - this.trueAngleDeg) <= 0.35;
    }

    this.lastAnswerTimeSec = (performance.now() - this.questionStartTime) / 1000;
    this.isPerfectAnswer = isPerfect;
    this.selectedAngleDeg = fireAngleDeg;
    this.previewAngleDeg = fireAngleDeg;
    this.hasSelectedAnswer = true;
    this.selectedOption = { label: `${val}`, angleDeg: fireAngleDeg, isCorrect, isPerfect };
    this.solvedCorrectly = isCorrect;
    this.onSelectAngle(fireAngleDeg, isCorrect);

    if (isCorrect) {
      this.audio.playLockConfirmed();
      this.feedbackEl.className = 'bp-feedback ok';
      this.feedbackEl.textContent = `DÜZGÜN (${val}°)! Atəş açılır...`;
    } else {
      const missM = Math.max(
        1.2,
        Math.abs(Math.tan(THREE.MathUtils.degToRad(val)) - Math.tan(THREE.MathUtils.degToRad(this.trueAngleDeg))) *
          this.currentHorizDist
      );
      const dirText = val > this.trueAngleDeg ? 'yuxarı keçəcək' : 'aşağı düşəcək';
      this.audio.playDryFire();
      this.audio.wrongAnswer?.();
      this.feedbackEl.className = 'bp-feedback err';
      this.feedbackEl.textContent = `Səhv (${val}°): Atış ~${missM.toFixed(1)} m ${dirText}!`;
    }

    this.onSubmitFire?.();
    return true;
  }

  _init3DBarrelPreview() {
    // Minimalist HUD-da önizləmə qutusu gizlidirsə lazımsız 2-ci WebGL konteksti yaratma
    if (!this.previewBoxEl || this.previewBoxEl.closest('.bp-legacy-hidden') || getComputedStyle(this.previewBoxEl).display === 'none') {
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.className = 'bp-barrel-canvas';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.previewBoxEl.prepend(canvas);

    this.previewRenderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
    });
    this.previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.previewRenderer.setSize(288, 112, false);

    this.previewScene = new THREE.Scene();
    this.previewCamera = new THREE.PerspectiveCamera(34, 288 / 112, 0.1, 20);
    this.previewCamera.position.set(0.08, 0.15, 1.85);
    this.previewCamera.lookAt(0.08, 0.06, 0);

    const hemi = new THREE.HemisphereLight(0xdff1ff, 0x2b3038, 1.2);
    const dir = new THREE.DirectionalLight(0xfff4dd, 2.2);
    dir.position.set(2, 3, 2.5);
    this.previewScene.add(hemi, dir);

    // Yan görünüş üçün 3D Snayper modeli
    this.previewPivot = new THREE.Group();
    this.previewPivot.position.set(-0.36, -0.14, 0);

    this.previewRifle = new SniperRifle();
    // Lülə sağa baxacaq şəkildə çevir (+X istiqamətinə)
    this.previewRifle.rifleGroup.position.set(0.28, 0, 0);
    this.previewRifle.rifleGroup.rotation.set(0, -Math.PI / 2, 0);
    this.previewPivot.add(this.previewRifle.rifleGroup);

    // Lülə ucundan çıxan lazer istiqamət şüası
    const laserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0.28, 0.02, 0),
      new THREE.Vector3(1.55, 0.02, 0),
    ]);
    const laserMat = new THREE.LineBasicMaterial({
      color: 0x00ff88,
      transparent: true,
      opacity: 0.9,
    });
    this.previewLaser = new THREE.Line(laserGeo, laserMat);
    this.previewPivot.add(this.previewLaser);

    this.previewScene.add(this.previewPivot);
  }

  /**
   * Kilidlənmiş hədəfin üçbucaq ölçülərinə görə paneli açır və sual yaradır.
   */
  openForTarget(
    targetId,
    {
      horizDist,
      absHeight,
      hypDist,
      angleDeg,
      targetType = 'target',
      unitCircleInfo = null,
      missionNumber = 1,
      fixedAngleDeg = null,
      windInfo = null,
      laserRangefinder = false,
      trigMode = null,
      mathSpec = null,
    }
  ) {
    const isNewTarget = !this.isOpen || this.currentTargetId !== targetId;
    this.isOpen = true;
    this.panelEl.classList.remove('hidden');

    // Prosedural missiyadan gələn dəqiq triqonometriya ölçüləri varsa onlardan istifadə et (NaN/0 qoruması ilə)
    const safeX = Number.isFinite(Number(mathSpec ? mathSpec.x : horizDist)) ? Number(mathSpec ? mathSpec.x : horizDist) : 20;
    const safeY = Number.isFinite(Number(mathSpec ? mathSpec.y : absHeight)) ? Number(mathSpec ? mathSpec.y : absHeight) : 11.5;
    const safeD = Number.isFinite(Number(mathSpec ? mathSpec.d : hypDist)) ? Number(mathSpec ? mathSpec.d : hypDist) : Math.hypot(safeX, safeY);
    let dispX = safeX;
    let dispY = safeY;
    let dispD = safeD;
    if (!mathSpec && missionNumber === 1 && fixedAngleDeg) {
      dispY = dispX * Math.tan(THREE.MathUtils.degToRad(fixedAngleDeg));
      dispD = Math.hypot(dispX, dispY);
    }

    this.valXEl.textContent = `${Number(dispX).toFixed(1)} m`;
    this.valYEl.textContent = `${Number(dispY).toFixed(1)} m`;
    this.valDEl.textContent = `${Number(dispD).toFixed(1)} m`;
    if (this.shortGivenEl) {
      const aStr = Math.round(Number(dispX) * 10) / 10;
      const bStr = Math.round(Number(dispY) * 10) / 10;
      this.shortGivenEl.textContent = `a=${aStr}  b=${bStr}`;
    }

    if (this.windRowEl) {
      if (windInfo && windInfo.active) {
        const w = windInfo.angleObj;
        this.windRowEl.classList.remove('hidden');
        this.windRowEl.innerHTML =
          `KÜLƏK: <b>${windInfo.speed.toFixed(1)} m/s</b> · ` +
          `<b>${w.quadrant} Rüb</b> (cos ${w.cosSign}, sin ${w.sinSign})`;
      } else {
        this.windRowEl.classList.add('hidden');
      }
    }

    if (this.laserAssistEl) {
      if (laserRangefinder) {
        const tanV = (dispY / Math.max(0.1, dispX)).toFixed(2);
        const sinV = (dispY / Math.max(0.1, dispD)).toFixed(2);
        const cosV = (dispX / Math.max(0.1, dispD)).toFixed(2);
        this.laserAssistEl.classList.remove('hidden');
        this.laserAssistEl.innerHTML =
          `AWM LAZER MƏSAFƏÖLÇƏN: ` +
          `<b>sin θ=${sinV}</b> · <b>cos θ=${cosV}</b> · <b>tan θ=${tanV}</b>`;
      } else {
        this.laserAssistEl.classList.add('hidden');
      }
    }

    // Açıq olduqda fokus məcburiyyəti olmadan yazmağa hazır saxla
    if (isNewTarget) {
      this.currentTargetId = targetId;
      this.stage = 1;
      this.pendingStage2Context = null;
      this.solvedCorrectly = false;
      this.hasSelectedAnswer = false;
      this.selectedOption = null;
      this.previewAngleDeg = null;
      this.questionStartTime = performance.now();
      this.lastAnswerTimeSec = 0;
      this.isPerfectAnswer = false;
      this.currentHorizDist = Number(dispX) || 20;
      this.currentMode = mathSpec?.mode || (targetType === 'orbit' ? 'radian' : 'angle');
      this.trueAngleDeg = mathSpec ? mathSpec.trueAngleDeg : (fixedAngleDeg ?? angleDeg);
      this.selectedAngleDeg = 0;
      this.onSelectAngle(0, false);
      this.expectedLengthVal = null;
      if (mathSpec && (this.currentMode === 'side' || this.currentMode === 'law_cosines' || this.currentMode === 'law_sines')) {
        const correctOpt = mathSpec.options?.find((o) => o.isCorrect);
        const matchNum = correctOpt?.label?.match(/([-+]?\d*\.?\d+)/);
        this.expectedLengthVal = matchNum ? Number(matchNum[1]) : Number(dispD);
      }
      if (this.angleInputEl) {
        this.angleInputEl.value = '';
        this.angleInputEl.placeholder =
          this.currentMode === 'side'
            ? 'd (m)'
            : this.currentMode === 'law_cosines' || this.currentMode === 'law_sines'
              ? 'c (m)'
              : 'θ°';
      }

      if (mathSpec) {
        this.modeEl.textContent = mathSpec.unknownLabel || 'TRİQONOMETRİYA';
        this.questionEl.innerHTML = mathSpec.questionHtml;
        this.currentChallenge = { options: mathSpec.options };
        this._renderOptions();
        this.feedbackEl.className = 'bp-feedback';
        this.feedbackEl.innerHTML = 'Seçim üçün <b>[1–4]</b> sıxın və ya <b>[Tab]</b> ilə klikləyin';
      } else {
        this._generateChallenge({
          horizDist: dispX,
          absHeight: dispY,
          hypDist: dispD,
          angleDeg: fixedAngleDeg ?? angleDeg,
          targetType,
          unitCircleInfo,
          missionNumber,
          fixedAngleDeg,
          windInfo,
          trigMode,
        });
      }
    }
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.currentTargetId = null;
    this.currentChallenge = null;
    this.pendingStage2Context = null;
    this.stage = 1;
    this.hasSelectedAnswer = false;
    this.selectedOption = null;
    this.solvedCorrectly = false;
    this.previewAngleDeg = null;
    if (this.angleInputEl) {
      this.angleInputEl.value = '';
      this.angleInputEl.blur();
    }
    this.panelEl.classList.add('hidden');
  }

  _generateChallenge({
    horizDist,
    absHeight,
    hypDist,
    angleDeg,
    targetType,
    unitCircleInfo,
    missionNumber = 1,
    fixedAngleDeg = null,
    windInfo = null,
    trigMode = null,
  }) {
    this.questionCounter += 1;
    const trueDeg = Math.round(angleDeg);
    const absDeg = Math.max(1, Math.round(Math.abs(angleDeg)));

    // Missiya 2+ üçün Külək və ya Orbit Radianı (Mərhələ 2) hazırlanır
    const needsRadianStage2 =
      missionNumber >= 2 && ((windInfo && windInfo.active) || (targetType === 'orbit' && unitCircleInfo));
    if (needsRadianStage2) {
      const useOrbit = targetType === 'orbit' && unitCircleInfo;
      const radTarget = useOrbit ? unitCircleInfo.snapped : windInfo.angleObj;
      this.pendingStage2Context = {
        radTarget,
        sourceLabel: useOrbit ? 'Orbit hədəfi' : `Külək vektoru (${windInfo.speed.toFixed(1)} m/s)`,
        trueDeg,
      };
    } else {
      this.pendingStage2Context = null;
    }

    let options = [];

    if (missionNumber === 1 && fixedAngleDeg) {
      // Missiya 1 (Təlim): Yalnız 30°, 45°, 60° (və 15°) bucaqları
      this.modeEl.textContent = 'MİSSİYA 1 · TƏLİM (θ)';
      this.questionEl.innerHTML =
        `Katetlər <b>x = ${horizDist.toFixed(1)} m</b>, <b>y = ${absHeight.toFixed(1)} m</b> verilmişdir. ` +
        `Düzgün yüksəliş bucağını (<b>30° / 45° / 60°</b>) seçin:`;

      const trainingAngles = [15, 30, 45, 60];
      options = trainingAngles.map((deg) => ({
        label: `θ = ${deg}°`,
        angleDeg: deg,
        isCorrect: deg === fixedAngleDeg,
      }));
    } else if (missionNumber === 3 && targetType === 'orbit' && unitCircleInfo && !windInfo?.active) {
      options = this._buildRadianOptions(unitCircleInfo.snapped, 'Orbit hədəfi', trueDeg);
    } else {
      const useRatioMode =
        missionNumber === 2 || missionNumber === 4 || targetType === 'towerRadar'
          ? true
          : this.questionCounter % 2 === 0;

      if (!useRatioMode) {
        // Sual Tipi 1: Yüksəliş bucağı (θ) seçimi
        this.modeEl.textContent = needsRadianStage2 ? 'ADDIM 1/2 · YÜKSƏLİŞ (θ)' : 'YÜKSƏLİŞ BUCAĞI (θ)';
        this.questionEl.innerHTML =
          `Katetlər <b>x = ${horizDist.toFixed(1)} m</b>, <b>y = ${absHeight.toFixed(1)} m</b> verilmişdir. ` +
          `Hədəfi vurmaq üçün düzgün <b>θ</b> bucağını seçin:`;

        const pool = [5, 12, 18, 25, 30, 38, 45, 53, 60];
        const distractors = [];
        for (const cand of pool) {
          if (Math.abs(cand - absDeg) >= 6 && distractors.length < 3) {
            distractors.push(cand);
          }
        }
        let fallback = 15;
        while (distractors.length < 3) {
          if (Math.abs(fallback - absDeg) >= 5 && !distractors.includes(fallback)) {
            distractors.push(fallback);
          }
          fallback += 12;
        }

        const sign = angleDeg < 0 ? -1 : 1;
        options = [
          { label: `θ = ${trueDeg}°`, angleDeg: trueDeg, isCorrect: true },
          ...distractors.map((d) => ({
            label: `θ = ${sign * d}°`,
            angleDeg: sign * d,
            isCorrect: false,
          })),
        ];
        options.sort((a, b) => a.angleDeg - b.angleDeg);
      } else {
        // Sual Tipi 2: Triqonometrik nisbət (sin θ, cos θ, tan θ) — Boss qalxanları üçün dəqiq rejim
        const modeTitle = trigMode ? `BOSS QALXANI (${trigMode.toUpperCase()} θ)` : 'TRİQONOMETRİK NİSBƏT';
        this.modeEl.textContent = needsRadianStage2 ? `ADDIM 1/2 · ${modeTitle}` : modeTitle;

        const variant =
          trigMode === 'sin' ? 0 : trigMode === 'cos' ? 1 : trigMode === 'tan' ? 2 : this.questionCounter % 3;
        const sinVal = (absHeight / Math.max(0.1, hypDist)).toFixed(2);
        const cosVal = (horizDist / Math.max(0.1, hypDist)).toFixed(2);
        const tanVal = (absHeight / Math.max(0.1, horizDist)).toFixed(2);

        if (variant === 0) {
          this.questionEl.innerHTML =
            `Hündürlük <b>y = ${absHeight.toFixed(1)} m</b> və Hipotenuz <b>d = ${hypDist.toFixed(1)} m</b> üçün ` +
            `<b>sin θ</b> nisbəti hansıdır?`;
          options = [
            { label: `sin θ = y/d (${sinVal})`, angleDeg: trueDeg, isCorrect: true },
            { label: `cos θ = y/d (${sinVal})`, angleDeg: 30, isCorrect: false },
            { label: `tan θ = x/y`, angleDeg: 45, isCorrect: false },
            { label: `sin θ = x/d (${cosVal})`, angleDeg: 60, isCorrect: false },
          ];
        } else if (variant === 1) {
          this.questionEl.innerHTML =
            `Üfüqi <b>x = ${horizDist.toFixed(1)} m</b> və Hipotenuz <b>d = ${hypDist.toFixed(1)} m</b> üçün ` +
            `<b>cos θ</b> nisbəti hansıdır?`;
          options = [
            { label: `cos θ = x/d (${cosVal})`, angleDeg: trueDeg, isCorrect: true },
            { label: `sin θ = x/d (${cosVal})`, angleDeg: 45, isCorrect: false },
            { label: `tan θ = d/x`, angleDeg: 30, isCorrect: false },
            { label: `cos θ = y/d (${sinVal})`, angleDeg: 60, isCorrect: false },
          ];
        } else {
          this.questionEl.innerHTML =
            `Hündürlük <b>y = ${absHeight.toFixed(1)} m</b> və Üfüqi <b>x = ${horizDist.toFixed(1)} m</b> üçün ` +
            `<b>tan θ</b> nisbəti hansıdır?`;
          options = [
            { label: `tan θ = y/x (${tanVal})`, angleDeg: trueDeg, isCorrect: true },
            { label: `tan θ = x/y`, angleDeg: 60, isCorrect: false },
            { label: `sin θ = y/x`, angleDeg: 30, isCorrect: false },
            { label: `cos θ = x/y`, angleDeg: 45, isCorrect: false },
          ];
        }

        for (let i = options.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [options[i], options[j]] = [options[j], options[i]];
        }
      }
    }

    this.currentChallenge = { options };
    this._renderOptions();
    this.feedbackEl.className = 'bp-feedback';
    this.feedbackEl.innerHTML = 'Seçim üçün <b>[1–4]</b> sıxın və ya <b>[Tab]</b> ilə klikləyin';
  }

  _buildRadianOptions(targetItem, sourceLabel, trueDeg) {
    this.modeEl.textContent = `ADDIM 2/2 · VAHİD ÇEVRƏ (${targetItem.quadrant} RÜB)`;
    this.questionEl.innerHTML =
      `${sourceLabel} <b>${targetItem.quadrant} Rübdə</b> ` +
      `(<b>cos ${targetItem.cosSign}, sin ${targetItem.sinSign}</b>, ≈ <b>${targetItem.deg}°</b>) yönəlir. ` +
      `Düzgün <b>radian</b> dəyərini seçin:`;

    const otherQuadrants = UNIT_CIRCLE_ANGLES.filter(
      (item) => item.radLabel !== targetItem.radLabel && item.quadrant !== targetItem.quadrant
    );
    const sameRef = otherQuadrants.filter((item) => item.deg % 90 === targetItem.deg % 90);
    const distractors = [...sameRef];
    for (const item of otherQuadrants) {
      if (distractors.length >= 3) break;
      if (!distractors.includes(item)) distractors.push(item);
    }

    const wrongAngles = [30, 45, 60];
    const options = [
      { label: `${targetItem.radLabel} rad`, angleDeg: trueDeg, isCorrect: true },
      ...distractors.slice(0, 3).map((d, idx) => ({
        label: `${d.radLabel} rad`,
        angleDeg: Math.abs(wrongAngles[idx] - Math.abs(trueDeg)) >= 6 ? wrongAngles[idx] : trueDeg + 22,
        isCorrect: false,
      })),
    ];

    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    return options;
  }

  _renderOptions() {
    this.optionsEl.innerHTML = '';
    this.currentChallenge.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bp-opt-btn';
      btn.innerHTML = `<span class="opt-key">${idx + 1}</span><span>${opt.label}</span>`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectOption(idx);
      });
      this.optionsEl.appendChild(btn);
    });
  }

  selectOption(index) {
    if (!this.isOpen || !this.currentChallenge) return false;
    const opt = this.currentChallenge.options[index];
    if (!opt) return false;

    this.selectedAngleDeg = opt.angleDeg;
    this.previewAngleDeg = opt.angleDeg;

    const buttons = this.optionsEl.querySelectorAll('.bp-opt-btn');
    buttons.forEach((b, i) => {
      b.classList.remove('correct', 'wrong');
      if (i === index) {
        b.classList.add(opt.isCorrect ? 'correct' : 'wrong');
      }
    });

    if (opt.isCorrect) {
      this.audio.playLockConfirmed();

      // Əgər Mərhələ 1 yeni həll olundusa və Mərhələ 2 (Külək / Orbit Radianı) gözləyirsə:
      if (this.stage === 1 && this.pendingStage2Context) {
        const ctx = this.pendingStage2Context;
        this.stage = 2;
        this.hasSelectedAnswer = false;
        this.solvedCorrectly = false;
        this.onSelectAngle(opt.angleDeg, false);
        const radOptions = this._buildRadianOptions(ctx.radTarget, ctx.sourceLabel, ctx.trueDeg);
        this.currentChallenge = { options: radOptions };
        this._renderOptions();
        this.feedbackEl.className = 'bp-feedback ok';
        this.feedbackEl.textContent = `ADDIM 1 DÜZGÜN! İndi Radian istiqamətini seçin [1–4]!`;
        return true;
      }

      this.hasSelectedAnswer = true;
      this.selectedOption = opt;
      this.solvedCorrectly = true;
      this.lastAnswerTimeSec = (performance.now() - this.questionStartTime) / 1000;
      this.isPerfectAnswer = Math.abs((opt.angleDeg ?? this.trueAngleDeg) - this.trueAngleDeg) <= 0.35;
      this.onSelectAngle(opt.angleDeg, true);
      this.feedbackEl.className = 'bp-feedback ok';
      this.feedbackEl.textContent = `DÜZGÜN! Lülə ${opt.angleDeg}° oldu — ATƏŞ AÇIN!`;
    } else {
      this.hasSelectedAnswer = true;
      this.selectedOption = opt;
      this.solvedCorrectly = false;
      this.onSelectAngle(opt.angleDeg, false);
      this.audio.playDryFire();
      this.audio.wrongAnswer?.();
      this.feedbackEl.className = 'bp-feedback err';
      this.feedbackEl.textContent =
        opt.reasonHint || `YANLIŞ (${opt.angleDeg}°) — Düsturu yoxlayıb yenidən sınayın!`;
    }
    return true;
  }

  update(deltaTime) {
    if (!this.isOpen) return;

    this.visualAngleDeg = THREE.MathUtils.lerp(
      this.visualAngleDeg,
      this.selectedAngleDeg,
      Math.min(1, deltaTime * 10)
    );
    this.barrelAngleEl.textContent = `${this.visualAngleDeg.toFixed(1)}°`;

    // 3D yan görünüş snayper modelinin lüləsini seçilən bucağa qaldır/endir (əgər aktivdirsə)
    if (this.previewPivot && this.previewLaser && this.previewRenderer && this.previewBoxEl && this.previewBoxEl.offsetParent !== null) {
      this.previewPivot.rotation.z = THREE.MathUtils.degToRad(this.visualAngleDeg);
      this.previewLaser.material.color.setHex(
        this.solvedCorrectly ? 0x00ff88 : this.selectedAngleDeg !== 0 ? 0xff922b : 0x74c0fc
      );
      this.previewRenderer.render(this.previewScene, this.previewCamera);
    }
  }
}
