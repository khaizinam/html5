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
  operator: {
    // Súng nhắm hạng nặng: tiếng nổ sấm rền vang dài
    filterType: 'lowpass',
    freqHz: 620,
    q: 0.7,
    noiseVol: 0.38,
    noiseDur: 0.38,
    oscType: 'sawtooth',
    oscStartHz: 112,
    oscEndHz: 28,
    oscVol: 0.34,
    oscDur: 0.20
  }
};

/**
 * Bộ tổng hợp âm thanh Web Audio API:
 * - Tiếng bắn riêng biệt cho từng loại súng
 * - Tiếng bước chân 2 lớp thay đổi theo khối lượng súng đang cầm
 */
export class SoundFX {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.6);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  public playGunshot(weaponId: WeaponId = 'vandal', isBurst = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const p = GUN_PROFILES[weaponId] ?? GUN_PROFILES.vandal;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = p.filterType;
    filter.frequency.setValueAtTime(isBurst ? p.freqHz * 0.8 : p.freqHz, now);
    filter.Q.setValueAtTime(p.q, now);

    const gain = ctx.createGain();
    const vol = isBurst ? Math.min(0.36, p.noiseVol * 1.65) : p.noiseVol;
    const dur = isBurst ? p.noiseDur * 1.65 : p.noiseDur;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + dur + 0.01);

    const osc = ctx.createOscillator();
    osc.type = p.oscType;
    osc.frequency.setValueAtTime(p.oscStartHz, now);
    osc.frequency.exponentialRampToValueAtTime(p.oscEndHz, now + p.oscDur);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(isBurst ? p.oscVol * 1.45 : p.oscVol, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + p.oscDur + 0.01);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + p.oscDur + 0.02);
  }

  public playMeleeSlash(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1450, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.12);
  }

  /**
   * Tiếng bước chân 2 lớp (gót giày + độ nặng):
   * Súng nặng (Odin/OP) bước trầm & nặng hơn; cầm dao/lục bước nhẹ & thanh hơn.
   */
  public playFootstep(weaponWeightKg = 1.0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const weightNorm = Math.min(1, Math.max(0, (weaponWeightKg - 0.4) / 8.1));

    // Lớp 1: Tiếng ma sát mặt sàn (sỏi/bê tông)
    const grit = ctx.createBufferSource();
    grit.buffer = this.noiseBuffer;
    const gritFilter = ctx.createBiquadFilter();
    gritFilter.type = 'bandpass';
    gritFilter.frequency.setValueAtTime(460 - weightNorm * 190, now);
    gritFilter.Q.setValueAtTime(1.1, now);

    const gritGain = ctx.createGain();
    gritGain.gain.setValueAtTime(0.08 + weightNorm * 0.06, now);
    gritGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    grit.connect(gritFilter);
    gritFilter.connect(gritGain);
    gritGain.connect(ctx.destination);
    grit.start(now);
    grit.stop(now + 0.07);

    // Lớp 2: Độ nện gót giày trầm
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(115 - weightNorm * 38, now);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.07);

    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.07 + weightNorm * 0.08, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    thud.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.08);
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
