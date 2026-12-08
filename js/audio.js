// 骰子地牢 (Dice Delve) — 真实 CC0 本地音频播放引擎（OGG/WAV，零外链、支持静音与音高阶梯）

const SOUND_FILES = {
  select: './assets/audio/select.ogg',
  place: './assets/audio/place.ogg',
  synergy: './assets/audio/synergy.ogg',
  unplace: './assets/audio/unplace.ogg',
  reroll: './assets/audio/reroll.ogg',
  attack: './assets/audio/attack.ogg',
  attackCrit: './assets/audio/attack-crit.ogg',
  shield: './assets/audio/shield.ogg',
  heal: './assets/audio/heal.ogg',
  enemyHit: './assets/audio/enemy-hit.wav',
  enemyBlock: './assets/audio/enemy-block.ogg',
  reward: './assets/audio/reward.ogg',
  victory: './assets/audio/victory.wav',
  defeat: './assets/audio/defeat.ogg',
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.buffers = new Map();
    this.rawCache = new Map();
    this.loading = false;
    this.pool = new Map();
    this.preloadRaw();
  }

  preloadRaw() {
    if (this.loading) return;
    this.loading = true;
    for (const [key, url] of Object.entries(SOUND_FILES)) {
      // 轻量级 HTMLAudioElement 预载池，兼容无 AudioContext 场景
      try {
        const audio = new Audio();
        audio.preload = 'auto';
        audio.src = url;
        this.pool.set(key, audio);
      } catch {
        // 静默降级
      }
      // 同步缓存 ArrayBuffer 供 Web Audio 低延迟解码复用
      if (typeof fetch === 'function') {
        fetch(url)
          .then((res) => (res.ok ? res.arrayBuffer() : null))
          .then((buf) => {
            if (buf) this.rawCache.set(key, buf);
          })
          .catch(() => {});
      }
    }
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

  async decodeKey(ctx, key) {
    if (this.buffers.has(key)) return this.buffers.get(key);
    const raw = this.rawCache.get(key);
    if (!raw) return null;
    try {
      const cloned = raw.slice(0);
      const decoded = await ctx.decodeAudioData(cloned);
      this.buffers.set(key, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  playBuffer(key, { volume = 0.55, rate = 1.0, delay = 0 } = {}) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (ctx && this.buffers.has(key)) {
      this.scheduleSource(ctx, this.buffers.get(key), volume, rate, delay);
      return;
    }
    if (ctx && this.rawCache.has(key)) {
      this.decodeKey(ctx, key).then((buf) => {
        if (buf && !this.muted) {
          this.scheduleSource(ctx, buf, volume, rate, delay);
        }
      });
      return;
    }
    // 兜底使用本地 HTMLAudioElement
    const base = this.pool.get(key);
    if (!base) return;
    try {
      const inst = base.cloneNode(true);
      inst.volume = Math.max(0, Math.min(1, volume));
      inst.playbackRate = rate;
      if (delay > 0) {
        window.setTimeout(() => {
          if (!this.muted) inst.play().catch(() => {});
        }, Math.round(delay * 1000));
      } else {
        inst.play().catch(() => {});
      }
    } catch {
      // 自动播放策略受限时静默忽略
    }
  }

  scheduleSource(ctx, buffer, volume, rate, delay) {
    try {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = buffer;
      src.playbackRate.value = Math.max(0.6, Math.min(1.6, rate));
      gain.gain.value = Math.max(0, Math.min(1, volume));
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(ctx.currentTime + Math.max(0, delay));
    } catch {
      // 忽略 AudioContext 状态切换时的偶发异常
    }
  }

  playSelect() {
    this.playBuffer('select', { volume: 0.42, rate: 1.04 });
  }

  playPlace(linkCount = 0) {
    this.playBuffer('place', { volume: 0.58, rate: 1.0 });
    if (linkCount > 0) {
      const pitch = 1.0 + Math.min(linkCount, 5) * 0.08;
      this.playBuffer('synergy', { volume: 0.52, rate: pitch, delay: 0.05 });
    }
  }

  playUnplace() {
    this.playBuffer('unplace', { volume: 0.4, rate: 0.96 });
  }

  playReroll() {
    this.playBuffer('reroll', { volume: 0.56, rate: 1.08 });
  }

  playAttack(linkCount = 0) {
    this.playBuffer('attack', { volume: 0.62, rate: 1.0 });
    if (linkCount > 0) {
      this.playBuffer('attackCrit', { volume: 0.6, rate: 1.02 + Math.min(linkCount, 4) * 0.05, delay: 0.06 });
      this.playBuffer('synergy', { volume: 0.46, rate: 1.15 + Math.min(linkCount, 4) * 0.05, delay: 0.1 });
    }
  }

  playShield() {
    this.playBuffer('shield', { volume: 0.52, rate: 1.0 });
  }

  playHeal() {
    this.playBuffer('heal', { volume: 0.48, rate: 1.05 });
  }

  playEnemyHit(blockedOnly = false) {
    if (blockedOnly) {
      this.playBuffer('enemyBlock', { volume: 0.56, rate: 1.05 });
    } else {
      this.playBuffer('enemyHit', { volume: 0.52, rate: 0.96 });
    }
  }

  playReward() {
    this.playBuffer('reward', { volume: 0.56, rate: 1.0 });
  }

  playVictory() {
    this.playBuffer('victory', { volume: 0.58, rate: 1.0 });
  }

  playDefeat() {
    this.playBuffer('defeat', { volume: 0.56, rate: 0.92 });
  }
}

export const sound = new SoundEngine();
