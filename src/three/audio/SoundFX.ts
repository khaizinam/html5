import type { WeaponId } from '../weapons/weaponConfigs';

interface GunAudioProfile {
  filterType: BiquadFilterType;
  freqHz: number;
  q: number;
  noiseVol: number;
  noiseDur: number;
  oscType: OscillatorType;
  oscStartHz: number;
  oscEndHz: number;
  oscVol: number;
  oscDur: number;
}

const GUN_PROFILES: Record<WeaponId, GunAudioProfile> = {
  knife: {
    filterType: 'highpass',
    freqHz: 1400,
    q: 1,
    noiseVol: 0.14,
    noiseDur: 0.1,
    oscType: 'sine',
    oscStartHz: 260,
    oscEndHz: 140,
    oscVol: 0.04,
    oscDur: 0.06
  },
  classic: {
    filterType: 'bandpass',
    freqHz: 1450,
    q: 0.9,
    noiseVol: 0.18,
    noiseDur: 0.10,
    oscType: 'triangle',
    oscStartHz: 220,
    oscEndHz: 62,
    oscVol: 0.16,
    oscDur: 0.07
  },
  glock: {
    filterType: 'bandpass',
    freqHz: 1820,
    q: 1.0,
    noiseVol: 0.16,
    noiseDur: 0.08,
    oscType: 'triangle',
    oscStartHz: 255,
    oscEndHz: 78,
    oscVol: 0.13,
    oscDur: 0.055
  },
  eagle: {
    // Lục quay 6 viên: tiếng nổ Magnum rất đanh, vang và có âm kim loại
    filterType: 'bandpass',
    freqHz: 820,
    q: 0.65,
    noiseVol: 0.31,
    noiseDur: 0.24,
    oscType: 'sawtooth',
    oscStartHz: 165,
    oscEndHz: 38,
    oscVol: 0.26,
    oscDur: 0.13
  },
  spectre: {
    // Tiểu liên giảm thanh: tiếng tạch nhanh, gọn, cao
    filterType: 'bandpass',
    freqHz: 2150,
    q: 1.5,
    noiseVol: 0.12,
    noiseDur: 0.065,
    oscType: 'sine',
    oscStartHz: 280,
    oscEndHz: 95,
    oscVol: 0.08,
    oscDur: 0.045
  },
  phantom: {
    // Súng trường giảm thanh: êm, đầm, dải trung thấp gọn
    filterType: 'bandpass',
    freqHz: 1620,
    q: 1.35,
    noiseVol: 0.14,
    noiseDur: 0.095,
    oscType: 'triangle',
    oscStartHz: 185,
    oscEndHz: 56,
    oscVol: 0.11,
    oscDur: 0.07
  },
  vandal: {
    // AK-47 / Vandal: đanh, gắt, lực đập mạnh
    filterType: 'bandpass',
    freqHz: 980,
    q: 0.78,
    noiseVol: 0.25,
    noiseDur: 0.15,
    oscType: 'sawtooth',
    oscStartHz: 150,
    oscEndHz: 42,
    oscVol: 0.22,
    oscDur: 0.095
  },
  odin: {
    // Súng máy nặng 100 viên: trầm nặng, rền
    filterType: 'lowpass',
    freqHz: 760,
    q: 0.9,
    noiseVol: 0.27,
    noiseDur: 0.14,
    oscType: 'square',
    oscStartHz: 118,
    oscEndHz: 36,
    oscVol: 0.20,
    oscDur: 0.09
  },
  scout: {
    // Súng ngắm nhẹ Scout: tiếng nổ bắn tỉa sắc gọn, đanh và gọn hơn AWP
    filterType: 'bandpass',
    freqHz: 940,
    q: 0.85,
    noiseVol: 0.30,
    noiseDur: 0.24,
    oscType: 'sawtooth',
    oscStartHz: 145,
    oscEndHz: 38,
    oscVol: 0.25,
    oscDur: 0.13
  },
  operator: {
    // Súng nhắm hạng nặng: tiếng nổ sấm rền vang dài
    filterType: 'lowpass',
    freqHz: 780,
    q: 0.75,
    noiseVol: 0.48,
    noiseDur: 0.52,
    oscType: 'sawtooth',
    oscStartHz: 128,
    oscEndHz: 26,
    oscVol: 0.44,
    oscDur: 0.28
  }
};

