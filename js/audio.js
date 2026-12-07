// 骰子地牢 (Dice Delve) — Web Audio API 程序化音效合成器（零外链、支持静音）

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  setMuted(flag) {
    this.muted = !!flag;
  }

  isMuted() {
    return this.muted;
  }

  ensureContext() {
    if (this.muted) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, duration, type = 'triangle', gainVal = 0.14, delay = 0, endFreq = null) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSelect() {
    this.tone(520, 0.06, 'sine', 0.1, 0, 660);
  }

  playPlace(linkCount = 0) {
    // 石板嵌入低音落位声
    this.tone(190, 0.09, 'triangle', 0.16, 0, 125);
    // 若触发邻接连携，叠加清脆上扬和弦
    if (linkCount > 0) {
      const base = 440 + Math.min(linkCount, 5) * 65;
      this.tone(base, 0.16, 'sine', 0.13, 0.03, base * 1.25);
      this.tone(base * 1.5, 0.2, 'triangle', 0.1, 0.07);
    }
  }

  playUnplace() {
    this.tone(360, 0.07, 'sine', 0.09, 0, 240);
  }

  playReroll() {
    const notes = [320, 420, 360, 510];
    notes.forEach((f, idx) => {
      this.tone(f, 0.045, 'square', 0.06, idx * 0.042, f * 0.8);
    });
  }

  playAttack(linkCount = 0) {
    this.tone(160, 0.16, 'sawtooth', 0.14, 0, 55);
    if (linkCount > 0) {
      const chord = [523.25, 659.25, 783.99, 1046.5];
      const count = Math.min(chord.length, 1 + linkCount);
      for (let i = 0; i < count; i++) {
        this.tone(chord[i], 0.22, 'triangle', 0.11, i * 0.045);
      }
    }
  }

  playShield() {
    this.tone(440, 0.14, 'sine', 0.1, 0, 620);
  }

  playHeal() {
    this.tone(523, 0.12, 'sine', 0.09, 0);
    this.tone(659, 0.16, 'sine', 0.09, 0.08);
  }

  playEnemyHit(blockedOnly = false) {
    if (blockedOnly) {
      this.tone(620, 0.12, 'triangle', 0.11, 0, 460);
    } else {
      this.tone(130, 0.18, 'sawtooth', 0.16, 0, 48);
    }
  }

  playReward() {
    [523.25, 659.25, 783.99].forEach((f, i) => {
      this.tone(f, 0.16, 'triangle', 0.11, i * 0.06);
    });
  }

  playVictory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.26, 'triangle', 0.13, i * 0.09);
    });
  }

  playDefeat() {
    [349.23, 311.13, 261.63, 196.0].forEach((f, i) => {
      this.tone(f, 0.26, 'sawtooth', 0.1, i * 0.11);
    });
  }
}

export const sound = new SoundEngine();
