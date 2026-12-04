/**
 * Web Audio API əsasında sıfırdan procedural səs generatoru.
 * Kənar audio fayl tələb etmir: atəş, külək, addım, tullanma, partlayış və mexaniki səslər.
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.reverbNode = null;
    this.noiseBuffer = null;

    this.windGain = null;
    this.windFilter = null;
    this.windLfo = null;
    this.windStarted = false;

    this.muted = false;
    this.masterVolume = 0.75;
    this.lastStepTime = 0;
    this.stepToggle = false;
  }

  /**
   * AudioContext-i istifadəçi kliklədikdən sonra işə salır.
   */
  init() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

        // Yumşaq dinamik kompressor (pik səslərdə təhrifin qarşısını almaq üçün)
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
        this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
        this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
        this.compressor.attack.setValueAtTime(0.002, this.ctx.currentTime);
        this.compressor.release.setValueAtTime(0.2, this.ctx.currentTime);

        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);

        this.noiseBuffer = this._createNoiseBuffer(3.0);
        this.reverbNode = this._createImpulseReverb(1.8, 2.8);
        this.reverbGain = this.ctx.createGain();
        this.reverbGain.gain.value = 0.32;
        this.reverbNode.connect(this.reverbGain);
        this.reverbGain.connect(this.masterGain);
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      if (!this.windStarted) {
        this.startWind();
      }
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.03
      );
    }
    return this.muted;
  }

  /**
   * Küy buferi (Pink-ə yaxın süzgəcdən keçirilməyə hazır ağ küy)
   */
  _createNoiseBuffer(durationSec) {
    const length = Math.floor(this.ctx.sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);

    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.96300 * b1 + white * 0.2965164;
      b2 = 0.57000 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.22;
    }
    return buffer;
  }

  /**
   * Açıq arena / kanyon əks-sədası üçün sintetik Convolver impulsu
   */
  _createImpulseReverb(durationSec, decay) {
    const length = Math.floor(this.ctx.sampleRate * durationSec);
    const impulse = this.ctx.createBuffer(2, length, this.ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const channelData = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        channelData[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
      }
    }
    const convolver = this.ctx.createConvolver();
    convolver.buffer = impulse;
    return convolver;
  }

  /**
   * Davamlı atmosferik külək səsi
   */
  startWind() {
    if (!this.ctx || this.windStarted) return;
    this.windStarted = true;

    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.setValueAtTime(340, now);
    this.windFilter.Q.setValueAtTime(1.8, now);

    this.windGain = this.ctx.createGain();
    this.windGain.gain.setValueAtTime(0.08, now);

    // Küləyin təbii dalğalanması üçün LFO
    this.windLfo = this.ctx.createOscillator();
    this.windLfo.type = 'sine';
    this.windLfo.frequency.setValueAtTime(0.16, now);

    const lfoFreqGain = this.ctx.createGain();
    lfoFreqGain.gain.setValueAtTime(180, now);

    const lfoAmpGain = this.ctx.createGain();
    lfoAmpGain.gain.setValueAtTime(0.035, now);

    this.windLfo.connect(lfoFreqGain);
    lfoFreqGain.connect(this.windFilter.frequency);

    this.windLfo.connect(lfoAmpGain);
    lfoAmpGain.connect(this.windGain.gain);

    source.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);

    source.start(now);
    this.windLfo.start(now);
  }

  /**
   * Hərəkət sürətinə və aktiv missiya küləyinə görə külək vıyıltısını tənzimləyir
   */
  setWindIntensity(speedRatio, windStrength = 0) {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const clamped = Math.max(0, Math.min(1, speedRatio));
    const wind = Math.max(0, Math.min(1, windStrength));
    const now = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.06 + clamped * 0.06 + wind * 0.14, now, 0.25);
    this.windFilter.frequency.setTargetAtTime(280 + clamped * 260 + wind * 520, now, 0.25);
  }

  /**
   * Güclü snayper atəşi: səsdən iti çatlama + aşağı tezlikli zərbə + mexaniki əks-səda
   */
  playGunshot() {
    this.init();
    const now = this.ctx.currentTime;

    // 1. Sub-bass zərbə (barıt partlayışı)
    const punchOsc = this.ctx.createOscillator();
    const punchGain = this.ctx.createGain();
    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(190, now);
    punchOsc.frequency.exponentialRampToValueAtTime(34, now + 0.14);

    punchGain.gain.setValueAtTime(0.95, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    punchOsc.connect(punchGain);
    punchGain.connect(this.masterGain);
    punchOsc.start(now);
    punchOsc.stop(now + 0.2);

    // 2. Kəskin səsdən iti şappıltı (supersonic crack)
    const crackNoise = this.ctx.createBufferSource();
    crackNoise.buffer = this.noiseBuffer;

    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'highpass';
    crackFilter.frequency.setValueAtTime(1100, now);

    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(1.15, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    crackNoise.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(this.masterGain);
    crackGain.connect(this.reverbNode);
    crackNoise.start(now);
    crackNoise.stop(now + 0.14);

    // 3. Orta tezlikli lülə gurultusu + əks-səda quyruğu
    const bodyNoise = this.ctx.createBufferSource();
    bodyNoise.buffer = this.noiseBuffer;

    const bodyFilter = this.ctx.createBiquadFilter();
    bodyFilter.type = 'bandpass';
    bodyFilter.frequency.setValueAtTime(650, now);
    bodyFilter.frequency.exponentialRampToValueAtTime(180, now + 0.45);
    bodyFilter.Q.setValueAtTime(0.9, now);

    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(0.75, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    bodyNoise.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(this.masterGain);
    bodyGain.connect(this.reverbNode);
    bodyNoise.start(now);
    bodyNoise.stop(now + 0.55);

    // 4. Snayper çaxmağının (bolt-action) mexaniki səsi və boş giliz düşməsi
    setTimeout(() => this.playBoltCycle(), 360);
    setTimeout(() => this.playShellDrop(), 640);
  }

  /**
   * Mis gilizinin yerə düşmə səsi (tink-tink)
   */
  playShellDrop() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const bounces = [0, 0.095, 0.165];
    const freqs = [3680, 4120, 4420];
    bounces.forEach((off, i) => {
      const t = now + off;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], t);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.88, t + 0.055);
      const amp = 0.065 / (i + 1);
      gain.gain.setValueAtTime(amp, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(gain);
      gain.connect(this.masterGain);
      gain.connect(this.reverbNode);
      osc.start(t);
      osc.stop(t + 0.065);
    });
  }

  /**
   * Snayper çaxmağının açılıb-bağlanma mexaniki səsi
   */
  playBoltCycle() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const clicks = [0, 0.11, 0.24];
    const freqs = [2400, 1850, 2750];

    clicks.forEach((offset, idx) => {
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freqs[idx], t);
      osc.frequency.exponentialRampToValueAtTime(620, t + 0.035);

      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.045);
    });
  }

  /**
   * Boş daraq klik səsi
   */
  playDryFire() {
    this.init();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1600, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.025);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  /**
   * Daraq yeniləmə səsi
   */
  playReload() {
    this.init();
    const now = this.ctx.currentTime;
    const steps = [
      { t: 0.0, f: 920, d: 0.06 },
      { t: 0.42, f: 1450, d: 0.07 },
      { t: 0.78, f: 2100, d: 0.05 },
    ];
    steps.forEach((s) => {
      const t = now + s.t;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(s.f, t);
      osc.frequency.exponentialRampToValueAtTime(s.f * 0.45, t + s.d);

      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + s.d);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + s.d + 0.01);
    });
  }

  /**
   * Addım səsi (çınqıl / beton üzərində)
   */
  playFootstep(isSprinting = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const interval = isSprinting ? 0.31 : 0.45;
    if (now - this.lastStepTime < interval) return;
    this.lastStepTime = now;
    this.stepToggle = !this.stepToggle;

    const pitchFactor = this.stepToggle ? 1.0 : 0.89;

    // Yumşaq daban zərbəsi
    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(95 * pitchFactor, now);
    thud.frequency.exponentialRampToValueAtTime(38, now + 0.075);

    thudGain.gain.setValueAtTime(isSprinting ? 0.24 : 0.16, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    thud.connect(thudGain);
    thudGain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.085);

    // Çınqıl xışıltısı
    const grit = this.ctx.createBufferSource();
    grit.buffer = this.noiseBuffer;

    const gritFilter = this.ctx.createBiquadFilter();
    gritFilter.type = 'bandpass';
    gritFilter.frequency.setValueAtTime(1400 * pitchFactor, now);
    gritFilter.Q.setValueAtTime(1.4, now);

    const gritGain = this.ctx.createGain();
    gritGain.gain.setValueAtTime(isSprinting ? 0.16 : 0.1, now);
    gritGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    grit.connect(gritFilter);
    gritFilter.connect(gritGain);
    gritGain.connect(this.masterGain);
    grit.start(now, Math.random() * 1.5);
    grit.stop(now + 0.075);
  }

  /**
   * Tullanma səsi
   */
  playJump() {
    this.init();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.12);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /**
   * Yerə enmə səsi
   */
  playLand(impactSpeed = 5) {
    if (!this.ctx) return;
    const intensity = Math.min(1, Math.max(0.2, impactSpeed / 14));
    const now = this.ctx.currentTime;

    const thud = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(110, now);
    thud.frequency.exponentialRampToValueAtTime(30, now + 0.13);

    gain.gain.setValueAtTime(0.32 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    thud.connect(gain);
    gain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.16);
  }

  /**
   * Güclü partlayış səsi (məsafəyə görə azalan səs şiddəti ilə)
   */
  playExplosion(distance = 20) {
    this.init();
    const now = this.ctx.currentTime;
    const attenuation = Math.max(0.18, Math.min(1.0, 28 / Math.max(8, distance)));

    // 1. Dərin sub-bass partlayış dalğası
    const boom = this.ctx.createOscillator();
    const boomGain = this.ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(115, now);
    boom.frequency.exponentialRampToValueAtTime(22, now + 0.65);

    boomGain.gain.setValueAtTime(1.1 * attenuation, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);

    boom.connect(boomGain);
    boomGain.connect(this.masterGain);
    boom.start(now);
    boom.stop(now + 0.85);

    // 2. Geniş spektrli partlayış gurultusu
    const blast = this.ctx.createBufferSource();
    blast.buffer = this.noiseBuffer;

    const blastFilter = this.ctx.createBiquadFilter();
    blastFilter.type = 'lowpass';
    blastFilter.frequency.setValueAtTime(2200, now);
    blastFilter.frequency.exponentialRampToValueAtTime(140, now + 1.1);

    const blastGain = this.ctx.createGain();
    blastGain.gain.setValueAtTime(0.95 * attenuation, now);
    blastGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);

    blast.connect(blastFilter);
    blastFilter.connect(blastGain);
    blastGain.connect(this.masterGain);
    blastGain.connect(this.reverbNode);
    blast.start(now);
    blast.stop(now + 1.3);
  }

  /**
   * Hədəfə dəymə (hit-marker) kəskin səsi
   */
  playHitMarker() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1850, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.055);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  /**
   * 8x Dürbün açılış/bağlanış səsi
   */
  playScopeToggle(opening = true) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(opening ? 320 : 520, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 640 : 240, now + 0.09);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /**
   * Hədəfə kilidlənmə (Lock-on) siqnalı
   */
  playLockConfirmed() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 0.08].forEach((offset, idx) => {
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 1180 : 1620, t);

      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.07);
    });
  }

  /**
   * Səhv ballistik cavab / yayınma xəbərdarlıq siqnalı
   */
  playWarningBuzzer() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 0.16].forEach((offset, idx) => {
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(idx === 0 ? 370 : 280, t);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1250, t);

      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  /**
   * Bullet Cam zamanı fırlanan güllənin hava yarma səsi
   */
  playBulletWhoosh() {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.9);
    filter.Q.setValueAtTime(2.5, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.02, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 1.05);
  }

  /**
   * Rütbə yüksəlişi və ya 2x Hiper-Lazer aktivləşmə fanfarası
   */
  playRankUp() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /**
   * Düstur ipucu açma səsi
   */
  playHintUnlock() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [660, 990].forEach((freq, i) => {
      const t = now + i * 0.07;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  /**
   * Düşmən lazer nişangahı kilid xəbərdarlığı
   */
  playEnemyLockBeep() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(1240, now + 0.07);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  /**
   * Düşmən əks-atəşi və oyunçuya zərbə dəymə səsi
   */
  playEnemyShot() {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.18);
    filter.Q.setValueAtTime(1.4, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  playPlayerHit() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.2);
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
    this.playHeartbeat(1.1);
  }

  /**
   * Yaralandıqda eşidilən ürək döyüntüsü (lub-dub)
   */
  playHeartbeat(intensity = 1.0) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const amp = Math.min(0.45, 0.24 * intensity);
    [0, 0.17].forEach((offset, idx) => {
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 64 : 52, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.12);
      gain.gain.setValueAtTime(idx === 0 ? amp : amp * 0.72, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  /**
   * Bullet Cam 0.5s Hit-Stop (zaman donması) sub-bass zərbəsi
   */
  playHitStopImpact() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.45);
    gain.gain.setValueAtTime(0.48, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  /**
   * "Headshot / Dəqiq Hesablama!" Kill-banner zəngi
   */
  playHeadshotBanner() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [880, 1318.5].forEach((freq, i) => {
      const t = now + i * 0.06;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  /**
   * Arsenal mağazasından alış / təchizat səsi
   */
  playPurchase() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  /**
   * Missiya tamamlanma fanfarası
   */
  playMissionCompleteFanfare() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(gain);
      gain.connect(this.masterGain);
      gain.connect(this.reverbNode);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }
}