/**
 * Bộ tổng hợp âm thanh Web Audio API:
 * - Tiếng bắn riêng biệt cho từng loại súng
 * - Tiếng bước chân 2 lớp thay đổi theo khối lượng súng đang cầm
 */
export class SoundFX {
  private ctx: AudioContext | null = null;
  private masterBus: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private recentSpatialTimes: number[] = [];
  private recentFootstepTimes: number[] = [];
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-6, this.ctx.currentTime);
      comp.knee.setValueAtTime(12, this.ctx.currentTime);
      comp.ratio.setValueAtTime(4, this.ctx.currentTime);
      comp.attack.setValueAtTime(0.002, this.ctx.currentTime);
      comp.release.setValueAtTime(0.12, this.ctx.currentTime);

      const masterGain = this.ctx.createGain();
      masterGain.gain.setValueAtTime(1.55, this.ctx.currentTime);
      comp.connect(masterGain);
      masterGain.connect(this.ctx.destination);
      this.masterBus = comp;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.9);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  private getOutputNode(ctx: AudioContext): AudioNode {
    return this.masterBus ?? ctx.destination;
  }

  public playGunshot(weaponId: WeaponId = 'vandal', isBurst = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const p = GUN_PROFILES[weaponId] ?? GUN_PROFILES.vandal;
    const out = this.getOutputNode(ctx);
    // Tăng độ lực & âm lượng tiếng súng lên ~1.95x qua bộ nén masterBus để nghe đanh, to rõ mà không bị vỡ tiếng
    const loudnessBoost = 1.95;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = p.filterType;
    filter.frequency.setValueAtTime(isBurst ? p.freqHz * 0.8 : p.freqHz, now);
    filter.Q.setValueAtTime(p.q, now);

    const gain = ctx.createGain();
    const vol = Math.min(0.85, (isBurst ? p.noiseVol * 1.65 : p.noiseVol) * loudnessBoost);
    const dur = isBurst ? p.noiseDur * 1.65 : p.noiseDur;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);
    noise.stop(now + dur + 0.01);

    const osc = ctx.createOscillator();
    osc.type = p.oscType;
    osc.frequency.setValueAtTime(p.oscStartHz, now);
    osc.frequency.exponentialRampToValueAtTime(p.oscEndHz, now + p.oscDur);

    const oscGain = ctx.createGain();
    const oscVol = Math.min(0.75, (isBurst ? p.oscVol * 1.45 : p.oscVol) * loudnessBoost);
    oscGain.gain.setValueAtTime(oscVol, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + p.oscDur + 0.01);

    osc.connect(oscGain);
    oscGain.connect(out);
    osc.start(now);
    osc.stop(now + p.oscDur + 0.02);

    // Lớp vang & trầm uy lực riêng cho súng ngắm (AWP / Scout)
    if (weaponId === 'operator' || weaponId === 'scout') {
      const isAwp = weaponId === 'operator';
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(isAwp ? 96 : 118, now);
      sub.frequency.exponentialRampToValueAtTime(26, now + (isAwp ? 0.42 : 0.26));
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(isAwp ? 0.72 : 0.45, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + (isAwp ? 0.44 : 0.28));
      sub.connect(subGain);
      subGain.connect(out);
      sub.start(now);
      sub.stop(now + (isAwp ? 0.46 : 0.3));

      const tail = ctx.createBufferSource();
      tail.buffer = this.noiseBuffer;
      const tailFilter = ctx.createBiquadFilter();
      tailFilter.type = 'lowpass';
      tailFilter.frequency.setValueAtTime(isAwp ? 540 : 680, now);
      tailFilter.frequency.exponentialRampToValueAtTime(160, now + (isAwp ? 0.72 : 0.42));
      const tailGain = ctx.createGain();
      tailGain.gain.setValueAtTime(0.001, now);
      tailGain.gain.linearRampToValueAtTime(isAwp ? 0.42 : 0.24, now + 0.03);
      tailGain.gain.exponentialRampToValueAtTime(0.001, now + (isAwp ? 0.75 : 0.45));
      tail.connect(tailFilter);
      tailFilter.connect(tailGain);
      tailGain.connect(out);
      tail.start(now);
      tail.stop(now + (isAwp ? 0.78 : 0.48));
    }
  }

  /**
   * Phát tiếng súng 3D (có giảm âm lượng theo khoảng cách, lọc trầm ở xa & đảo kênh trái/phải)
   * cho tất cả model/bot khác trong map để mọi nhân vật đều có tiếng bắn như người chơi thật.
   */
  public playSpatialGunshot(
    weaponId: WeaponId,
    sourceX: number,
    sourceY: number,
    sourceZ: number,
    listenerX: number,
    listenerY: number,
    listenerZ: number,
    listenerRightX: number,
    listenerRightZ: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const dx = sourceX - listenerX;
    const dy = sourceY - listenerY;
    const dz = sourceZ - listenerZ;
    const dist = Math.hypot(dx, dy, dz);
    const isSniper = weaponId === 'operator' || weaponId === 'scout';
    const maxAudibleDist = isSniper ? 240 : 185;
    if (dist > maxAudibleDist) return;

    const now = ctx.currentTime;
    // Giới hạn số tiếng súng đồng thời trong cửa sổ 110ms để tránh vỡ tiếng khi 10v10 bắn rộ
    this.recentSpatialTimes = this.recentSpatialTimes.filter((t) => now - t < 0.11);
    if (this.recentSpatialTimes.length >= 10) return;
    if (this.recentSpatialTimes.length >= 6 && dist > 48) return;
    this.recentSpatialTimes.push(now);

    const p = GUN_PROFILES[weaponId] ?? GUN_PROFILES.vandal;

    // Giảm âm lượng mượt theo khoảng cách, khuếch đại rõ tiếng súng người chơi khác & bot
    const distAtten = Math.max(0.12, 1 / (1 + Math.pow(dist / 24, 1.12)));
    const mixScale = (weaponId === 'operator' ? 2.85 : 2.35) * distAtten;
    const distFactor = Math.min(1, dist / 75);

    const horizDist = Math.hypot(dx, dz);
    const panValue =
      horizDist > 0.2
        ? Math.max(-0.92, Math.min(0.92, (dx * listenerRightX + dz * listenerRightZ) / horizDist))
        : 0;

    const masterOut = this.getOutputNode(ctx);
    let outputNode: AudioNode = masterOut;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(panValue, now);
      panner.connect(masterOut);
      outputNode = panner;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = dist > 30 ? 'lowpass' : p.filterType;
    filter.frequency.setValueAtTime(
      Math.max(280, p.freqHz * (1 - distFactor * 0.5)),
      now
    );
    filter.Q.setValueAtTime(p.q, now);

    const gain = ctx.createGain();
    const vol = Math.max(0.004, p.noiseVol * mixScale);
    const dur = p.noiseDur * (1 + distFactor * 0.35);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(outputNode);
    noise.start(now);
    noise.stop(now + dur + 0.015);

    const osc = ctx.createOscillator();
    osc.type = p.oscType;
    osc.frequency.setValueAtTime(p.oscStartHz, now);
    osc.frequency.exponentialRampToValueAtTime(p.oscEndHz, now + p.oscDur);

    const oscGain = ctx.createGain();
    const oscVol = Math.max(0.003, p.oscVol * mixScale);
    oscGain.gain.setValueAtTime(oscVol, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + p.oscDur + 0.015);

    osc.connect(oscGain);
    oscGain.connect(outputNode);
    osc.start(now);
    osc.stop(now + p.oscDur + 0.025);

    if (isSniper) {
      const isAwp = weaponId === 'operator';
      const tail = ctx.createBufferSource();
      tail.buffer = this.noiseBuffer;
      const tailFilter = ctx.createBiquadFilter();
      tailFilter.type = 'lowpass';
      tailFilter.frequency.setValueAtTime(isAwp ? 480 : 620, now);
      tailFilter.frequency.exponentialRampToValueAtTime(140, now + (isAwp ? 0.68 : 0.42));
      const tailGain = ctx.createGain();
      tailGain.gain.setValueAtTime(0.001, now);
      tailGain.gain.linearRampToValueAtTime(Math.max(0.02, (isAwp ? 0.38 : 0.22) * mixScale), now + 0.03);
      tailGain.gain.exponentialRampToValueAtTime(0.001, now + (isAwp ? 0.72 : 0.44));
      tail.connect(tailFilter);
      tailFilter.connect(tailGain);
      tailGain.connect(outputNode);
      tail.start(now);
      tail.stop(now + (isAwp ? 0.75 : 0.46));
    }
  }

  public playMeleeSlash(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx);
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = heavy ? 'bandpass' : 'highpass';
    filter.frequency.setValueAtTime(heavy ? 620 : 1550, now);
    if (heavy) {
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.24);
      filter.Q.setValueAtTime(0.8, now);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.42 : 0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.26 : 0.12));

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);
    noise.stop(now + (heavy ? 0.28 : 0.13));

    if (heavy) {
      const thump = ctx.createOscillator();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(175, now);
      thump.frequency.exponentialRampToValueAtTime(48, now + 0.22);
      const tGain = ctx.createGain();
      tGain.gain.setValueAtTime(0.28, now);
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
      thump.connect(tGain);
      tGain.connect(out);
      thump.start(now);
      thump.stop(now + 0.24);
    }
  }

  /** Tiếng rút vũ khí & kéo cò / khóa nòng (0.4s khi đổi súng hoặc rút dao) */
  public playWeaponDraw(isMelee = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx);

    if (isMelee) {
      // Tiếng rút lưỡi dao kim loại sắc gọn
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1650, now + 0.04);
      osc.frequency.exponentialRampToValueAtTime(3200, now + 0.18);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.22);
      return;
    }

    // Tiếng kéo quy-lát / kéo cò 2 nhịp gọn trong 0.4s
    const playClick = (offset: number, freq: number, vol: number) => {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.45, now + offset + 0.045);
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.05);
      osc.connect(g);
      g.connect(out);
      osc.start(now + offset);
      osc.stop(now + offset + 0.055);
    };
    playClick(0.06, 680, 0.11);
    playClick(0.22, 980, 0.14);
  }

  /**
   * Tiếng bước chân 2 lớp phóng đại rõ ràng (gót giày + ma sát mặt sàn):
   * Súng nặng (Odin/OP) bước trầm & nặng hơn; cầm dao/lục bước nhanh & gọn hơn.
   */
  public playFootstep(weaponWeightKg = 1.0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx);
    const weightNorm = Math.min(1, Math.max(0, (weaponWeightKg - 0.4) / 8.1));

    // Lớp 1: Tiếng ma sát mặt sàn rõ, giòn (giống CS 1.6)
    const grit = ctx.createBufferSource();
    grit.buffer = this.noiseBuffer;
    const gritFilter = ctx.createBiquadFilter();
    gritFilter.type = 'bandpass';
    gritFilter.frequency.setValueAtTime(640 - weightNorm * 220, now);
    gritFilter.Q.setValueAtTime(0.95, now);

    const gritGain = ctx.createGain();
    gritGain.gain.setValueAtTime((0.28 + weightNorm * 0.16) * 2.0, now);
    gritGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    grit.connect(gritFilter);
    gritFilter.connect(gritGain);
    gritGain.connect(out);
    grit.start(now);
    grit.stop(now + 0.09);

    // Lớp 2: Độ nện gót giày trầm & chắc lực (x2 âm lượng)
    const thud = ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(132 - weightNorm * 40, now);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.09);

    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime((0.25 + weightNorm * 0.2) * 2.0, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    thud.connect(thudGain);
    thudGain.connect(out);
    thud.start(now);
    thud.stop(now + 0.1);
  }

  /**
   * Tiếng bước chân 3D phóng đại (có định hướng trái/phải & giảm dần theo khoảng cách)
   * cho tất cả các model/bot khác đang chạy trong map để người chơi nghe đoán vị trí qua tường.
   */
  public playSpatialFootstep(
    weaponWeightKg: number,
    sourceX: number,
    sourceY: number,
    sourceZ: number,
    listenerX: number,
    listenerY: number,
    listenerZ: number,
    listenerRightX: number,
    listenerRightZ: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const dx = sourceX - listenerX;
    const dy = sourceY - listenerY;
    const dz = sourceZ - listenerZ;
    const dist = Math.hypot(dx, dy, dz);
    const maxHearDist = 38;
    if (dist > maxHearDist) return;

    const now = ctx.currentTime;
    this.recentFootstepTimes = this.recentFootstepTimes.filter((t) => now - t < 0.09);
    if (this.recentFootstepTimes.length >= 8) return;
    if (this.recentFootstepTimes.length >= 5 && dist > 22) return;
    this.recentFootstepTimes.push(now);

    const weightNorm = Math.min(1, Math.max(0, (weaponWeightKg - 0.4) / 8.1));
    // Nghe rất rõ trong 22m, giảm dần mượt tới 38m (x2 âm lượng)
    const distAtten = Math.max(0.12, Math.pow(1 - dist / maxHearDist, 1.25));
    const mixScale = 2.3 * distAtten;

    const horizDist = Math.hypot(dx, dz);
    const panValue =
      horizDist > 0.2
        ? Math.max(-0.92, Math.min(0.92, (dx * listenerRightX + dz * listenerRightZ) / horizDist))
        : 0;

    const masterOut = this.getOutputNode(ctx);
    let outputNode: AudioNode = masterOut;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(panValue, now);
      panner.connect(masterOut);
      outputNode = panner;
    }

    const grit = ctx.createBufferSource();
    grit.buffer = this.noiseBuffer;
    const gritFilter = ctx.createBiquadFilter();
    gritFilter.type = 'bandpass';
    gritFilter.frequency.setValueAtTime(
      Math.max(260, (620 - weightNorm * 200) * (1 - (dist / maxHearDist) * 0.35)),
      now
    );
    gritFilter.Q.setValueAtTime(0.95, now);

    const gritGain = ctx.createGain();
    gritGain.gain.setValueAtTime(Math.max(0.008, (0.28 + weightNorm * 0.14) * mixScale), now);
    gritGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    grit.connect(gritFilter);
    gritFilter.connect(gritGain);
    gritGain.connect(outputNode);
    grit.start(now);
    grit.stop(now + 0.09);

    const thud = ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(128 - weightNorm * 36, now);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.09);

    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(Math.max(0.008, (0.26 + weightNorm * 0.18) * mixScale), now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    thud.connect(thudGain);
    thudGain.connect(outputNode);
    thud.start(now);
    thud.stop(now + 0.1);
  }

  public playSpinUpTick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.24);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playBoltCycle(isRevolver = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = isRevolver ? 'triangle' : 'square';
    if (isRevolver) {
      // Tiếng lên búa + xoay ổ đạn lục quay
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1240, now + 0.055);
    } else {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(340, now + 0.07);
      osc.frequency.setValueAtTime(760, now + 0.16);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  public playJumpPad(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.18);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playHitmarker(isHeadshot: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = isHeadshot ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(isHeadshot ? 1480 : 720, now);
    osc.frequency.exponentialRampToValueAtTime(isHeadshot ? 1950 : 480, now + 0.055);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(isHeadshot ? 0.18 : 0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playReload(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.setValueAtTime(240, now + 0.05);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playReloadComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.setValueAtTime(860, now + 0.045);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** Tiếng rút băng đạn / hộp đạn cũ (M4A1, AK-47, M249, Classic, Glock) */
  public playReloadMagOut(weaponId: WeaponId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx);
    const isAK = weaponId === 'vandal';
    const isOdin = weaponId === 'odin';
    const isPistol = weaponId === 'classic' || weaponId === 'glock';

    const click = ctx.createOscillator();
    click.type = isAK || isOdin ? 'sawtooth' : 'triangle';
    click.frequency.setValueAtTime(isOdin ? 540 : isAK ? 720 : isPistol ? 1280 : 1080, now);
    click.frequency.exponentialRampToValueAtTime(isOdin ? 190 : isAK ? 260 : 420, now + 0.045);
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(isOdin ? 0.19 : isAK ? 0.16 : 0.12, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    click.connect(clickGain);
    clickGain.connect(out);
    click.start(now);
    click.stop(now + 0.06);

    const scrape = ctx.createBufferSource();
    scrape.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isOdin ? 960 : isAK ? 1350 : isPistol ? 2150 : 1850, now + 0.03);
    filter.frequency.exponentialRampToValueAtTime(isOdin ? 480 : isAK ? 620 : 980, now + 0.19);
    filter.Q.setValueAtTime(1.6, now + 0.03);
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.001, now);
    sGain.gain.linearRampToValueAtTime(isOdin ? 0.22 : isAK ? 0.19 : 0.14, now + 0.05);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    scrape.connect(filter);
    filter.connect(sGain);
    sGain.connect(out);
    scrape.start(now + 0.02);
    scrape.stop(now + 0.22);
  }

  /** Tiếng cắm băng đạn / hộp đạn mới & chốt khóa */
  public playReloadMagIn(weaponId: WeaponId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx);
    const isAK = weaponId === 'vandal';
    const isOdin = weaponId === 'odin';
    const isPistol = weaponId === 'classic' || weaponId === 'glock';

    const slide = ctx.createBufferSource();
    slide.buffer = this.noiseBuffer;
    const sFilter = ctx.createBiquadFilter();
    sFilter.type = 'bandpass';
    sFilter.frequency.setValueAtTime(isOdin ? 880 : isAK ? 1100 : isPistol ? 1900 : 1600, now);
    sFilter.Q.setValueAtTime(1.4, now);
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(isOdin ? 0.19 : isAK ? 0.16 : 0.13, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    slide.connect(sFilter);
    sFilter.connect(sGain);
    sGain.connect(out);
    slide.start(now);
    slide.stop(now + 0.10);

    const lockOffset = isAK || isOdin ? 0.055 : 0.05;
    const lockOsc = ctx.createOscillator();
    lockOsc.type = isAK || isOdin ? 'square' : 'triangle';
    lockOsc.frequency.setValueAtTime(isOdin ? 420 : isAK ? 540 : isPistol ? 860 : 680, now + lockOffset);
    lockOsc.frequency.exponentialRampToValueAtTime(isOdin ? 120 : isAK ? 150 : 240, now + lockOffset + 0.065);
    const lockGain = ctx.createGain();
    lockGain.gain.setValueAtTime(isOdin ? 0.24 : isAK ? 0.22 : 0.16, now + lockOffset);
    lockGain.gain.exponentialRampToValueAtTime(0.001, now + lockOffset + 0.075);
    lockOsc.connect(lockGain);
    lockGain.connect(out);
    lockOsc.start(now + lockOffset);
    lockOsc.stop(now + lockOffset + 0.08);

    const thumpOffset = isAK ? 0.06 : 0.12;
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(isOdin ? 130 : isAK ? 190 : 165, now + thumpOffset);
    thump.frequency.exponentialRampToValueAtTime(48, now + thumpOffset + 0.07);
    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(isOdin ? 0.24 : isAK ? 0.18 : 0.19, now + thumpOffset);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + thumpOffset + 0.08);
    thump.connect(tGain);
    tGain.connect(out);
    thump.start(now + thumpOffset);
    thump.stop(now + thumpOffset + 0.09);
  }

  /** Tiếng kéo khóa nòng / thanh trượt lùi ra sau */
  public playReloadBoltPull(weaponId: WeaponId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx);
    const isAK = weaponId === 'vandal';
    const isOdin = weaponId === 'odin';
    const isPistol = weaponId === 'classic' || weaponId === 'glock';

    const zip = ctx.createBufferSource();
    zip.buffer = this.noiseBuffer;
    const zFilter = ctx.createBiquadFilter();
    zFilter.type = 'bandpass';
    zFilter.frequency.setValueAtTime(isOdin ? 1250 : isAK ? 1450 : isPistol ? 2500 : 2200, now);
    zFilter.frequency.linearRampToValueAtTime(isOdin ? 2100 : isAK ? 2450 : 3500, now + 0.18);
    zFilter.Q.setValueAtTime(2.6, now);
    const zGain = ctx.createGain();
    zGain.gain.setValueAtTime(0.001, now);
    zGain.gain.linearRampToValueAtTime(isOdin ? 0.25 : isAK ? 0.24 : 0.16, now + 0.03);
    zGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    zip.connect(zFilter);
    zFilter.connect(zGain);
    zGain.connect(out);
    zip.start(now);
    zip.stop(now + 0.22);

    const stopClick = ctx.createOscillator();
    stopClick.type = 'square';
    stopClick.frequency.setValueAtTime(isOdin ? 700 : isAK ? 840 : isPistol ? 1420 : 1220, now + 0.15);
    stopClick.frequency.exponentialRampToValueAtTime(isOdin ? 260 : isAK ? 310 : 520, now + 0.195);
    const scGain = ctx.createGain();
    scGain.gain.setValueAtTime(isOdin ? 0.18 : isAK ? 0.16 : 0.11, now + 0.15);
    scGain.gain.exponentialRampToValueAtTime(0.001, now + 0.205);
    stopClick.connect(scGain);
    scGain.connect(out);
    stopClick.start(now + 0.15);
    stopClick.stop(now + 0.21);
  }

  /** Tiếng thả khóa nòng / thanh trượt bật đập về trước lên đạn */
  public playReloadBoltRelease(weaponId: WeaponId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx);
    const isAK = weaponId === 'vandal';
    const isOdin = weaponId === 'odin';
    const isPistol = weaponId === 'classic' || weaponId === 'glock';

    const snap = ctx.createBufferSource();
    snap.buffer = this.noiseBuffer;
    const sFilter = ctx.createBiquadFilter();
    sFilter.type = 'bandpass';
    sFilter.frequency.setValueAtTime(isOdin ? 1550 : isAK ? 1850 : isPistol ? 2950 : 2650, now);
    sFilter.Q.setValueAtTime(1.8, now);
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(isOdin ? 0.32 : isAK ? 0.30 : 0.21, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    snap.connect(sFilter);
    sFilter.connect(sGain);
    sGain.connect(out);
    snap.start(now);
    snap.stop(now + 0.095);

    const clack = ctx.createOscillator();
    clack.type = isAK || isOdin ? 'sawtooth' : 'square';
    clack.frequency.setValueAtTime(isOdin ? 520 : isAK ? 620 : isPistol ? 1120 : 920, now);
    clack.frequency.exponentialRampToValueAtTime(isOdin ? 95 : isAK ? 115 : 220, now + 0.075);
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(isOdin ? 0.26 : isAK ? 0.24 : 0.16, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    clack.connect(cGain);
    cGain.connect(out);
    clack.start(now);
    clack.stop(now + 0.095);
  }

  /** Âm thanh 5 nhịp cho Súng Lục R8 (eagle): 1=kéo chốt mở ổ, 2=rớt vỏ đạn, 3=nạp vòng đạn, 4=chốt ổ, 5=kéo búa */
  public playRevolverReloadStage(stage: 1 | 2 | 3 | 4 | 5): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx);

    if (stage === 1) {
      // Kéo chốt sau + bung ổ quay
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.075);
    } else if (stage === 2) {
      // Tiếng 6 vỏ đạn đồng rơi leng keng nối tiếp nhau
      for (let i = 0; i < 4; i++) {
        const off = i * 0.04;
        const clink = ctx.createOscillator();
        clink.type = 'sine';
        clink.frequency.setValueAtTime(2200 + i * 240, now + off);
        clink.frequency.exponentialRampToValueAtTime(1400, now + off + 0.045);
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.08, now + off);
        cg.gain.exponentialRampToValueAtTime(0.001, now + off + 0.05);
        clink.connect(cg);
        cg.connect(out);
        clink.start(now + off);
        clink.stop(now + off + 0.055);
      }
    } else if (stage === 3) {
      // Nạp vòng đạn mới (speedloader) vào ổ quay
      const ins = ctx.createOscillator();
      ins.type = 'triangle';
      ins.frequency.setValueAtTime(640, now);
      ins.frequency.setValueAtTime(920, now + 0.05);
      const ig = ctx.createGain();
      ig.gain.setValueAtTime(0.15, now);
      ig.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
      ins.connect(ig);
      ig.connect(out);
      ins.start(now);
      ins.stop(now + 0.11);
    } else if (stage === 4) {
      // Đóng sập chốt ổ quay ("CẠCH" kim loại chắc nịch)
      const slam = ctx.createOscillator();
      slam.type = 'square';
      slam.frequency.setValueAtTime(760, now);
      slam.frequency.exponentialRampToValueAtTime(180, now + 0.07);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.21, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      slam.connect(sg);
      sg.connect(out);
      slam.start(now);
      slam.stop(now + 0.085);
    } else {
      // Kéo búa đập & xoay ổ 1 khấc ("TÁCH-CẠCH")
      const cock = ctx.createOscillator();
      cock.type = 'triangle';
      cock.frequency.setValueAtTime(940, now);
      cock.frequency.setValueAtTime(1420, now + 0.045);
      const kg = ctx.createGain();
      kg.gain.setValueAtTime(0.16, now);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      cock.connect(kg);
      kg.connect(out);
      cock.start(now);
      cock.stop(now + 0.10);
    }
  }

  public playEmptyClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1100, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.03);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.noiseBuffer = null;
  }
}
