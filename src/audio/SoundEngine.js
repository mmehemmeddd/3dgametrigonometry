import { AudioManager } from '../AudioManager.js';

const MIXER_STORAGE_KEY = 'trigsniper_audio_mixer_v1';

/**
 * Tam Prosedural Web Audio API Səs Sistemi (`SoundEngine`):
 * - 3 müstəqil mikşer kanalı: Master, SFX, Ambient (Tactical Hum + Wind)
 * - Anti-Clipping üçün DynamicsCompressorNode
 * - Bütün 16 taktiki SFX (UI, Hədəf Kilidi, Lazer/Kamera, Atəş/Trayektoriya, Kombo/Qələbə)
 * - Hər səsdə təbii səslənmə üçün ±5% tezlik variasiyası (pitch jitter)
 */
export class SoundEngine extends AudioManager {
  constructor() {
    super();
    this.sfxGain = null;
    this.ambientGain = null;
    this.humOscA = null;
    this.humOscB = null;
    this.humStarted = false;
    this.whiteNoiseBuffer = null;

    this.sfxVolume = 0.85;
    this.ambientVolume = 0.25;
    this._lastHoverTime = 0;
    this._lastLaserTime = 0;
    this._unlockBound = false;

    this._loadMixerSettings();
    this._bindAutoplayUnlock();
  }

