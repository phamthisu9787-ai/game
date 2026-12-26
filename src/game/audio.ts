export type MusicTrack = 'none' | 'menu' | 'battle' | 'shop' | 'boss';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private sfxGain: GainNode | null = null;

  private soundEnabled = true;
  private musicVolume = 0.45;
  private sfxVolume = 0.7;

  private currentTrack: MusicTrack = 'none';
  private musicTimer: number | null = null;
  private stepIndex = 0;
  private autoUnlockBound = false;

  private noiseBufferCache = new Map<string, AudioBuffer>();
  private lastSfxAt = new Map<string, number>();

  private ensureContext(allowResume = true): AudioContext | null {
    if (!this.soundEnabled) return null;
    if (typeof window === 'undefined') return null;

    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.musicFilter = this.ctx.createBiquadFilter();
        this.musicFilter.type = 'lowpass';
        this.musicFilter.frequency.value = 3400;
        this.musicFilter.Q.value = 0.7;
        this.sfxGain = this.ctx.createGain();

        this.musicGain.connect(this.musicFilter);
        this.musicFilter.connect(this.masterGain);
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.applyVolumes();
      }

      if (allowResume && this.ctx.state === 'suspended') {
        this.ctx
          .resume()
          .then(() => {
            if (this.currentTrack !== 'none' && this.musicTimer === null && this.soundEnabled) {
              const t = this.currentTrack;
              this.currentTrack = 'none';
              this.playMusic(t);
            }
          })
          .catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public bindAutoUnlock(): void {
    if (this.autoUnlockBound || typeof window === 'undefined') return;
    this.autoUnlockBound = true;
    const handler = () => {
      this.unlock();
      if (this.ctx && this.ctx.state === 'running') {
        window.removeEventListener('pointerdown', handler);
        window.removeEventListener('keydown', handler);
        window.removeEventListener('touchstart', handler);
      }
    };
    window.addEventListener('pointerdown', handler, { passive: true });
    window.addEventListener('keydown', handler, { passive: true });
    window.addEventListener('touchstart', handler, { passive: true });
  }

  public unlock(): void {
    const ctx = this.ensureContext(true);
    if (ctx && this.currentTrack !== 'none' && this.musicTimer === null && this.soundEnabled) {
      const t = this.currentTrack;
      this.currentTrack = 'none';
      this.playMusic(t);
    }
  }

  public configure(enabled: boolean, musicVol: number, sfxVol: number): void {
    this.soundEnabled = enabled;
    this.musicVolume = Math.max(0, Math.min(1, musicVol));
    this.sfxVolume = Math.max(0, Math.min(1, sfxVol));
    this.applyVolumes();

    if (!enabled) {
      const saved = this.currentTrack;
      this.stopMusic();
      this.currentTrack = saved;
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
      this.musicGain.gain.setTargetAtTime(this.musicVolume * 0.34, now, 0.04);
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume * 0.68, now, 0.02);
    } catch {
      // Ignore AudioContext scheduling error
    }
  }

  public playMusic(track: MusicTrack): void {
    if (this.currentTrack === track && this.musicTimer !== null) return;
    this.stopMusic();
    this.currentTrack = track;
    if (track === 'none' || !this.soundEnabled) return;

    this.ensureContext(true);
    this.stepIndex = 0;

    if (this.musicFilter && this.ctx) {
      const cutoff = track === 'shop' ? 2200 : track === 'menu' ? 2900 : track === 'boss' ? 4200 : 3600;
      this.musicFilter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.08);
    }

    const tempoMs =
      track === 'boss' ? 102 : track === 'battle' ? 115 : track === 'shop' ? 142 : 128;

    this.musicTimer = window.setInterval(() => {
      if (!this.soundEnabled) return;
      if (!this.ctx || this.ctx.state !== 'running') return;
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
    this.currentTrack = 'none';
  }

  private noteFreq(note: string): number {
    const semitones: Record<string, number> = {
      C: 0,
      'C#': 1,
      Db: 1,
      D: 2,
      'D#': 3,
      Eb: 3,
      E: 4,
      'E#': 5,
      F: 5,
      'F#': 6,
      Gb: 6,
      G: 7,
      'G#': 8,
      Ab: 8,
      A: 9,
      'A#': 10,
      Bb: 10,
      B: 11,
    };
    const match = /^([A-G][#b]?)(-?\d)$/.exec(note);
    if (!match) return 0;
    const semi = semitones[match[1]];
    const oct = Number(match[2]);
    if (semi === undefined || !Number.isFinite(oct)) return 0;
    const midi = (oct + 1) * 12 + semi;
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  private tickMusic(track: MusicTrack, step: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;

    if (track === 'menu') {
      // Warm Arena Lobby Theme (Am -> F -> C -> G)
      const s = step % 64;
      const bar = Math.floor(s / 16);
      const b = s % 16;
      const leads: string[][] = [
        ['A4', '.', 'C5', '.', 'E5', '.', 'A5', '.', 'G5', '.', 'E5', '.', 'C5', '.', 'E5', '.'],
        ['F4', '.', 'A4', '.', 'C5', '.', 'F5', '.', 'E5', '.', 'C5', '.', 'A4', '.', 'C5', '.'],
        ['C5', '.', 'E5', '.', 'G5', '.', 'E5', '.', 'C5', '.', 'D5', '.', 'E5', '.', 'G5', '.'],
        ['G4', '.', 'B4', '.', 'D5', '.', 'B4', '.', 'D5', '.', 'F5', '.', 'E5', '.', 'D5', '.'],
      ];
      const pads = [
        ['A3', 'C4', 'E4', 'A4'],
        ['F3', 'A3', 'C4', 'F4'],
        ['C3', 'G3', 'C4', 'E4'],
        ['G3', 'B3', 'D4', 'G4'],
      ];
      const roots = ['A2', 'F2', 'C2', 'G2'];

      const lead = leads[bar][b];
      if (lead !== '.') {
        this.playChipTone(this.noteFreq(lead), 'triangle', 0.13, 0.22, now);
      }
      if (b % 2 === 0) {
        this.playChipTone(this.noteFreq(pads[bar][b % 4]), 'sine', 0.065, 0.16, now);
      }
      if (b === 0 || b === 6 || b === 8 || b === 12) {
        this.playChipTone(this.noteFreq(roots[bar]), 'triangle', 0.14, 0.19, now);
      }
      if (b === 0 || b === 8) this.playDrumKick(now, 0.2);
      if (b === 4 || b === 12) this.playChipSnare(now, 0.045);
      return;
    }

    if (track === 'shop') {
      // Chill Boutique Groove (Dm7 -> G7 -> Cmaj7 -> A7)
      const s = step % 64;
      const bar = Math.floor(s / 16);
      const b = s % 16;
      const leads: string[][] = [
        ['D5', '.', '.', 'F5', '.', 'A5', '.', '.', 'G5', '.', 'F5', '.', 'E5', '.', 'D5', '.'],
        ['B4', '.', '.', 'D5', '.', 'G5', '.', '.', 'F5', '.', 'E5', '.', 'D5', '.', 'B4', '.'],
        ['C5', '.', '.', 'E5', '.', 'G5', '.', '.', 'B5', '.', 'G5', '.', 'E5', '.', 'C5', '.'],
        ['C#5', '.', '.', 'E5', '.', 'G5', '.', '.', 'A5', '.', 'G5', '.', 'E5', '.', 'C#5', '.'],
      ];
      const roots = ['D2', 'G2', 'C2', 'A2'];
      const lead = leads[bar][b];
      if (lead !== '.') {
        this.playChipTone(this.noteFreq(lead), 'sine', 0.12, 0.2, now);
      }
      if (b === 0 || b === 6 || b === 10) {
        this.playChipTone(this.noteFreq(roots[bar]), 'triangle', 0.14, 0.18, now);
      }
      if (b % 4 === 2) this.playHiHat(now, 0.018);
      return;
    }

    if (track === 'boss') {
      // Intense Raid Boss Anthem (E Phrygian Dark Synth)
      const s = step % 64;
      const bar = Math.floor(s / 16);
      const b = s % 16;
      const leads: string[][] = [
        ['E5', '.', 'F5', 'E5', 'B4', '.', 'E5', 'G5', 'F5', 'E5', 'D5', 'E5', 'C5', 'B4', 'A4', '.'],
        ['E5', 'F5', 'G5', 'A5', 'G5', 'F5', 'E5', '.', 'D5', 'E5', 'F5', 'G5', 'F5', 'E5', 'D5', 'C5'],
        ['B4', '.', 'D5', 'F5', 'E5', '.', 'G#5', 'A5', 'B5', '.', 'A5', 'G5', 'F5', 'E5', 'D5', '.'],
        ['E5', 'E5', 'B5', 'E5', 'A5', 'E5', 'G5', 'E5', 'F5', 'E5', 'D5', 'C5', 'B4', 'A4', 'G#4', '.'],
      ];
      const roots = ['E2', 'C2', 'D2', 'B1'];
      const lead = leads[bar][b];
      if (lead !== '.') {
        this.playChipTone(this.noteFreq(lead), 'sawtooth', 0.11, 0.095, now);
      }
      const rootF = this.noteFreq(roots[bar]);
      if (rootF > 0) {
        this.playChipTone(b % 2 === 1 ? rootF * 2 : rootF, 'triangle', 0.19, 0.095, now);
      }
      if (b % 4 === 0 || b === 14) this.playDrumKick(now, 0.34);
      if (b === 4 || b === 12) this.playChipSnare(now, 0.13);
      if (b % 2 === 1) this.playHiHat(now, 0.04);
      return;
    }

    // Standard Battle Theme: Dynamic Fighting Arcade Synth
    const totalSteps = 128;
    const s = step % totalSteps;
    const bar = Math.floor(s / 16);
    const beatStep = s % 16;

    const melodyBars: string[][] = [
      ['F#5', '.', 'C#5', 'D5', 'C#5', '.', 'A4', '.', 'F#5', '.', 'E5', 'D5', 'C#5', '.', 'B4', 'A4'],
      ['G#4', '.', 'C#5', 'B4', 'A4', '.', 'G#4', '.', 'F#4', 'G#4', 'A4', 'B4', 'C#5', '.', 'G#4', '.'],
      ['A4', '.', 'C#5', 'E5', 'F#5', '.', 'E5', 'C#5', 'A4', '.', 'B4', 'C#5', 'B4', 'A4', 'F#4', '.'],
      ['B4', '.', 'E5', 'D5', 'C#5', '.', 'B4', '.', 'C#5', 'E5', 'F#5', '.', 'E5', 'C#5', 'B4', '.'],
      ['F#5', 'F#5', 'E5', 'D5', 'C#5', '.', 'A4', 'B4', 'C#5', 'D5', 'C#5', 'B4', 'A4', '.', 'F#4', '.'],
      ['G#5', 'G#5', 'F#5', 'E#5', 'C#5', '.', 'G#4', 'A4', 'B4', 'C#5', 'B4', 'A4', 'G#4', '.', 'C#5', '.'],
      ['A5', 'A5', 'G#5', 'F#5', 'E5', '.', 'C#5', 'E5', 'F#5', 'E5', 'C#5', 'B4', 'A4', '.', 'F#4', 'A4'],
      ['D5', '.', 'E5', 'F#5', 'E5', '.', 'D5', 'C#5', 'B4', 'C#5', 'D5', 'E5', 'F#5', '.', 'G#5', '.'],
    ];

    const chordArps: string[][] = [
      ['D4', 'F#4', 'A4', 'C#5'],
      ['C#4', 'E#4', 'G#4', 'B4'],
      ['F#4', 'A4', 'C#5', 'E5'],
      ['E4', 'G#4', 'B4', 'C#5'],
      ['D4', 'F#4', 'A4', 'C#5'],
      ['C#4', 'E#4', 'G#4', 'B4'],
      ['F#4', 'A4', 'C#5', 'E5'],
      ['B3', 'D4', 'F#4', 'C#5'],
    ];

    const bassRoots = ['D2', 'C#2', 'F#2', 'E2', 'D2', 'C#2', 'F#2', 'B2'];
    const leadNote = melodyBars[bar][beatStep];
    const arpNote = chordArps[bar][beatStep % 4];
    const rootFreq = this.noteFreq(bassRoots[bar]);

    if (leadNote !== '.') {
      const f = this.noteFreq(leadNote);
      if (f > 0) {
        this.playChipTone(f, 'sawtooth', 0.11, 0.105, now);
      }
    }

    const arpFreq = this.noteFreq(arpNote);
    if (arpFreq > 0) {
      this.playChipTone(arpFreq, 'triangle', 0.055, 0.085, now);
    }

    if (rootFreq > 0 && beatStep % 2 === 0) {
      const bassFreq = beatStep % 4 === 2 ? rootFreq * 2 : rootFreq;
      this.playChipTone(bassFreq, 'triangle', 0.18, 0.11, now);
    }

    if (beatStep === 0 || beatStep === 6 || beatStep === 8 || beatStep === 14) {
      this.playDrumKick(now, 0.28);
    }
    if (beatStep === 4 || beatStep === 12) {
      this.playChipSnare(now, 0.11);
    } else if (beatStep % 2 === 1) {
      this.playHiHat(now, 0.032);
    }
  }

  private playChipTone(
    freq: number,
    type: OscillatorType,
    vol: number,
    dur: number,
    startTime: number
  ): void {
    if (!this.ctx || !this.musicGain || !Number.isFinite(freq) || freq <= 0) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(vol, startTime + 0.006);
    gain.gain.setValueAtTime(vol * 0.85, startTime + dur * 0.55);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private getNoiseBuffer(dur: number): AudioBuffer | null {
    if (!this.ctx) return null;
    const bufSize = Math.max(64, Math.floor(this.ctx.sampleRate * Math.max(0.02, dur)));
    const cacheKey = `${this.ctx.sampleRate}_${bufSize}`;
    let buffer = this.noiseBufferCache.get(cacheKey);
    if (!buffer) {
      buffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      if (this.noiseBufferCache.size > 16) {
        this.noiseBufferCache.clear();
      }
      this.noiseBufferCache.set(cacheKey, buffer);
    }
    return buffer;
  }

  private playDrumKick(startTime: number, vol = 0.3): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(155, startTime);
    osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.09);
    gain.gain.setValueAtTime(vol, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.1);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(startTime);
    osc.stop(startTime + 0.11);
  }

  private playChipSnare(startTime: number, vol = 0.11): void {
    if (!this.ctx || !this.musicGain) return;
    const buffer = this.getNoiseBuffer(0.09);
    if (!buffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2100;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.085);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start(startTime);
  }

  private playHiHat(startTime: number, vol = 0.035): void {
    if (!this.ctx || !this.musicGain) return;
    const buffer = this.getNoiseBuffer(0.035);
    if (!buffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.032);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start(startTime);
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
      | 'notify'
      | 'telegraph'
      | 'gacha_charge'
      | 'gacha_spin_tick'
      | 'gacha_reveal_common'
      | 'gacha_reveal_rare'
      | 'gacha_reveal_epic'
      | 'gacha_reveal_legendary'
      | 'gacha_snap_back'
      | 'gacha_row_lock'
      | 'gacha_refund'
      | `finisher:${string}`
      | `skill:${string}`
  ): void {
    if (typeof kind === 'string') {
      if (kind.startsWith('finisher:')) {
        this.playFinisherSfx(kind.slice('finisher:'.length));
        return;
      }
      if (kind.startsWith('skill:')) {
        const parts = kind.slice('skill:'.length).split(':');
        this.playSkillSfx(parts[0] || '', parts[1] || 'physical', parts[2] === '1');
        return;
      }
    }

    const ctx = this.ensureContext(true);
    if (!ctx || !this.sfxGain) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const lastMs = this.lastSfxAt.get(kind) ?? -999;
    if (kind !== 'victory' && kind !== 'defeat' && kind !== 'notify' && nowMs - lastMs < 25) {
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
        case 'notify':
          tone(880, 987.77, 0.075, 'sine', 0.28, 0);
          tone(1318.5, 1318.5, 0.14, 'triangle', 0.3, 0.075);
          break;
        case 'telegraph':
          tone(340, 720, 0.16, 'triangle', 0.3, 0);
          tone(540, 960, 0.18, 'sine', 0.24, 0.12);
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
        case 'gacha_charge':
          tone(330, 660, 0.2, 'sine', 0.22, 0);
          tone(494, 988, 0.24, 'triangle', 0.2, 0.08);
          noise(0.18, 0.14, 1800, 0.05);
          break;
        case 'gacha_spin_tick':
          tone(920, 1240, 0.03, 'triangle', 0.14, 0);
          break;
        case 'gacha_reveal_common':
          tone(523.25, 659.25, 0.12, 'triangle', 0.24, 0);
          tone(783.99, 783.99, 0.18, 'sine', 0.22, 0.08);
          break;
        case 'gacha_reveal_rare':
          tone(587.33, 587.33, 0.1, 'triangle', 0.25, 0);
          tone(739.99, 739.99, 0.12, 'triangle', 0.26, 0.08);
          tone(987.77, 1174.66, 0.24, 'sine', 0.28, 0.16);
          break;
        case 'gacha_reveal_epic':
          tone(440, 440, 0.1, 'sawtooth', 0.18, 0);
          tone(554.37, 554.37, 0.11, 'triangle', 0.26, 0.07);
          tone(659.25, 659.25, 0.13, 'triangle', 0.28, 0.14);
          tone(880, 1318.5, 0.32, 'sine', 0.3, 0.22);
          noise(0.16, 0.16, 2200, 0.18);
          break;
        case 'gacha_reveal_legendary':
          noise(0.28, 0.24, 1200, 0);
          tone(130.81, 65.41, 0.28, 'triangle', 0.4, 0);
          tone(523.25, 523.25, 0.12, 'triangle', 0.28, 0.04);
          tone(659.25, 659.25, 0.12, 'triangle', 0.28, 0.13);
          tone(783.99, 783.99, 0.14, 'triangle', 0.3, 0.22);
          tone(1046.5, 1046.5, 0.45, 'sine', 0.34, 0.32);
          tone(1318.5, 1567.98, 0.36, 'triangle', 0.26, 0.42);
          break;
        case 'gacha_snap_back':
          // Crisp mechanical "tạch!" latch + golden spring shimmer
          noise(0.06, 0.34, 2400, 0);
          tone(210, 75, 0.08, 'square', 0.38, 0);
          tone(880, 1760, 0.16, 'triangle', 0.32, 0.04);
          tone(1318.5, 1567.98, 0.22, 'sine', 0.28, 0.08);
          break;
        case 'gacha_row_lock':
          tone(660, 880, 0.065, 'triangle', 0.2, 0);
          tone(987.77, 1174.66, 0.08, 'sine', 0.18, 0.03);
          break;
        case 'gacha_refund':
          tone(1174.66, 1318.51, 0.07, 'sine', 0.22, 0);
          tone(1567.98, 1760, 0.14, 'sine', 0.24, 0.07);
          break;
      }
    } catch {
      // Ignore WebAudio scheduling errors when context is interrupted
    }
  }

  /** Synthesizes a distinct, multi-stage sound effect for each finisher / victory cosmetic. */
  public playFinisherSfx(finisherKind: string): void {
    const ctx = this.ensureContext(true);
    if (!ctx || !this.sfxGain) return;
    const key = `finisher:${finisherKind}`;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - (this.lastSfxAt.get(key) ?? -999) < 80) return;
    this.lastSfxAt.set(key, nowMs);

    try {
      const now = ctx.currentTime;
      const tone = (
        f1: number,
        f2: number,
        dur: number,
        type: OscillatorType = 'sine',
        vol = 0.28,
        delay = 0
      ) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(20, f1), now + delay);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + delay + dur);
        gain.gain.setValueAtTime(0.001, now + delay);
        gain.gain.linearRampToValueAtTime(Math.max(0.002, vol), now + delay + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
        osc.connect(gain);
        gain.connect(this.sfxGain!);
        osc.start(now + delay);
        osc.stop(now + delay + dur + 0.03);
      };

      const noise = (dur: number, vol = 0.22, freq = 1000, delay = 0, q = 1.0) => {
        const buf = this.getNoiseBuffer(dur);
        if (!buf) return;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = freq;
        filter.Q.value = q;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(Math.max(0.001, vol), now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain!);
        src.start(now + delay);
      };

      switch (finisherKind) {
        case 'gold_fireworks':
          // Launching whistle -> booming gold crackles -> sparkling shimmer bells
          tone(520, 1780, 0.34, 'sine', 0.2, 0);
          noise(0.28, 0.42, 420, 0.36, 0.8);
          tone(130, 36, 0.32, 'triangle', 0.42, 0.36);
          noise(0.18, 0.24, 3400, 0.46, 2.2);
          noise(0.16, 0.2, 4200, 0.62, 2.4);
          tone(1568, 2093, 0.22, 'sine', 0.16, 0.52);
          tone(2093, 2637, 0.24, 'triangle', 0.14, 0.68);
          break;
        case 'sakura_petals':
          // Silky spring wind gust -> pentatonic wind-chime cascade
          noise(0.65, 0.18, 1900, 0, 1.4);
          noise(0.5, 0.12, 3200, 0.18, 2.0);
          [587.33, 739.99, 880, 1174.66, 1318.5, 1760].forEach((hz, i) => {
            tone(hz, hz * 1.01, 0.38, 'sine', 0.16, 0.08 + i * 0.09);
          });
          break;
        case 'blue_lightning':
          // High-voltage plasma arc whip + cyan crystalline hum
          tone(2400, 420, 0.14, 'sawtooth', 0.28, 0);
          noise(0.16, 0.32, 3800, 0.02, 2.5);
          tone(1680, 260, 0.18, 'square', 0.22, 0.11);
          tone(220, 110, 0.34, 'triangle', 0.32, 0.14);
          tone(1320, 1980, 0.28, 'sine', 0.15, 0.22);
          break;
        case 'lightning_strike':
          // Deep thunderbolt crack from the sky + rolling rumble
          noise(0.12, 0.48, 2600, 0, 1.6);
          tone(1280, 120, 0.2, 'sawtooth', 0.36, 0);
          noise(0.75, 0.42, 190, 0.06, 0.7);
          tone(92, 28, 0.68, 'sawtooth', 0.44, 0.06);
          tone(640, 88, 0.16, 'square', 0.22, 0.22);
          break;
        case 'void_rift':
          // Reverse gravity vortex pull -> hollow sub-void implosion -> eerie fifth
          tone(680, 52, 0.56, 'sawtooth', 0.28, 0);
          noise(0.55, 0.24, 520, 0, 2.8);
          tone(185, 42, 0.62, 'sine', 0.42, 0.32);
          tone(146.83, 138.59, 0.72, 'triangle', 0.2, 0.42);
          tone(220, 207.65, 0.68, 'sine', 0.16, 0.46);
          break;
        case 'angelic_light':
          // Warm radiant heavenly harp + shimmering choral chord
          [261.63, 392.0, 493.88, 659.25, 783.99, 1046.5].forEach((hz, i) => {
            tone(hz, hz * 1.005, 0.85, i < 2 ? 'triangle' : 'sine', 0.14, i * 0.055);
          });
          noise(0.55, 0.09, 4600, 0.12, 2.0);
          tone(1567.98, 2093.0, 0.65, 'sine', 0.11, 0.32);
          break;
        case 'confetti_burst':
          // Crisp party popper cork pop + cheerful fanfare + fluttering sparkles
          tone(280, 760, 0.07, 'triangle', 0.34, 0);
          noise(0.09, 0.32, 2800, 0.04, 1.5);
          tone(523.25, 523.25, 0.14, 'square', 0.13, 0.09);
          tone(659.25, 659.25, 0.14, 'square', 0.13, 0.16);
          tone(783.99, 1046.5, 0.26, 'triangle', 0.2, 0.23);
          noise(0.22, 0.12, 5200, 0.18, 2.2);
          break;
        case 'butterflies':
          // Rapid fluttering wing trills + delicate ascending harp glissando
          [880, 1108.73, 1318.5, 1108.73, 1318.5, 1760, 1975.5, 2217.46].forEach((hz, i) => {
            tone(hz, hz * 1.03, 0.18, 'sine', 0.13, i * 0.065);
          });
          noise(0.32, 0.1, 3600, 0.05, 3.0);
          break;
        case 'magician_vanish':
          // Velvet smoke poof -> crisp card flick -> mysterious diminished music box
          noise(0.22, 0.32, 920, 0, 1.1);
          tone(260, 88, 0.14, 'triangle', 0.28, 0);
          noise(0.05, 0.28, 4400, 0.16, 2.5);
          [739.99, 880, 1046.5, 1479.98].forEach((hz, i) => {
            tone(hz, hz * 0.99, 0.28, 'triangle', 0.15, 0.2 + i * 0.07);
          });
          break;
        default:
          tone(440, 220, 0.2, 'triangle', 0.26, 0);
          break;
      }
    } catch {
      // Ignore WebAudio scheduling errors
    }
  }

  /** Synthesizes a guaranteed-unique sound signature for every character skill ID. */
  public playSkillSfx(skillId: string, element = 'physical', isRage = false): void {
    const ctx = this.ensureContext(true);
    if (!ctx || !this.sfxGain) return;
    const key = `skill:${skillId}`;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - (this.lastSfxAt.get(key) ?? -999) < 35) return;
    this.lastSfxAt.set(key, nowMs);

    // Explicit acoustic recipe per skill: [wave1, f1, f2, dur, wave2, ratio, noiseHz, noiseDur, bursts, gap]
    type SkillRecipe = [
      OscillatorType,
      number,
      number,
      number,
      OscillatorType,
      number,
      number,
      number,
      number,
      number,
    ];

    const RECIPES: Record<string, SkillRecipe> = {
      // 1. Doraemon
      dora_door: ['sine', 360, 1420, 0.16, 'triangle', 1.5, 2200, 0.09, 2, 0.08],
      dora_cannon: ['sawtooth', 165, 42, 0.26, 'square', 2.0, 520, 0.22, 1, 0],
      dora_cape: ['triangle', 520, 1180, 0.22, 'sine', 1.25, 3100, 0.14, 2, 0.06],
      // 2. Bảo C
      baoc_roll: ['triangle', 195, 92, 0.18, 'sawtooth', 1.33, 620, 0.14, 2, 0.07],
      baoc_slam: ['sawtooth', 132, 34, 0.28, 'triangle', 1.5, 290, 0.24, 1, 0],
      baoc_tank: ['square', 110, 56, 0.24, 'sawtooth', 1.25, 380, 0.26, 3, 0.09],
      // 3. Ninja
      ninja_dash: ['sine', 920, 290, 0.11, 'triangle', 1.7, 3600, 0.1, 1, 0],
      ninja_clones: ['triangle', 740, 1480, 0.1, 'sine', 1.5, 2800, 0.07, 3, 0.06],
      ninja_exec: ['sawtooth', 1180, 145, 0.19, 'square', 2.1, 4100, 0.14, 2, 0.07],
      // 4. Bò Chiến Binh
      bo_milk: ['sine', 420, 860, 0.22, 'triangle', 1.33, 1800, 0.11, 2, 0.08],
      bo_grass: ['triangle', 290, 580, 0.18, 'sine', 1.49, 1400, 0.16, 1, 0],
      bo_roar: ['sawtooth', 148, 62, 0.34, 'square', 1.18, 440, 0.3, 1, 0],
      // 5. Mahoraga
      maho_slash: ['sawtooth', 840, 190, 0.14, 'triangle', 1.62, 2950, 0.12, 1, 0],
      maho_copy: ['triangle', 494, 1318, 0.22, 'sine', 1.5, 2400, 0.1, 2, 0.08],
      maho_lms: ['sine', 330, 660, 0.3, 'triangle', 1.5, 3800, 0.18, 3, 0.09],
      // 6. Pyra
      pyra_meteor: ['sawtooth', 320, 58, 0.32, 'triangle', 1.4, 340, 0.32, 1, 0],
      pyra_pillar: ['sawtooth', 240, 620, 0.26, 'square', 1.25, 680, 0.24, 2, 0.07],
      pyra_nova: ['sawtooth', 190, 44, 0.38, 'sawtooth', 1.75, 480, 0.36, 2, 0.11],
      // 7. Glacius
      glac_lance: ['sine', 1520, 2640, 0.13, 'triangle', 1.25, 4800, 0.08, 1, 0],
      glac_spikes: ['triangle', 1120, 2180, 0.1, 'sine', 1.6, 5200, 0.07, 3, 0.06],
      glac_blizzard: ['sine', 960, 1740, 0.26, 'triangle', 1.5, 3900, 0.34, 2, 0.11],
      // 8. Volt
      volt_bolt: ['sawtooth', 1420, 280, 0.11, 'square', 1.85, 3400, 0.09, 2, 0.04],
      volt_blink: ['square', 680, 2150, 0.1, 'sine', 1.5, 4200, 0.07, 1, 0],
      volt_cage: ['sawtooth', 880, 210, 0.2, 'square', 1.33, 2900, 0.18, 3, 0.06],
      // 9. Seraphina
      sera_orb: ['sine', 659, 1318, 0.2, 'triangle', 1.25, 4400, 0.08, 1, 0],
      sera_sanctuary: ['sine', 523, 784, 0.32, 'sine', 1.5, 3600, 0.16, 2, 0.09],
      sera_judgment: ['triangle', 440, 1760, 0.3, 'sine', 1.5, 4800, 0.22, 3, 0.08],
      // 10. Graviton
      grav_hole: ['sine', 440, 48, 0.38, 'sawtooth', 0.75, 340, 0.32, 1, 0],
      grav_invert: ['triangle', 180, 760, 0.24, 'sine', 1.4, 920, 0.16, 1, 0],
      grav_field: ['sawtooth', 260, 72, 0.3, 'sine', 1.12, 460, 0.28, 2, 0.11],
      // 11. Boomer
      boom_toss: ['triangle', 480, 240, 0.14, 'sine', 1.35, 1600, 0.07, 1, 0],
      boom_mine: ['square', 920, 1280, 0.08, 'triangle', 1.5, 2200, 0.05, 2, 0.05],
      boom_barrage: ['sawtooth', 142, 34, 0.24, 'square', 1.6, 260, 0.26, 3, 0.09],
      // 12. Chronos
      chro_rewind: ['sine', 1320, 380, 0.24, 'triangle', 0.75, 2600, 0.12, 2, 0.07],
      chro_stop: ['triangle', 1046, 262, 0.42, 'sine', 1.41, 1800, 0.18, 1, 0],
      chro_rush: ['square', 587, 1468, 0.09, 'triangle', 1.5, 3400, 0.06, 4, 0.045],
      // 13. Kensei
      kens_iaijutsu: ['sawtooth', 1640, 220, 0.13, 'sine', 1.75, 4200, 0.11, 1, 0],
      kens_wave: ['sine', 520, 1180, 0.22, 'triangle', 1.33, 2100, 0.2, 2, 0.07],
      kens_parry: ['square', 1180, 880, 0.12, 'triangle', 1.5, 3800, 0.08, 2, 0.04],
      // 14. Chef Bún Bò
      chef_pan: ['square', 980, 340, 0.16, 'triangle', 2.4, 2900, 0.08, 1, 0],
      chef_pot: ['sawtooth', 290, 96, 0.25, 'sine', 1.6, 720, 0.24, 2, 0.08],
      chef_feast: ['triangle', 587, 1174, 0.22, 'sine', 1.25, 2400, 0.14, 3, 0.08],
      // 15. Steve
      steve_tnt_cart: ['sawtooth', 160, 40, 0.3, 'square', 1.2, 320, 0.28, 2, 0.07],
      steve_blocks: ['square', 320, 480, 0.08, 'triangle', 1.5, 1900, 0.06, 3, 0.05],
      steve_sword: ['square', 720, 220, 0.12, 'sawtooth', 1.5, 2600, 0.09, 1, 0],
      // 16. Gojo
      gojo_blue: ['sine', 780, 165, 0.28, 'triangle', 1.5, 1600, 0.2, 1, 0],
      gojo_red: ['sawtooth', 210, 940, 0.26, 'square', 1.4, 1200, 0.22, 1, 0],
      gojo_purple: ['sawtooth', 360, 62, 0.42, 'sine', 1.85, 980, 0.36, 2, 0.12],
      // 17. Sukuna
      sukuna_rush: ['sawtooth', 1020, 180, 0.11, 'square', 1.9, 3600, 0.09, 3, 0.055],
      sukuna_black_flash: ['sawtooth', 180, 32, 0.3, 'square', 2.6, 1100, 0.24, 1, 0],
      sukuna_counter: ['triangle', 640, 130, 0.18, 'sawtooth', 1.33, 2700, 0.14, 1, 0],
      // 18. Megumi
      megumi_rabbits: ['triangle', 660, 1120, 0.07, 'sine', 1.5, 2300, 0.05, 4, 0.045],
      megumi_toad: ['triangle', 190, 420, 0.18, 'sine', 0.85, 980, 0.14, 1, 0],
      megumi_nue: ['sawtooth', 1240, 310, 0.18, 'triangle', 1.7, 3200, 0.14, 2, 0.07],
      // 19. Xí Béo
      xi_crush: ['sawtooth', 112, 30, 0.34, 'triangle', 1.25, 240, 0.28, 1, 0],
      xi_fart: ['sawtooth', 140, 58, 0.28, 'square', 1.08, 360, 0.3, 2, 0.06],
      xi_food: ['sine', 392, 659, 0.18, 'triangle', 1.5, 1600, 0.1, 2, 0.08],
      // 20. Goat
      goat_kids: ['triangle', 494, 784, 0.11, 'square', 1.25, 2100, 0.07, 3, 0.06],
      goat_graze: ['sine', 554, 880, 0.22, 'triangle', 1.33, 1800, 0.1, 2, 0.09],
      goat_ram: ['sawtooth', 220, 66, 0.22, 'square', 1.4, 540, 0.18, 1, 0],
      // 21. Banana Guy
      banana_shot: ['triangle', 620, 980, 0.12, 'sine', 1.5, 1800, 0.06, 1, 0],
      banana_roll: ['sine', 440, 260, 0.14, 'triangle', 1.6, 1400, 0.12, 2, 0.065],
      banana_green: ['sine', 740, 1480, 0.24, 'triangle', 1.25, 3200, 0.12, 2, 0.08],
      // 22. Bình Tú Bì
      binh_leap_wave: ['triangle', 320, 108, 0.22, 'sawtooth', 1.5, 860, 0.18, 1, 0],
      binh_red_laser: ['sawtooth', 1320, 540, 0.28, 'square', 1.5, 2900, 0.24, 1, 0],
      binh_ambush_stun: ['sine', 280, 1180, 0.18, 'square', 1.8, 3600, 0.12, 2, 0.06],
      // 23. Chou
      chou_moon_slash: ['sine', 1280, 320, 0.15, 'sawtooth', 1.62, 3400, 0.12, 1, 0],
      chou_infinite_moons: ['triangle', 880, 1760, 0.14, 'sine', 1.5, 4200, 0.1, 3, 0.06],
      chou_ten_thousand_moons: ['sawtooth', 980, 220, 0.24, 'sine', 1.75, 4600, 0.2, 4, 0.05],
      // 24. Goku
      goku_back_punch: ['sawtooth', 240, 62, 0.18, 'triangle', 1.5, 760, 0.14, 1, 0],
      goku_kamehameha: ['sawtooth', 260, 1180, 0.36, 'sine', 2.0, 1800, 0.34, 2, 0.1],
      goku_triple_combo: ['square', 340, 95, 0.12, 'sawtooth', 1.45, 980, 0.09, 3, 0.06],
      // 25. Ryu
      ryu_granite_blast: ['sawtooth', 285, 84, 0.26, 'square', 1.6, 820, 0.24, 1, 0],
      ryu_unsatisfied: ['sawtooth', 940, 112, 0.24, 'square', 1.8, 2800, 0.18, 3, 0.07],
      ryu_appetizer: ['triangle', 680, 195, 0.15, 'sawtooth', 1.5, 1900, 0.11, 3, 0.06],
      // 26. Hakari
      hakari_shutter_doors: ['square', 220, 92, 0.16, 'triangle', 1.35, 1150, 0.14, 2, 0.06],
      hakari_steel_ball: ['triangle', 1080, 420, 0.11, 'sine', 1.75, 3200, 0.08, 1, 0],
      hakari_shutter_pachinko: ['square', 460, 110, 0.18, 'sawtooth', 1.5, 1900, 0.14, 2, 0.055],
      hakari_compressed_punch: ['sawtooth', 260, 58, 0.28, 'square', 1.8, 1400, 0.22, 1, 0],
      hakari_heavy_kick: ['sawtooth', 310, 48, 0.3, 'triangle', 1.6, 980, 0.26, 2, 0.08],
    };

    // Deterministic hash fallback if a future skill ID is added without a hand-crafted entry
    let hash = 2166136261;
    for (let i = 0; i < skillId.length; i++) {
      hash ^= skillId.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const hAbs = Math.abs(hash);
    const waves: OscillatorType[] = ['sine', 'triangle', 'sawtooth', 'square'];

    const recipe: SkillRecipe = RECIPES[skillId] ?? [
      waves[hAbs % 4],
      180 + (hAbs % 900),
      90 + ((hAbs >> 4) % 1400),
      0.14 + ((hAbs >> 8) % 18) * 0.01,
      waves[(hAbs >> 2) % 4],
      1.15 + ((hAbs >> 6) % 10) * 0.1,
      400 + ((hAbs >> 10) % 3600),
      0.1 + ((hAbs >> 12) % 16) * 0.01,
      1 + ((hAbs >> 14) % 3),
      0.06,
    ];

    try {
      const [wave1, f1, f2, dur, wave2, ratio, noiseHz, noiseDur, bursts, gap] = recipe;
      const now = ctx.currentTime;
      const pitchShift = isRage ? 1.09 : 1.0;

      // Subtle per-ID micro-detune guarantees zero identical waveforms even for close variants
      const detuneFactor = 0.96 + (hAbs % 9) * 0.01;

      for (let b = 0; b < bursts; b++) {
        const delay = b * gap;
        const stepPitch = 1 + b * 0.07;

        const osc1 = ctx.createOscillator();
        const g1 = ctx.createGain();
        osc1.type = wave1;
        osc1.frequency.setValueAtTime(Math.max(24, f1 * detuneFactor * pitchShift * stepPitch), now + delay);
        osc1.frequency.exponentialRampToValueAtTime(
          Math.max(24, f2 * detuneFactor * pitchShift * stepPitch),
          now + delay + dur
        );
        g1.gain.setValueAtTime(0.001, now + delay);
        g1.gain.linearRampToValueAtTime(isRage ? 0.28 : 0.24, now + delay + 0.01);
        g1.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
        osc1.connect(g1);
        g1.connect(this.sfxGain!);
        osc1.start(now + delay);
        osc1.stop(now + delay + dur + 0.025);

        const osc2 = ctx.createOscillator();
        const g2 = ctx.createGain();
        osc2.type = wave2;
        osc2.frequency.setValueAtTime(
          Math.max(24, f1 * ratio * detuneFactor * pitchShift * stepPitch),
          now + delay
        );
        osc2.frequency.exponentialRampToValueAtTime(
          Math.max(24, f2 * ratio * detuneFactor * pitchShift * stepPitch),
          now + delay + dur * 0.85
        );
        g2.gain.setValueAtTime(0.001, now + delay);
        g2.gain.linearRampToValueAtTime(0.11, now + delay + 0.012);
        g2.gain.exponentialRampToValueAtTime(0.001, now + delay + dur * 0.88);
        osc2.connect(g2);
        g2.connect(this.sfxGain!);
        osc2.start(now + delay);
        osc2.stop(now + delay + dur + 0.02);
      }

      const buf = this.getNoiseBuffer(noiseDur);
      if (buf) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = Math.max(180, noiseHz * (element === 'ice' ? 1.15 : 1.0));
        filter.Q.value = element === 'electric' || element === 'chaos' ? 2.2 : 1.1;
        const gn = ctx.createGain();
        gn.gain.setValueAtTime(isRage ? 0.2 : 0.15, now);
        gn.gain.exponentialRampToValueAtTime(0.001, now + noiseDur);
        src.connect(filter);
        filter.connect(gn);
        gn.connect(this.sfxGain!);
        src.start(now);
      }
    } catch {
      // Ignore WebAudio scheduling errors
    }
  }
}

export const soundEngine = new SoundEngine();
