// Procedural Web Audio API sound effects (zero external audio files needed)

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastStepAt = 0;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
  }

  playTone(freq, duration, type = 'sine', volume = 0.08, delay = 0, slideTo = null) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playFootstep() {
    const now = performance.now();
    if (now - this.lastStepAt < 250) return;
    this.lastStepAt = now;
    const pitch = 155 + Math.random() * 45;
    this.playTone(pitch, 0.055, 'triangle', 0.025, 0, pitch * 0.65);
  }

  playMicStart() {
    this.playTone(523.25, 0.09, 'sine', 0.07, 0);
    this.playTone(659.25, 0.12, 'sine', 0.07, 0.07);
  }

  playMicStop() {
    this.playTone(587.33, 0.08, 'sine', 0.06, 0);
    this.playTone(440, 0.1, 'sine', 0.05, 0.06);
  }

  playEmailDing() {
    // Cheerful two-note retro office mail chime
    this.playTone(880, 0.18, 'triangle', 0.1, 0);
    this.playTone(1174.66, 0.34, 'sine', 0.11, 0.13);
    this.playTone(1760, 0.28, 'sine', 0.05, 0.15);
  }

  playKudosFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.2, 'triangle', 0.075, idx * 0.08);
    });
  }

  playSlackerBoing() {
    // Goofy cartoon boing / shrug sound for Barnaby
    this.playTone(220, 0.26, 'sawtooth', 0.05, 0, 130);
    this.playTone(340, 0.18, 'sine', 0.06, 0.14, 185);
  }

  playSnore() {
    this.playTone(115, 0.35, 'triangle', 0.045, 0, 92);
    this.playTone(150, 0.22, 'sine', 0.035, 0.38, 190);
  }

  playPop() {
    this.playTone(460, 0.07, 'sine', 0.05, 0, 690);
  }
}

export const soundEngine = new SoundEngine();
