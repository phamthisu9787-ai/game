export type MusicTrack = 'none' | 'menu' | 'battle' | 'shop';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private soundEnabled = true;
  private musicVolume = 0.45;
  private sfxVolume = 0.7;

  private currentTrack: MusicTrack = 'none';
  private musicTimer: number | null = null;
  private stepIndex = 0;

  private noiseBufferCache = new Map<string, AudioBuffer>();
  private lastSfxAt = new Map<string, number>();

  private ensureContext(): AudioContext | null {
    if (!this.soundEnabled) return null;
    if (typeof window === 'undefined') return null;

    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();

        this.musicGain.connect(this.masterGain);
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.applyVolumes();
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public unlock(): void {
    this.ensureContext();
  }

  public configure(enabled: boolean, musicVol: number, sfxVol: number): void {
    this.soundEnabled = enabled;
    this.musicVolume = Math.max(0, Math.min(1, musicVol));
    this.sfxVolume = Math.max(0, Math.min(1, sfxVol));
    this.applyVolumes();

    if (!enabled) {
      this.stopMusic();
    } else if (this.currentTrack !== 'none' && this.musicTimer === null) {
      const t = this.currentTrack;
      this.currentTrack = 'none';
      this.playMusic(t);
    }
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    try {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this.soundEnabled ? 1 : 0, now, 0.02);
      this.musicGain.gain.setTargetAtTime(this.musicVolume * 0.35, now, 0.04);
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume * 0.65, now, 0.02);
    } catch {
      // Ignore AudioContext scheduling error
    }
  }

  public playMusic(track: MusicTrack): void {
    if (this.currentTrack === track && this.musicTimer !== null) return;
    this.stopMusic();
    this.currentTrack = track;
    if (track === 'none' || !this.soundEnabled) return;

    this.stepIndex = 0;
    const tempoMs = track === 'battle' ? 140 : track === 'shop' ? 185 : 220;

    this.musicTimer = window.setInterval(() => {
      if (!this.soundEnabled || !this.ctx || this.ctx.state !== 'running') return;
      try {
        this.tickMusic(track, this.stepIndex++);
      } catch {
        // Prevent audio timer errors from surfacing
      }
    }, tempoMs);
  }

  public stopMusic(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.currentTrack !== 'none') {
      this.currentTrack = 'none';
    }
  }

  private tickMusic(track: MusicTrack, step: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;

    if (track === 'menu') {
      const bassNotes = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
      const leadNotes = [440, 0, 523.25, 493.88, 440, 0, 659.25, 587.33];
      const b = bassNotes[step % bassNotes.length];
      const l = leadNotes[step % leadNotes.length];
      this.playMusicTone(b, 'sawtooth', 0.16, 0.18, now);
      if (l > 0 && step % 2 === 0) {
        this.playMusicTone(l, 'triangle', 0.12, 0.25, now);
      }
    } else if (track === 'battle') {
      const bass = [98, 98, 116.54, 130.81, 98, 146.83, 130.81, 116.54];
      const lead = [392, 466.16, 523.25, 392, 587.33, 523.25, 466.16, 659.25];
      this.playMusicTone(bass[step % bass.length], 'sawtooth', 0.2, 0.11, now);
      if (step % 2 === 0) {
        this.playMusicTone(lead[(step / 2) % lead.length], 'square', 0.08, 0.1, now);
      }
      // Kick/hihat pulse
      if (step % 4 === 0) {
        this.playDrumKick(now);
      } else if (step % 2 === 1) {
        this.playHiHat(now);
      }
    } else if (track === 'shop') {
      const chords = [261.63, 329.63, 392.0, 493.88, 293.66, 349.23, 440.0, 523.25];
      const note = chords[step % chords.length];
      this.playMusicTone(note, 'sine', 0.15, 0.22, now);
      if (step % 4 === 0) {
        this.playMusicTone(note * 0.5, 'triangle', 0.18, 0.3, now);
      }
    }
  }

  private playMusicTone(
    freq: number,
    type: OscillatorType,
    vol: number,
    dur: number,
    startTime: number
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(vol, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private playDrumKick(startTime: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, startTime);
    osc.frequency.exponentialRampToValueAtTime(38, startTime + 0.1);
    gain.gain.setValueAtTime(0.35, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.11);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(startTime);
    osc.stop(startTime + 0.12);
  }

  private playHiHat(startTime: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(6200, startTime);
    gain.gain.setValueAtTime(0.04, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.035);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(startTime);
    osc.stop(startTime + 0.04);
  }

  public playSfx(
    kind:
      | 'click'
      | 'punch'
      | 'heavy'
      | 'crit'
      | 'block'
      | 'dash'
      | 'jump'
      | 'fire'
      | 'ice'
      | 'electric'
      | 'slash'
      | 'explosion'
      | 'teleport'
      | 'heal'
      | 'rage'
      | 'thunder'
      | 'victory'
      | 'defeat'
      | 'buy'
      | 'adapt'
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const lastMs = this.lastSfxAt.get(kind) ?? -999;
    if (kind !== 'victory' && kind !== 'defeat' && nowMs - lastMs < 25) {
      return;
    }
    this.lastSfxAt.set(kind, nowMs);

    try {
      const now = ctx.currentTime;

      const tone = (
        f1: number,
        f2: number,
        dur: number,
        type: OscillatorType = 'sine',
        vol = 0.35,
        delay = 0
      ) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(20, f1), now + delay);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + delay + dur);
        gain.gain.setValueAtTime(Math.max(0.001, vol), now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
        osc.connect(gain);
        gain.connect(this.sfxGain!);
        osc.start(now + delay);
        osc.stop(now + delay + dur + 0.02);
      };

      const noise = (dur: number, vol = 0.25, highpass = 400, delay = 0) => {
        const bufSize = Math.max(64, Math.floor(ctx.sampleRate * Math.max(0.02, dur)));
        const cacheKey = `${ctx.sampleRate}_${bufSize}`;
        let buffer = this.noiseBufferCache.get(cacheKey);
        if (!buffer) {
          buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < bufSize; i++) {
            data[i] = Math.random() * 2 - 1;
          }
          if (this.noiseBufferCache.size > 16) {
            this.noiseBufferCache.clear();
          }
          this.noiseBufferCache.set(cacheKey, buffer);
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = highpass;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(Math.max(0.001, vol), now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain!);
        src.start(now + delay);
      };

      switch (kind) {
      case 'click':
        tone(620, 820, 0.05, 'triangle', 0.18);
        break;
      case 'jump':
        tone(220, 480, 0.12, 'triangle', 0.22);
        break;
      case 'dash':
        noise(0.12, 0.24, 1200);
        tone(380, 180, 0.1, 'sine', 0.2);
        break;
      case 'punch':
        noise(0.08, 0.35, 650);
        tone(170, 55, 0.09, 'triangle', 0.45);
        break;
      case 'heavy':
        noise(0.16, 0.45, 350);
        tone(140, 38, 0.18, 'sawtooth', 0.5);
        break;
      case 'crit':
        noise(0.14, 0.4, 1800);
        tone(760, 220, 0.16, 'sawtooth', 0.45);
        tone(1120, 440, 0.14, 'square', 0.25, 0.03);
        break;
      case 'block':
        tone(880, 520, 0.08, 'square', 0.24);
        tone(1320, 960, 0.08, 'triangle', 0.2, 0.02);
        break;
      case 'fire':
        noise(0.24, 0.32, 480);
        tone(260, 95, 0.22, 'sawtooth', 0.25);
        break;
      case 'ice':
        tone(1400, 2200, 0.12, 'sine', 0.25);
        tone(950, 1800, 0.15, 'triangle', 0.2, 0.04);
        break;
      case 'electric':
        tone(900, 240, 0.11, 'sawtooth', 0.28);
        tone(1600, 420, 0.09, 'square', 0.22, 0.03);
        break;
      case 'slash':
        noise(0.1, 0.3, 2400);
        tone(680, 180, 0.11, 'sawtooth', 0.25);
        break;
      case 'explosion':
        noise(0.38, 0.5, 180);
        tone(110, 28, 0.35, 'sawtooth', 0.5);
        break;
      case 'teleport':
        tone(320, 1280, 0.14, 'sine', 0.26);
        tone(1280, 420, 0.12, 'triangle', 0.2, 0.06);
        break;
      case 'heal':
        tone(440, 660, 0.15, 'sine', 0.22);
        tone(660, 880, 0.18, 'triangle', 0.22, 0.08);
        break;
      case 'rage':
        tone(130, 520, 0.35, 'sawtooth', 0.38);
        tone(260, 780, 0.35, 'square', 0.25, 0.06);
        noise(0.32, 0.3, 900);
        break;
      case 'thunder':
        noise(0.45, 0.5, 220);
        tone(95, 32, 0.42, 'sawtooth', 0.45);
        break;
      case 'adapt':
        tone(520, 1040, 0.18, 'triangle', 0.32);
        tone(780, 1560, 0.22, 'sine', 0.3, 0.08);
        break;
      case 'buy':
        tone(587.33, 587.33, 0.08, 'triangle', 0.25);
        tone(880, 880, 0.16, 'triangle', 0.28, 0.08);
        break;
      case 'victory':
        tone(523.25, 523.25, 0.12, 'triangle', 0.3, 0);
        tone(659.25, 659.25, 0.12, 'triangle', 0.3, 0.12);
        tone(783.99, 783.99, 0.14, 'triangle', 0.32, 0.24);
        tone(1046.5, 1046.5, 0.38, 'triangle', 0.35, 0.38);
        break;
        case 'defeat':
          tone(392, 370, 0.18, 'sawtooth', 0.25, 0);
          tone(349.23, 311.13, 0.2, 'sawtooth', 0.25, 0.18);
          tone(293.66, 220, 0.4, 'sawtooth', 0.28, 0.38);
          break;
      }
    } catch {
      // Ignore WebAudio scheduling errors when context is interrupted
    }
  }
}

export const soundEngine = new SoundEngine();
