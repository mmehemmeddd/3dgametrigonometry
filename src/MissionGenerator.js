import * as THREE from 'three';
import { UNIT_CIRCLE_ANGLES } from './UnitCircleRadar.js';

/**
 * Prosedural Sonsuz Triqonometriya Missiya Generatoru (Level 1 -> ∞):
 * - Tier 1 (Level 1–5): Asan / Təməl (30°, 45°, 60° və tam ədədli Pifaqor üçlükləri, tək addım)
 * - Tier 2 (Level 6–15): Orta / Taktiki (Yüksəliş/Eniş bucaqları + 1-2 Yan Düşmən: Məcburi və ya Bonus)
 * - Tier 3 (Level 16–30): Çətin / Çoxmərhələli (Vahid Çevrə 0°-360° rübləri, radian çevirməsi, 2-3 qalxanlı yan düşmən)
 * - Tier 4 (Level 31+): Sonsuz Ekspert Rejimi (Sinuslar & Kosinuslar teoremi, çoxsaylı hədəflər, külək vektoru)
 */

const CLEAN_TRIPLES = [
  { adj: 4, opp: 3, hyp: 5, deg: 36.87 },
  { adj: 12, opp: 5, hyp: 13, deg: 22.62 },
  { adj: 15, opp: 8, hyp: 17, deg: 28.07 },
  { adj: 24, opp: 7, hyp: 25, deg: 16.26 },
  { adj: 8, opp: 6, hyp: 10, deg: 36.87 },
  { adj: 9, opp: 12, hyp: 15, deg: 53.13 },
];

const STANDARD_ANGLES = [
  { deg: 30, rad: 'π/6', tanText: '√3/3', sinText: '1/2', cosText: '√3/2' },
  { deg: 45, rad: 'π/4', tanText: '1', sinText: '√2/2', cosText: '√2/2' },
  { deg: 60, rad: 'π/3', tanText: '√3', sinText: '√3/2', cosText: '1/2' },
];