  _loadMixerSettings() {
    try {
      const raw = localStorage.getItem(MIXER_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      if (Number.isFinite(parsed.masterVolume)) {
        this.masterVolume = Math.max(0, Math.min(1, parsed.masterVolume));
      }
      if (Number.isFinite(parsed.sfxVolume)) {
        this.sfxVolume = Math.max(0, Math.min(1, parsed.sfxVolume));
      }
      if (Number.isFinite(parsed.ambientVolume)) {
        this.ambientVolume = Math.max(0, Math.min(1, parsed.ambientVolume));
      }
      if (typeof parsed.muted === 'boolean') this.muted = parsed.muted;
    } catch {
      // Səssiz davam et
    }
  }

  _saveMixerSettings() {
    try {
      localStorage.setItem(
        MIXER_STORAGE_KEY,
        JSON.stringify({
          masterVolume: this.masterVolume,
          sfxVolume: this.sfxVolume,
          ambientVolume: this.ambientVolume,
          muted: this.muted,
        })
      );
    } catch {
      // Səssiz davam et
    }
  }

  _bindAutoplayUnlock() {
    if (this._unlockBound || typeof window === 'undefined') return;
    this._unlockBound = true;
    const unlock = () => {
      this.init();
      if (this.ctx && this.ctx.state === 'running') {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  init() {
    try {
      const firstTime = !this.ctx;
      super.init();
      if (!this.ctx) return;

      if (firstTime || !this.sfxGain) {
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxVolume;
        this.sfxGain.connect(this.masterGain);

        this.ambientGain = this.ctx.createGain();
        this.ambientGain.gain.value = this.ambientVolume;
        this.ambientGain.connect(this.masterGain);

        // Küləyi ambient kanalına yönləndir
        if (this.windGain) {
          try {
            this.windGain.disconnect();
            this.windGain.connect(this.ambientGain);
          } catch {
            // artıq bağlıdırsa ötür
          }
        }

        this.whiteNoiseBuffer = this._createWhiteNoiseBuffer(2.0);
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      if (!this.humStarted) {
        this._startTacticalHum();
      }
    } catch {
      // Autoplay/WebAudio bloklanıbsa səssiz davam et
    }
  }

  _createWhiteNoiseBuffer(durationSec) {
    const length = Math.floor(this.ctx.sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * Çox yüngül arxa fon taktiki radar/otaq atmosferi (Ambient Hum)
   */
  _startTacticalHum() {
    if (!this.ctx || !this.ambientGain || this.humStarted) return;
    this.humStarted = true;
    const now = this.ctx.currentTime;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160, now);

    const humGain = this.ctx.createGain();
    humGain.gain.setValueAtTime(0.055, now);

    this.humOscA = this.ctx.createOscillator();
    this.humOscA.type = 'sine';
    this.humOscA.frequency.setValueAtTime(55, now);

    this.humOscB = this.ctx.createOscillator();
    this.humOscB.type = 'triangle';
    this.humOscB.frequency.setValueAtTime(110.25, now);

    this.humOscA.connect(filter);
    this.humOscB.connect(filter);
    filter.connect(humGain);
    humGain.connect(this.ambientGain);

    this.humOscA.start(now);
    this.humOscB.start(now);
  }

  // --- 3-Kanallı Mikşer İdarəetməsi ---
  setMasterVolume(val) {
    this.masterVolume = Math.max(0, Math.min(1, Number(val) || 0));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.02
      );
    }
    this._saveMixerSettings();
  }

  setSfxVolume(val) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(val) || 0));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.02);
    }
    this._saveMixerSettings();
  }

  setAmbientVolume(val) {
    this.ambientVolume = Math.max(0, Math.min(1, Number(val) || 0));
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(this.ambientVolume, this.ctx.currentTime, 0.04);
    }
    this._saveMixerSettings();
  }

  toggleMute() {
    const res = super.toggleMute();
    this._saveMixerSettings();
    return res;
  }

  getMixerState() {
    return {
      muted: this.muted,
      masterVolume: this.masterVolume,
      sfxVolume: this.sfxVolume,
      ambientVolume: this.ambientVolume,
    };
  }

  _vary(freq) {
    return freq * (0.95 + Math.random() * 0.1); // ±5% mikro-variasiya
  }

  _sfxOut() {
    return this.sfxGain || this.masterGain;
  }

  // ===== A. UI və Naviqasiya Səsləri =====

  /** 1. uiHover: 25ms mikro-klik (1200Hz sine) */
  uiHover() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const nowMs = performance.now();
    if (nowMs - this._lastHoverTime < 35) return;
    this._lastHoverTime = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this._vary(1200), now);
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.025);
    osc.connect(gain);
    gain.connect(this._sfxOut());
    osc.start(now);
    osc.stop(now + 0.028);
  }

  /** 2. uiClick: mexaniki-elektron klik (800Hz -> 400Hz) */
  uiClick() {
    this.init();
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this._vary(800), now);
    osc.frequency.exponentialRampToValueAtTime(this._vary(400), now + 0.045);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this._sfxOut());
    osc.start(now);
    osc.stop(now + 0.055);
  }

  /** 3. modalOpen / modalClose: futuristik sürüşmə whoosh */
  modalOpen() {
    this._playModalWhoosh(true);
  }

  modalClose() {
    this._playModalWhoosh(false);
  }

  _playModalWhoosh(opening) {
    if (!this.ctx || !this.whiteNoiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.6, now);
    filter.frequency.setValueAtTime(opening ? 320 : 1080, now);
    filter.frequency.exponentialRampToValueAtTime(opening ? 1150 : 280, now + 0.18);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.005, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._sfxOut());
    src.start(now);
    src.stop(now + 0.22);
  }

  /** 4. hintReveal: iki notlu elektron arpeggio */
  hintReveal() {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [660, 990].forEach((freq, i) => {
      const t = now + i * 0.07;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this._vary(freq), t);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain);
      gain.connect(this._sfxOut());
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  /** 5. inputTick: cavab xanasına rəqəm yazıldıqda yüngül kalibrasiya tıqqıltısı */
  inputTick() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(this._vary(1450), now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.018);
    gain.gain.setValueAtTime(0.03, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.02);
    osc.connect(gain);
    gain.connect(this._sfxOut());
    osc.start(now);
    osc.stop(now + 0.022);
  }

  // ===== B. Hədəf Kilidləmə və Kamera Səsləri =====

  /** 6. targetLock: 3 ardıcıl radar bip-bip-bip (880Hz -> 1320Hz) */
  targetLock() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [880, 1100, 1320].forEach((freq, i) => {
      const t = now + i * 0.068;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this._vary(freq), t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(gain);
      gain.connect(this._sfxOut());
      osc.start(t);
      osc.stop(t + 0.06);
    });
  }

  /** 7. laserAim: lazer nişangahı hərəkət edəndə incə servo-motor sürüşməsi */
  laserAim(angleDeg = 0) {
    if (!this.ctx) return;
    const nowMs = performance.now();
    if (nowMs - this._lastLaserTime < 70) return;
    this._lastLaserTime = nowMs;

    const now = this.ctx.currentTime;
    const baseFreq = 320 + Math.min(480, Math.abs(angleDeg) * 5.5);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this._vary(baseFreq), now);
    osc.frequency.exponentialRampToValueAtTime(this._vary(baseFreq * 1.16), now + 0.065);
    gain.gain.setValueAtTime(0.036, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this._sfxOut());
    osc.start(now);
    osc.stop(now + 0.075);
  }

  /** 8. cameraWhoosh: kamera preset-i / hədəf keçidində hava axını */
  cameraWhoosh() {
    if (!this.ctx || !this.whiteNoiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(this._vary(420), now);
    filter.frequency.exponentialRampToValueAtTime(this._vary(980), now + 0.11);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.28);
    filter.Q.setValueAtTime(1.9, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._sfxOut());
    src.start(now);
    src.stop(now + 0.32);
  }

  // ===== C. Atəş, Trayektoriya və Döyüş Səsləri =====

  /** 9. fireCannon: güclü enerji + artilleriya atəşi (150Hz->40Hz + noise) */
  fireCannon() {
    this.init();
    if (!this.ctx || !this.whiteNoiseBuffer) return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(this._vary(150), now);
    sub.frequency.exponentialRampToValueAtTime(40, now + 0.18);
    subGain.gain.setValueAtTime(0.75, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    sub.connect(subGain);
    subGain.connect(this._sfxOut());
    sub.start(now);
    sub.stop(now + 0.24);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.whiteNoiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(this._vary(2600), now);
    lp.frequency.exponentialRampToValueAtTime(220, now + 0.32);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.55, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(this._sfxOut());
    if (this.reverbNode) nGain.connect(this.reverbNode);
    noise.start(now);
    noise.stop(now + 0.38);

    setTimeout(() => this.playBoltCycle(), 350);
    setTimeout(() => this.playShellDrop(), 620);
  }

  /** 10. projectileFly: trayektoriya boyu yüksəlib-enən Doppler vıyıltısı */
  projectileFly() {
    if (!this.ctx || !this.whiteNoiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(this._vary(520), now);
    filter.frequency.exponentialRampToValueAtTime(this._vary(1280), now + 0.35);
    filter.frequency.exponentialRampToValueAtTime(this._vary(310), now + 0.95);
    filter.Q.setValueAtTime(3.0, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.32);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._sfxOut());
    src.start(now);
    src.stop(now + 1.04);
  }

  /** 11. enemyHit: yan düşmən məhvində metalik zərbə + partlayış + "+XP" zınqırovu */
  enemyHit() {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Metalik zərbə
    const metal = this.ctx.createOscillator();
    const mGain = this.ctx.createGain();
    metal.type = 'square';
    metal.frequency.setValueAtTime(this._vary(420), now);
    metal.frequency.exponentialRampToValueAtTime(95, now + 0.14);
    mGain.gain.setValueAtTime(0.24, now);
    mGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    metal.connect(mGain);
    mGain.connect(this._sfxOut());
    metal.start(now);
    metal.stop(now + 0.17);

    // Partlayış
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.45);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.45, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    src.connect(lp);
    lp.connect(nGain);
    nGain.connect(this._sfxOut());
    src.start(now);
    src.stop(now + 0.52);

    // +XP zınqırovu
    const bell = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    bell.type = 'sine';
    bell.frequency.setValueAtTime(this._vary(1318.5), now + 0.08);
    bGain.gain.setValueAtTime(0.14, now + 0.08);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    bell.connect(bGain);
    bGain.connect(this._sfxOut());
    bell.start(now + 0.08);
    bell.stop(now + 0.32);
  }

  /** 12. shieldBlock: enerji qalxanından sıçrayan elektrik/plazma səsi (sawtooth + bandpass) */
  shieldBlock() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(this._vary(540), now);
    osc.frequency.exponentialRampToValueAtTime(this._vary(190), now + 0.24);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.24);
    bp.Q.setValueAtTime(4.5, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(bp);
    bp.connect(gain);
    gain.connect(this._sfxOut());
    osc.start(now);
    osc.stop(now + 0.28);
  }

  /** 13. mainTargetExplosion: 60Hz sub-bass + çatlayan noise + echo */
  mainTargetExplosion() {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(this._vary(60), now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 0.85);
    sGain.gain.setValueAtTime(0.85, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    sub.connect(sGain);
    sGain.connect(this._sfxOut());
    sub.start(now);
    sub.stop(now + 0.95);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 1.15);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.75, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);

    src.connect(lp);
    lp.connect(nGain);
    nGain.connect(this._sfxOut());
    if (this.reverbNode) nGain.connect(this.reverbNode);
    src.start(now);
    src.stop(now + 1.3);
  }

  // ===== D. Nəticə, Kombo və Proqres Səsləri =====

  /** 14. wrongAnswer: aydın aşağı tonlu ikiqat xəbərdarlıq (220Hz -> 165Hz) */
  wrongAnswer() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [220, 165].forEach((freq, idx) => {
      const t = now + idx * 0.14;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(this._vary(freq), t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      gain.connect(this._sfxOut());
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  /** 15. comboUp: 2x, 3x, 5x artdıqca tonu yüksələn motivasiyaedici akkord */
  comboUp(mult = 2) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const shift = mult >= 5 ? 1.5 : mult >= 3 ? 1.25 : 1.0;
    const chord = [440 * shift, 554.37 * shift, 659.25 * shift];
    chord.forEach((freq, i) => {
      const t = now + i * 0.04;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(this._vary(freq), t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this._sfxOut());
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /** 16a. missionComplete: 4 notlu qələbə fanfarı */
  missionComplete() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const t = now + i * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(this._vary(freq), t);
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.connect(gain);
      gain.connect(this._sfxOut());
      if (this.reverbNode) gain.connect(this.reverbNode);
      osc.start(t);
      osc.stop(t + 0.32);
    });
  }

  /** 16b. bossDefeated: hər 5-ci səviyyədə epik, geniş akkordlu qələbə melodiyası */
  bossDefeated() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const seq = [
      [261.63, 392.0, 523.25],
      [329.63, 493.88, 659.25],
      [392.0, 587.33, 783.99],
      [523.25, 783.99, 1046.5, 1318.5],
    ];
    seq.forEach((chord, stepIdx) => {
      const t = now + stepIdx * 0.13;
      chord.forEach((freq) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = stepIdx === 3 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(this._vary(freq), t);

        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(2400, t);

        gain.gain.setValueAtTime(0.09, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);

        osc.connect(lp);
        lp.connect(gain);
        gain.connect(this._sfxOut());
        if (this.reverbNode) gain.connect(this.reverbNode);
        osc.start(t);
        osc.stop(t + 0.58);
      });
    });
  }

  // ===== Mövcud Oyun Çağırışları ilə Tam Uyğunluq (Aliases) =====
  playGunshot() {
    this.fireCannon();
  }
  playBulletWhoosh() {
    this.projectileFly();
  }
  playLockConfirmed() {
    this.targetLock();
  }
  playWarningBuzzer() {
    this.wrongAnswer();
  }
  playHintUnlock() {
    this.hintReveal();
  }
  playMissionCompleteFanfare() {
    this.missionComplete();
  }
}