const NON_RIGHT_CASES = [
  { a: 24, b: 30, gamma: 60, c: 27.5, alphaDeg: 49.1 }, // Kosinuslar teoremi: sqrt(576+900-720) = sqrt(756) ≈ 27.5
  { a: 20, b: 32, gamma: 60, c: 28.0, alphaDeg: 38.2 }, // sqrt(400+1024-640) = sqrt(784) = 28
  { a: 16, b: 25, gamma: 60, c: 21.9, alphaDeg: 39.2 },
  { a: 21, b: 24, gamma: 60, c: 22.6, alphaDeg: 53.4 },
];

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export class InfiniteMissionGenerator {
  constructor() {
    this.seedCounter = 0;
  }

  getTierInfo(level) {
    if (level <= 5) {
      return {
        tier: 1,
        difficultyLabel: 'ASAN SƏVİYYƏ',
        tierTag: 'TƏMƏL',
        timeLimit: 0,
      };
    }
    if (level <= 15) {
      return {
        tier: 2,
        difficultyLabel: 'ORTA SƏVİYYƏ',
        tierTag: 'TAKTİKİ',
        timeLimit: 0,
      };
    }
    if (level <= 30) {
      return {
        tier: 3,
        difficultyLabel: 'ÇƏTİN SƏVİYYƏ',
        tierTag: 'VAHİD ÇEVRƏ',
        timeLimit: 0,
      };
    }
    return {
      tier: 4,
      difficultyLabel: 'EKSPERT SƏVİYYƏ',
      tierTag: 'SONSUZ TEOREM',
      timeLimit: level % 5 === 0 ? 75 : 0,
    };
  }

  /**
   * Düzbucaqlı üçbucaq üçün Ağıllı Səhv İzahı (Smart Feedback) yaradır.
   */
  _buildAngleSmartFeedback(selectedDeg, trueDeg, horizDist, formulaName = 'tan(θ) = Qarşı / Bitişik') {
    const diffRad = THREE.MathUtils.degToRad(selectedDeg) - THREE.MathUtils.degToRad(trueDeg);
    const estMissM = Math.max(1.5, Math.abs(Math.tan(THREE.MathUtils.degToRad(selectedDeg)) - Math.tan(THREE.MathUtils.degToRad(trueDeg))) * horizDist);
    if (selectedDeg > trueDeg) {
      return `Atış hədəfdən təqribən ${estMissM.toFixed(1)} m yuxarı keçdi! Bucağı azaldın və ${formulaName} düsturunu yoxlayın.`;
    }
    if (selectedDeg < trueDeg) {
      return `Atış hədəfdən təqribən ${estMissM.toFixed(1)} m aşağı düşdü! Bucağı artırın və ${formulaName} düsturunu yoxlayın.`;
    }
    return `${formulaName} nisbətini yenidən yoxlayın.`;
  }

  _buildTier1Challenge(level, roleLabel) {
    const useStandard = level <= 3 || level % 2 === 1;
    if (useStandard) {
      const std = STANDARD_ANGLES[(level - 1) % STANDARD_ANGLES.length];
      const scale = 14 + (level % 3) * 6;
      const horiz = scale;
      const opp = Math.round(horiz * Math.tan(THREE.MathUtils.degToRad(std.deg)) * 10) / 10;
      const hyp = Math.round(Math.hypot(horiz, opp) * 10) / 10;

      const askSide = level >= 3 && level % 2 === 0;
      if (askSide) {
        const trueHyp = Math.round((opp / Math.sin(THREE.MathUtils.degToRad(std.deg))) * 10) / 10;
        const wrongs = [
          Math.round(trueHyp * 0.72 * 10) / 10,
          Math.round(trueHyp * 1.35 * 10) / 10,
          Math.round((horiz * 0.85) * 10) / 10,
        ];
        const options = shuffle([
          {
            label: `d = ${trueHyp} m`,
            angleDeg: std.deg,
            isCorrect: true,
            reasonHint: '',
          },
          ...wrongs.map((w, i) => ({
            label: `d = ${w} m`,
            angleDeg: w > trueHyp ? std.deg + 14 + i * 2 : std.deg - 14 - i * 2,
            isCorrect: false,
            reasonHint: `Hipotenuz sin(${std.deg}°) = Qarşı / Hipotenuz düsturu ilə (d = ${opp} / ${std.sinText}) tapılır.`,
          })),
        ]);

        return {
          mode: 'side',
          x: horiz,
          y: opp,
          d: hyp,
          trueAngleDeg: std.deg,
          unknownLabel: 'Hipotenuz (d)',
          knownSummary: [
            `Bitişik = ${horiz} m`,
            `Qarşı = ${opp} m`,
            `Bucaq = ${std.deg}°`,
            `Axtarılan = Hipotenuz (d)`,
          ],
          formulaHint: `sin(${std.deg}°) = Qarşı / Hipotenuz`,
          questionHtml: `${roleLabel}: <b>Qarşı = ${opp} m</b> və <b>θ = ${std.deg}°</b> verilmişdir. <b>Hipotenuz (d)</b> məsafəsini tapın:`,
          options,
        };
      }

      const pool = [15, 30, 45, 60];
      const options = pool.map((deg) => ({
        label: `θ = ${deg}°`,
        angleDeg: deg,
        isCorrect: deg === std.deg,
        reasonHint:
          deg === std.deg
            ? ''
            : this._buildAngleSmartFeedback(deg, std.deg, horiz, 'tan(θ) = Qarşı / Bitişik'),
      }));

      return {
        mode: 'angle',
        x: horiz,
        y: opp,
        d: hyp,
        trueAngleDeg: std.deg,
        unknownLabel: 'Bucaq (θ)',
        knownSummary: [
          `Üfüqi (Bitişik) = ${horiz} m`,
          `Hündürlük (Qarşı) = ${opp} m`,
          `Axtarılan = Bucaq (θ)`,
        ],
        formulaHint: `tan(θ) = ${opp} / ${horiz} = ${std.tanText}`,
        questionHtml: `${roleLabel}: <b>Bitişik = ${horiz} m</b>, <b>Qarşı = ${opp} m</b> verilmişdir. Yüksəliş bucağını (<b>θ</b>) seçin:`,
        options,
      };
    }

    // Tam ədədli Pifaqor üçlüyü
    const triple = CLEAN_TRIPLES[level % CLEAN_TRIPLES.length];
    const mult = 2 + (level % 3);
    const horiz = triple.adj * mult;
    const opp = triple.opp * mult;
    const hyp = triple.hyp * mult;
    const trueDeg = Number(triple.deg.toFixed(1));

    const wrongs = [18.5, 48.0, 62.5].filter((w) => Math.abs(w - trueDeg) >= 6);
    while (wrongs.length < 3) wrongs.push(Math.round(trueDeg + 15 + wrongs.length * 9));

    const options = shuffle([
      { label: `θ = ${trueDeg}°`, angleDeg: trueDeg, isCorrect: true, reasonHint: '' },
      ...wrongs.slice(0, 3).map((w) => ({
        label: `θ = ${w}°`,
        angleDeg: w,
        isCorrect: false,
        reasonHint: this._buildAngleSmartFeedback(w, trueDeg, horiz, 'sin(θ) = Qarşı / Hipotenuz'),
      })),
    ]);

    return {
      mode: 'angle',
      x: horiz,
      y: opp,
      d: hyp,
      trueAngleDeg: trueDeg,
      unknownLabel: 'Bucaq (θ)',
      knownSummary: [
        `Bitişik = ${horiz} m`,
        `Qarşı = ${opp} m`,
        `Hipotenuz = ${hyp} m`,
        `Axtarılan = Bucaq (θ)`,
      ],
      formulaHint: `sin(θ) = ${opp}/${hyp}, cos(θ) = ${horiz}/${hyp}`,
      questionHtml: `${roleLabel}: (${horiz}, ${opp}, ${hyp}) Pifaqor üçbucağı üçün yüksəliş bucağını (<b>θ</b>) seçin:`,
      options,
    };
  }

  _buildTier2Challenge(level, horiz, heightDiff, hyp, roleLabel, forceVariant = null) {
    const absH = Math.max(1, Math.round(Math.abs(heightDiff) * 10) / 10);
    const xRound = Math.max(8, Math.round(horiz * 10) / 10);
    const dRound = Math.max(0.1, Math.round(Math.hypot(xRound, absH) * 10) / 10);
    const trueDeg = Number(((Math.atan2(heightDiff, xRound) * 180) / Math.PI).toFixed(1));
    const isDepression = heightDiff < -0.5;

    const variant = forceVariant !== null ? forceVariant : (level + this.seedCounter++) % 3;
    if (variant === 0) {
      // Yüksəliş / Eniş bucağı
      const sign = isDepression ? -1 : 1;
      const absTrue = Math.abs(trueDeg);
      const candPool = [14, 22, 31, 37, 45, 53, 61].filter((c) => Math.abs(c - absTrue) >= 6);
      const options = shuffle([
        { label: `θ = ${trueDeg}°`, angleDeg: trueDeg, isCorrect: true, reasonHint: '' },
        ...candPool.slice(0, 3).map((c) => {
          const wrongDeg = Number((sign * c).toFixed(1));
          return {
            label: `θ = ${wrongDeg}°`,
            angleDeg: wrongDeg,
            isCorrect: false,
            reasonHint: this._buildAngleSmartFeedback(
              wrongDeg,
              trueDeg,
              xRound,
              isDepression ? 'Eniş bucağı tan(θ) = -|Qarşı| / Bitişik' : 'tan(θ) = Qarşı / Bitişik'
            ),
          };
        }),
      ]);

      return {
        mode: 'angle',
        x: xRound,
        y: absH,
        d: dRound,
        trueAngleDeg: trueDeg,
        unknownLabel: isDepression ? 'Eniş Bucağı (θ)' : 'Yüksəliş Bucağı (θ)',
        knownSummary: [
          `Bitişik (x) = ${xRound} m`,
          `Qarşı (y) = ${absH} m`,
          `Axtarılan = ${isDepression ? 'Eniş bucağı (-θ)' : 'Yüksəliş bucağı (θ)'}`,
        ],
        formulaHint: `tan(θ) = ${absH} / ${xRound}`,
        questionHtml: `${roleLabel}: ${isDepression ? 'Hədəf aşağıdadır (Eniş bucağı)! ' : ''}<b>Bitişik = ${xRound} m</b>, <b>Qarşı = ${absH} m</b>. Düzgün <b>θ</b> bucağını seçin:`,
        options,
      };
    }

    // Triqonometrik nisbət və bucaq
    const sinV = (absH / dRound).toFixed(2);
    const cosV = (xRound / dRound).toFixed(2);
    const tanV = (absH / xRound).toFixed(2);
    const useSin = variant === 1;

    const options = shuffle(
      useSin
        ? [
            { label: `sin θ = ${sinV} (${trueDeg}°)`, angleDeg: trueDeg, isCorrect: true, reasonHint: '' },
            { label: `sin θ = ${cosV} (Yanlış)`, angleDeg: trueDeg + 15, isCorrect: false, reasonHint: `Siz Bitişik/Hipotenuz (cos) götürdünüz! sin(θ) = Qarşı (${absH}) / Hipotenuz (${dRound}) olmalıdır.` },
            { label: `cos θ = ${sinV} (Yanlış)`, angleDeg: trueDeg - 14, isCorrect: false, reasonHint: `Qarşı/Hipotenuz nisbəti cos deyil, sin(θ)-dır!` },
            { label: `tan θ = ${cosV} (Yanlış)`, angleDeg: trueDeg + 20, isCorrect: false, reasonHint: `tan(θ) = Qarşı / Bitişik = ${tanV} olmalıdır.` },
          ]
        : [
            { label: `tan θ = ${tanV} (${trueDeg}°)`, angleDeg: trueDeg, isCorrect: true, reasonHint: '' },
            { label: `tan θ = ${(xRound / absH).toFixed(2)} (Tərs)`, angleDeg: trueDeg + 18, isCorrect: false, reasonHint: `Bitişik / Qarşı tərs nisbətdir (cot θ)! tan(θ) = Qarşı (${absH}) / Bitişik (${xRound}) olmalıdır.` },
            { label: `sin θ = ${tanV} (Yanlış)`, angleDeg: trueDeg - 16, isCorrect: false, reasonHint: `Qarşı / Bitişik nisbəti sin deyil, tan(θ)-dır.` },
            { label: `cos θ = ${sinV} (Yanlış)`, angleDeg: trueDeg + 12, isCorrect: false, reasonHint: `cos(θ) = Bitişik (${xRound}) / Hipotenuz (${dRound}) = ${cosV} olur.` },
          ]
    );

    return {
      mode: 'ratio',
      x: xRound,
      y: absH,
      d: dRound,
      trueAngleDeg: trueDeg,
      unknownLabel: useSin ? 'sin(θ) nisbəti' : 'tan(θ) nisbəti',
      knownSummary: [
        `Bitişik = ${xRound} m`,
        `Qarşı = ${absH} m`,
        `Hipotenuz = ${dRound} m`,
        `Axtarılan = ${useSin ? 'sin(θ)' : 'tan(θ)'}`,
      ],
      formulaHint: useSin ? `sin(θ) = ${absH} / ${dRound}` : `tan(θ) = ${absH} / ${xRound}`,
      questionHtml: `${roleLabel}: <b>x = ${xRound} m</b>, <b>y = ${absH} m</b>, <b>d = ${dRound} m</b> üçün düzgün <b>${useSin ? 'sin(θ)' : 'tan(θ)'}</b> dəyərini seçin:`,
      options,
    };
  }

  _buildTier3Challenge(horiz, heightDiff, hyp, unitCircleItem, roleLabel) {
    const absH = Math.max(1, Math.round(Math.abs(heightDiff) * 10) / 10);
    const xRound = Math.max(8, Math.round(horiz * 10) / 10);
    const dRound = Math.round(Math.hypot(xRound, absH) * 10) / 10;
    const trueDeg = Number(((Math.atan2(heightDiff, xRound) * 180) / Math.PI).toFixed(1));

    const item = unitCircleItem || pickRandom(UNIT_CIRCLE_ANGLES);
    const otherQuads = UNIT_CIRCLE_ANGLES.filter(
      (a) => a.radLabel !== item.radLabel && a.quadrant !== item.quadrant
    );
    const sameRef = otherQuads.filter((a) => a.deg % 90 === item.deg % 90);
    const distractors = [...sameRef];
    for (const o of otherQuads) {
      if (distractors.length >= 3) break;
      if (!distractors.includes(o)) distractors.push(o);
    }

    const options = shuffle([
      {
        label: `${item.radLabel} (${item.deg}°)`,
        angleDeg: trueDeg,
        isCorrect: true,
        reasonHint: '',
      },
      ...distractors.slice(0, 3).map((d, idx) => ({
        label: `${d.radLabel} (${d.deg}°)`,
        angleDeg: trueDeg + (idx % 2 === 0 ? 16 : -16),
        isCorrect: false,
        reasonHint: `Hədəf ${item.quadrant} Rübdədir (cos ${item.cosSign}, sin ${item.sinSign}). Seçdiyiniz ${d.radLabel} isə ${d.quadrant} Rübə (cos ${d.cosSign}, sin ${d.sinSign}) aiddir!`,
      })),
    ]);

    return {
      mode: 'radian',
      x: xRound,
      y: absH,
      d: dRound,
      trueAngleDeg: trueDeg,
      unitCircleItem: item,
      unknownLabel: 'Radian (Vahid Çevrə)',
      knownSummary: [
        `Rüb = ${item.quadrant} (${item.cosSign}cos, ${item.sinSign}sin)`,
        `Bitişik = ${xRound} m · Qarşı = ${absH} m`,
        `Axtarılan = Radian dəyəri`,
      ],
      formulaHint: `Radian = Dərəcə × π / 180° · ${item.quadrant} Rüb`,
      questionHtml: `${roleLabel}: Hədəf <b>${item.quadrant} Rübdə</b> (cos ${item.cosSign}, sin ${item.sinSign}, ≈ ${item.deg}°) yerləşir. Uyğun <b>radian</b>ı seçin:`,
      options,
    };
  }

  _buildTier4Challenge(level, horiz, heightDiff, hyp, roleLabel) {
    const absH = Math.max(2, Math.round(Math.abs(heightDiff) * 10) / 10);
    const xRound = Math.max(10, Math.round(horiz * 10) / 10);
    const dRound = Math.round(Math.hypot(xRound, absH) * 10) / 10;
    const trueDeg = Number(((Math.atan2(heightDiff, xRound) * 180) / Math.PI).toFixed(1));

    const c = pickRandom(NON_RIGHT_CASES);
    const useCosines = (level + this.seedCounter++) % 2 === 0;

    if (useCosines) {
      const wrongs = [
        Number((c.c + 5.2).toFixed(1)),
        Number((c.c - 4.8).toFixed(1)),
        Number((Math.hypot(c.a, c.b)).toFixed(1)),
      ];
      const options = shuffle([
        { label: `c = ${c.c} m`, angleDeg: trueDeg, isCorrect: true, reasonHint: '' },
        ...wrongs.map((w, idx) => ({
          label: `c = ${w} m`,
          angleDeg: trueDeg + (idx === 1 ? -17 : 17),
          isCorrect: false,
          reasonHint: `Düzbucaqlı olmayan üçbucaqda Pifaqor deyil, Kosinuslar teoremi işləyir: c² = ${c.a}² + ${c.b}² - 2·${c.a}·${c.b}·cos(${c.gamma}°).`,
        })),
      ]);

      return {
        mode: 'law_cosines',
        x: xRound,
        y: absH,
        d: dRound,
        trueAngleDeg: trueDeg,
        unknownLabel: 'Tərəf c (Kosinuslar Teoremi)',
        knownSummary: [
          `a = ${c.a} m · b = ${c.b} m`,
          `γ = ${c.gamma}° (cos 60° = 0.5)`,
          `Axtarılan = Tərəf c`,
        ],
        formulaHint: `c² = a² + b² - 2ab·cos(γ)`,
        questionHtml: `${roleLabel}: Müşahidə üçbucağında <b>a = ${c.a} m</b>, <b>b = ${c.b} m</b>, aradakı bucaq <b>γ = ${c.gamma}°</b>-dir. Kosinuslar teoremi ilə <b>c</b> məsafəsini tapın:`,
        options,
      };
    }

    // Sinuslar teoremi (sıfıra bölmədən qorunan sin(gamma))
    const sinGamma = Math.max(0.01, Math.abs(Math.sin(THREE.MathUtils.degToRad(c.gamma))));
    const trueVal = Number(((c.b * Math.sin(THREE.MathUtils.degToRad(c.alphaDeg))) / sinGamma).toFixed(1));
    const wrongs = [
      Number((trueVal + 6.4).toFixed(1)),
      Number((trueVal - 5.1).toFixed(1)),
      Number((trueVal * 1.4).toFixed(1)),
    ];
    const options = shuffle([
      { label: `a = ${trueVal} m`, angleDeg: trueDeg, isCorrect: true, reasonHint: '' },
      ...wrongs.map((w, idx) => ({
        label: `a = ${w} m`,
        angleDeg: trueDeg + (idx === 1 ? -15 : 15),
        isCorrect: false,
        reasonHint: `Sinuslar teoremini tətbiq edin: a / sin(${c.alphaDeg}°) = ${c.b} / sin(${c.gamma}°).`,
      })),
    ]);

    return {
      mode: 'law_sines',
      x: xRound,
      y: absH,
      d: dRound,
      trueAngleDeg: trueDeg,
      unknownLabel: 'Tərəf a (Sinuslar Teoremi)',
      knownSummary: [
        `b = ${c.b} m · β = ${c.gamma}°`,
        `α = ${c.alphaDeg}°`,
        `Axtarılan = Tərəf a`,
      ],
      formulaHint: `a / sin(α) = b / sin(β)`,
      questionHtml: `${roleLabel}: <b>b = ${c.b} m</b>, <b>β = ${c.gamma}°</b>, <b>α = ${c.alphaDeg}°</b> verilmişdir. Sinuslar teoremi ilə <b>a</b> tərəfini tapın:`,
      options,
    };
  }

  _buildAdaptiveChallenge(category, level, horiz, heightDiff, hyp, ucItem, roleLabel) {
    if (category === 'unitCircle') {
      return this._buildTier3Challenge(horiz, heightDiff, hyp, ucItem, `${roleLabel} [ADAPTİV]`);
    }
    if (category === 'theorems') {
      return this._buildTier4Challenge(level, horiz, heightDiff, hyp, `${roleLabel} [ADAPTİV]`);
    }
    if (category === 'ratios') {
      // Nisbət tapşırığını məcburi et (variant 1 və ya 2)
      const ratioVar = 1 + ((level + this.seedCounter++) % 2);
      return this._buildTier2Challenge(level, horiz, heightDiff, hyp, `${roleLabel} [ADAPTİV]`, ratioVar);
    }
    // angles
    return this._buildTier1Challenge(level, `${roleLabel} [ADAPTİV]`);
  }

  /**
   * Müəyyən level üçün prosedural 3D missiya (əsas + yan düşmənlər + adaptiv mövzu + hər 5-ci səviyyədə Boss) generasiya edir.
   */
  generateMission(level = 1, playerPos = new THREE.Vector3(0, 0, 16), weakestCategory = null) {
    const tierInfo = this.getTierInfo(level);
    const tier = tierInfo.tier;
    const isBossMission = level % 5 === 0;
    const bossIndex = Math.floor(level / 5) % 3;
    const bossLabels = [
      'BOSS · HƏRƏKƏTLİ DRON DALĞASI',
      'BOSS · İKİ QÜLLƏ TRİANGULYASİYASI',
      'BOSS · VAXT MƏHDUDİYYƏTLİ MÜDAFİƏ',
    ];

    // Yan düşmən sayı və rejimi
    let sideCount = 0;
    let sideMode = 'none';
    if (isBossMission) {
      sideCount = 2;
      sideMode = 'mandatory';
    } else if (tier === 1) {
      sideCount = level >= 4 ? 1 : 0;
      sideMode = sideCount > 0 ? 'optional' : 'none';
    } else if (tier === 2) {
      sideCount = level >= 11 ? 2 : 1;
      sideMode = level % 2 === 0 ? 'mandatory' : 'optional';
    } else {
      sideCount = tier === 3 ? 2 : 3;
      sideMode = level % 3 === 0 ? 'optional' : 'mandatory';
    }

    // Külək vektoru (Tier 2+ və ya Boss)
    const windAngleObj = pickRandom(UNIT_CIRCLE_ANGLES);
    const wind = {
      active: tier >= 2 || isBossMission,
      speed:
        tier >= 2 || isBossMission
          ? Number((5.5 + Math.min(10, level * 0.35) + Math.random() * 1.5).toFixed(1))
          : 0,
      angleObj: windAngleObj,
    };

    const targets = [];

    // 1. Yan düşmənlər (qayalıqlar, kənar qüllələr, damlar, dronlar)
    const flankAnchors = [
      { dx: -24, dz: -26, dy: 5.5, kind: isBossMission && bossIndex === 0 ? 'drone' : 'turret', name: isBossMission && bossIndex === 1 ? 'Qərb Qüllə Müdafiəçisi' : 'Sol Qüllə Gözətçisi' },
      { dx: 26, dz: -30, dy: 8.0, kind: isBossMission && bossIndex === 0 ? 'drone' : 'soldier', name: isBossMission && bossIndex === 1 ? 'Şərq Qüllə Müdafiəçisi' : 'Sağ Dam Snayperi' },
      { dx: -34, dz: -46, dy: 10.5, kind: 'drone', name: 'Kəşfiyyat Dronu' },
    ];

    for (let i = 0; i < sideCount; i++) {
      const anchor = flankAnchors[i % flankAnchors.length];
      const jitterX = (Math.random() - 0.5) * 8;
      const jitterZ = (Math.random() - 0.5) * 8;
      const dx = Math.round(anchor.dx + jitterX);
      const dz = Math.round(anchor.dz - Math.min(18, level * 0.4) + jitterZ);
      const dy = Number((anchor.dy + (tier >= 2 && i === 1 && level % 4 === 0 ? -7.5 : Math.random() * 3.5)).toFixed(1));
      const horiz = Math.hypot(dx, dz);
      const hyp = Math.hypot(horiz, dy);
      const ucItem = UNIT_CIRCLE_ANGLES[(level + i * 3) % UNIT_CIRCLE_ANGLES.length];

      let mathSpec;
      if (!isBossMission && weakestCategory && i === 0) {
        mathSpec = this._buildAdaptiveChallenge(weakestCategory, level + i, horiz, dy, hyp, ucItem, anchor.name);
      } else if (tier === 1 && !isBossMission) {
        mathSpec = this._buildTier1Challenge(level + i, anchor.name);
      } else if (tier === 2 || (isBossMission && tier === 1)) {
        mathSpec = this._buildTier2Challenge(level + i, horiz, dy, hyp, anchor.name);
      } else if (tier === 3) {
        mathSpec = this._buildTier3Challenge(horiz, dy, hyp, ucItem, anchor.name);
      } else {
        mathSpec = this._buildTier4Challenge(level + i, horiz, dy, hyp, anchor.name);
      }

      targets.push({
        id: `m${level}-side-${i}`,
        role: 'side',
        mandatory: sideMode === 'mandatory',
        kind: anchor.kind,
        name: anchor.name,
        worldPos: {
          x: playerPos.x + dx,
          yOffset: dy,
          z: playerPos.z + dz,
        },
        patrolAmp: isBossMission ? 2.8 : tier >= 3 ? 2.6 : tier === 2 ? 1.4 : 0,
        shielded: false,
        mathSpec,
      });
    }

    // 2. Əsas Hədəf (Primary Target — Tier 1-də 3D məsafə/hündürlük tapşırıq ölçüsü ilə tam uyğunlaşdırılır)
    let primMath;
    let primDistX;
    let primDistZ;
    let primY;

    if (tier === 1 && !isBossMission && !weakestCategory) {
      primMath = this._buildTier1Challenge(level, 'Əsas Hədəf');
      primDistX = 0;
      primDistZ = -Math.max(12, Math.min(48, Number(primMath.x) || 20));
      primY = Math.max(2, Math.min(36, Number(primMath.y) || 11.5));
    } else {
      primDistZ = -(24 + Math.min(48, level * 1.4));
      primDistX = tier === 1 && !isBossMission ? ((level % 3) - 1) * 12 : Math.round((Math.random() - 0.5) * 32);
      primY =
        tier === 1 && !isBossMission
          ? Number((Math.hypot(primDistX, primDistZ) * Math.tan(THREE.MathUtils.degToRad(STANDARD_ANGLES[(level - 1) % 3].deg))).toFixed(1))
          : Number((8.5 + Math.min(18, level * 0.45) + Math.random() * 4).toFixed(1));

      const primHoriz = Math.hypot(primDistX, primDistZ);
      const primHyp = Math.hypot(primHoriz, primY);
      const primUc = UNIT_CIRCLE_ANGLES[(level * 5) % UNIT_CIRCLE_ANGLES.length];

      if (!isBossMission && weakestCategory && Math.random() < 0.65) {
        primMath = this._buildAdaptiveChallenge(weakestCategory, level, primHoriz, primY, primHyp, primUc, 'Əsas Hədəf');
      } else if (tier === 1 && !isBossMission) {
        primMath = this._buildTier1Challenge(level, 'Əsas Hədəf');
      } else if (tier === 2 || (isBossMission && tier === 1)) {
        primMath = this._buildTier2Challenge(level, primHoriz, primY, primHyp, isBossMission ? 'Komanda Boss Hədəfi' : 'Əsas Hədəf');
      } else if (tier === 3) {
        primMath = this._buildTier3Challenge(primHoriz, primY, primHyp, primUc, isBossMission ? 'Komanda Boss Hədəfi' : 'Əsas Hədəf');
      } else {
        primMath = this._buildTier4Challenge(level, primHoriz, primY, primHyp, 'Komanda Kreyseri (Boss)');
      }
    }

    const primName = isBossMission
      ? 'Komanda Kreyseri (Boss)'
      : tier >= 3
        ? 'Əsas Orbit Reaktoru'
        : 'Əsas Baza Radarı';

    targets.push({
      id: `m${level}-primary`,
      role: 'primary',
      mandatory: true,
      kind: isBossMission ? 'boss' : tier >= 3 ? 'orbit' : 'primary',
      name: primName,
      worldPos: {
        x: playerPos.x + primDistX,
        yOffset: primY,
        z: playerPos.z + primDistZ,
      },
      patrolAmp: isBossMission ? 3.0 : tier >= 3 ? 2.2 : 0,
      shielded: sideMode === 'mandatory' && sideCount > 0,
      mathSpec: primMath,
    });

    const firstSide = targets.find((t) => t.role === 'side');
    const primaryTarget = targets.find((t) => t.role === 'primary');
    let objectiveText = '';
    if (isBossMission) {
      objectiveText = `BOSS MƏRHƏLƏSİ (${bossLabels[bossIndex]}): 75 saniyə ərzində ${sideCount} qoruyucu yan hədəfi vurub qalxanı söndür, sonra Boss-u məhv et!`;
    } else if (sideMode === 'mandatory' && firstSide) {
      objectiveText = `1. Əsas hədəfin qalxanını söndürmək üçün əvvəlcə ${sideCount} yan düşməni (${firstSide.name}, ${firstSide.mathSpec.trueAngleDeg}°) məhv et, sonra ${primName}-a atəş aç!`;
    } else if (sideMode === 'optional' && firstSide) {
      objectiveText = `Əsas hədəfi (${primName}) vur; istəsən kənardakı ${sideCount} bonus yan düşməni (${firstSide.name}) vuraraq əlavə XP qazan.`;
    } else {
      objectiveText = `${primName}-ı nişan al (${primaryTarget.mathSpec.unknownLabel}) və düzgün hesablanmış bucaqla məhv et.`;
    }

    const adaptiveTag = !isBossMission && weakestCategory ? ` · ADAPTİV MƏŞQ` : '';

    return {
      level,
      tier,
      isBossMission,
      difficultyLabel: isBossMission ? bossLabels[bossIndex] : `${tierInfo.difficultyLabel}${adaptiveTag}`,
      tierTag: isBossMission ? 'BOSS' : tierInfo.tierTag,
      badgeText: isBossMission ? `MİSSİYA #${level} • BOSS` : `MİSSİYA #${level} • ${tierInfo.difficultyLabel}`,
      timeLimit: isBossMission ? 75 : tierInfo.timeLimit,
      sideMode,
      sideCount,
      objectiveText,
      reminderFormula: primaryTarget.mathSpec.formulaHint,
      wind,
      targets,
    };
  }
}
