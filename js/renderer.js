// 骰子地牢 (Dice Delve) — Canvas 2D 战斗舞台与动效渲染器
import { FLOORS } from './data.js';

export class ArenaRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.images = new Map();
    this.particles = [];
    this.floaters = [];
    this.time = 0;
    this.shake = 0;
    this.heroRecoil = 0;
    this.heroLunge = 0;
    this.enemyRecoil = 0;
    this.enemyLunge = 0;
    this.heroHitFlash = 0;
    this.enemyHitFlash = 0;
    this.width = 640;
    this.height = 180;

    this.preloadDefaults();
  }

  preloadDefaults() {
    this.loadImage('./assets/sprite-hero.png');
    for (const fl of FLOORS) {
      this.loadImage(fl.bg);
      for (const e of fl.enemies) {
        this.loadImage(e.sprite);
      }
    }
  }

  loadImage(src) {
    if (this.images.has(src)) return this.images.get(src);
    const img = new Image();
    img.src = src;
    this.images.set(src, img);
    return img;
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect.width));
    const h = Math.max(120, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
    }
    this.width = w;
    this.height = h;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  triggerHeroAttack(damage, linkCount) {
    this.heroLunge = 1;
    if (damage > 0) {
      this.enemyRecoil = 1;
      this.enemyHitFlash = 1;
      this.shake = Math.min(10, 3 + linkCount * 2);
      this.spawnBurst(this.width * 0.74, this.height * 0.54, '#f97316', 14 + linkCount * 4);
      this.addFloater(this.width * 0.74, this.height * 0.34, `-${damage}`, '#fb923c', linkCount > 0 ? 22 : 18);
    }
    if (linkCount > 0) {
      this.spawnBurst(this.width * 0.5, this.height * 0.48, '#fbbf24', 12 + linkCount * 4);
      this.addFloater(this.width * 0.5, this.height * 0.24, `连携 ×${linkCount}!`, '#fde047', 16);
    }
  }

  triggerHeroShield(amount) {
    if (amount <= 0) return;
    this.spawnBurst(this.width * 0.25, this.height * 0.56, '#38bdf8', 10);
    this.addFloater(this.width * 0.25, this.height * 0.32, `🛡+${amount}`, '#7dd3fc', 16);
  }

  triggerHeroHeal(amount) {
    if (amount <= 0) return;
    this.spawnBurst(this.width * 0.25, this.height * 0.52, '#34d399', 10);
    this.addFloater(this.width * 0.25, this.height * 0.22, `♥+${amount}`, '#6ee7b7', 16);
  }

  triggerPoisonTick(amount) {
    if (amount <= 0) return;
    this.spawnBurst(this.width * 0.74, this.height * 0.52, '#4ade80', 10);
    this.addFloater(this.width * 0.78, this.height * 0.44, `☠-${amount}`, '#86efac', 15);
  }

  triggerEnemyAttack(hpDmg, blocked) {
    this.enemyLunge = 1;
    this.heroRecoil = 1;
    if (hpDmg > 0) {
      this.heroHitFlash = 1;
      this.shake = Math.max(this.shake, 6);
      this.spawnBurst(this.width * 0.25, this.height * 0.56, '#ef4444', 14);
      this.addFloater(this.width * 0.25, this.height * 0.34, `-${hpDmg}`, '#f87171', 20);
    } else if (blocked > 0) {
      this.spawnBurst(this.width * 0.25, this.height * 0.56, '#38bdf8', 10);
      this.addFloater(this.width * 0.25, this.height * 0.34, `格挡 ${blocked}`, '#7dd3fc', 15);
    }
  }

  spawnBurst(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = 45 + Math.random() * 115;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        size: 2.5 + Math.random() * 3.5,
        color,
      });
    }
  }

  addFloater(x, y, text, color, size = 18) {
    this.floaters.push({
      x,
      y,
      vy: -36,
      life: 0.95,
      maxLife: 0.95,
      text,
      color,
      size,
    });
  }

  resetFx() {
    this.particles.length = 0;
    this.floaters.length = 0;
    this.shake = 0;
    this.heroRecoil = 0;
    this.heroLunge = 0;
    this.enemyRecoil = 0;
    this.enemyLunge = 0;
    this.heroHitFlash = 0;
    this.enemyHitFlash = 0;
  }

  update(dt) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 26);
    this.heroLunge = Math.max(0, this.heroLunge - dt * 5);
    this.heroRecoil = Math.max(0, this.heroRecoil - dt * 4.5);
    this.enemyLunge = Math.max(0, this.enemyLunge - dt * 5);
    this.enemyRecoil = Math.max(0, this.enemyRecoil - dt * 4.5);
    this.heroHitFlash = Math.max(0, this.heroHitFlash - dt * 4);
    this.enemyHitFlash = Math.max(0, this.enemyHitFlash - dt * 4);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.y += f.vy * dt;
      f.life -= dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }
  }

  render(state, preview) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();
    if (this.shake > 0.2) {
      const sx = (Math.random() - 0.5) * this.shake;
      const sy = (Math.random() - 0.5) * this.shake;
      ctx.translate(sx, sy);
    }

    // 1. Background image
    const floorDef = FLOORS[(state.floor || 1) - 1] || FLOORS[0];
    const bgImg = this.images.get(floorDef.bg);
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      ctx.drawImage(bgImg, 0, 0, w, h);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#131d2b');
      grad.addColorStop(1, '#0b101b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle ambient floating embers
    ctx.fillStyle = floorDef.accent;
    for (let i = 0; i < 10; i++) {
      const px = ((i * 83 + this.time * 16) % (w + 20)) - 10;
      const py = h - 18 - ((i * 37 + this.time * (14 + (i % 4) * 5)) % (h - 24));
      const alpha = 0.22 + 0.22 * Math.sin(this.time * 3 + i);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(px, py, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 2. Hero & Enemy sprites
    const spriteSize = Math.min(82, h * 0.50);
    const baseY = h * 0.49;
    const heroX = w * 0.23 + this.heroLunge * 26 - this.heroRecoil * 14;
    const heroY = baseY + Math.sin(this.time * 3.1) * 2.5;
    const enemyX = w * 0.75 - this.enemyLunge * 26 + this.enemyRecoil * 14;
    const enemyY = baseY + Math.sin(this.time * 2.6 + 1.2) * 3;

    // Draw Hero
    this.drawFighter(
      './assets/sprite-hero.png',
      heroX,
      heroY,
      spriteSize,
      this.heroHitFlash,
      state.hero.shield > 0 ? '#38bdf8' : null
    );

    // Hero HP & Shield bar
    this.drawBar(
      heroX - 48,
      h - 26,
      96,
      10,
      state.hero.hp,
      state.hero.maxHp,
      '#22c55e',
      `♥ ${state.hero.hp}/${state.hero.maxHp}${state.hero.shield > 0 ? ` 🛡${state.hero.shield}` : ''}`
    );

    // Draw Enemy
    if (state.enemy) {
      const enemy = state.enemy;
      const scale = enemy.isBoss ? 1.15 : enemy.isElite ? 1.06 : 1;
      this.drawFighter(
        enemy.sprite,
        enemyX,
        enemyY,
        spriteSize * scale,
        this.enemyHitFlash,
        enemy.shield > 0 ? '#94a3b8' : null
      );

      // Enemy Intent badge above enemy
      this.drawIntentBadge(enemyX, Math.max(18, enemyY - spriteSize * scale * 0.55 - 12), enemy);

      // Enemy Name & HP Bar (with live damage preview)
      const previewDmg = preview ? preview.totalDamage : 0;
      const hpAfterShield = Math.max(0, previewDmg - enemy.shield);
      const predictedHp = Math.max(0, enemy.hp - hpAfterShield);
      const statusText = [
        `♥ ${enemy.hp}/${enemy.maxHp}`,
        enemy.shield > 0 ? `🛡${enemy.shield}` : '',
        enemy.poison > 0 ? `☠${enemy.poison}` : '',
        enemy.weak > 0 ? `❄-${enemy.weak}` : '',
      ].filter(Boolean).join(' ');

      this.drawBar(
        enemyX - 54,
        h - 26,
        108,
        10,
        enemy.hp,
        enemy.maxHp,
        '#ef4444',
        statusText,
        predictedHp
      );

      // Enemy name tag with dark outline for clarity
      ctx.font = 'bold 11px -apple-system, "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(9, 13, 22, 0.9)';
      ctx.strokeText(enemy.name, enemyX, h - 30);
      ctx.fillStyle = enemy.isBoss ? '#fde047' : enemy.isElite ? '#fb923c' : '#f1f5f9';
      ctx.fillText(enemy.name, enemyX, h - 30);
    }

    // Center VS / Synergy preview arc
    if (preview && preview.linkCount > 0) {
      ctx.save();
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 7);
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.35 + pulse * 0.45})`;
      ctx.lineWidth = 2 + preview.linkCount * 0.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(heroX + spriteSize * 0.4, heroY);
      ctx.quadraticCurveTo(w * 0.5, heroY - 28, enemyX - spriteSize * 0.4, enemyY);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Particles
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 4. Floating text
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.max(0, Math.min(1, (f.life / f.maxLife) * 1.4));
      ctx.font = `800 ${f.size}px -apple-system, "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(10, 14, 24, 0.85)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  drawFighter(src, x, y, size, hitFlash, auraColor) {
    const ctx = this.ctx;
    const img = this.images.get(src);

    if (auraColor) {
      ctx.save();
      ctx.strokeStyle = auraColor;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.55 + 0.25 * Math.sin(this.time * 5);
      ctx.beginPath();
      ctx.arc(x, y, size * 0.52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
    } else {
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(x, y, size * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }

    if (hitFlash > 0.05) {
      ctx.save();
      ctx.globalAlpha = hitFlash * 0.55;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, size * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawIntentBadge(x, y, enemy) {
    const ctx = this.ctx;
    const intent = enemy.intent;
    if (!intent) return;

    let label = intent.label;
    if (enemy.weak > 0 && intent.value > 0) {
      const reduced = intent.type === 'multi_attack'
        ? `${Math.max(1, intent.value - Math.ceil(enemy.weak / 2))}×${intent.hits}`
        : `${Math.max(1, intent.value - enemy.weak)}`;
      label = `⚔️ ${reduced} (已虚弱)`;
    } else {
      const icon = intent.type === 'defend' ? '🛡️' : '⚔️';
      label = `${icon} ${intent.label}`;
    }

    ctx.font = '600 11px -apple-system, "Microsoft YaHei", sans-serif';
    const tw = ctx.measureText(label).width;
    const bw = Math.min(this.width * 0.46, tw + 16);
    const bh = 22;
    const bx = Math.min(this.width - bw - 6, Math.max(6, x - bw / 2));
    const by = Math.max(6, y - bh / 2);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = intent.type === 'defend' ? '#38bdf8' : '#f87171';
    ctx.lineWidth = 1.5;
    this.roundRect(ctx, bx, by, bw, bh, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + bw / 2, by + bh / 2 + 0.5, bw - 8);
    ctx.textBaseline = 'alphabetic';
  }

  drawBar(x, y, w, h, val, max, color, label, previewVal = null) {
    const ctx = this.ctx;
    const clampedX = Math.max(6, Math.min(this.width - w - 6, x));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    this.roundRect(ctx, clampedX, y, w, h, 5);
    ctx.fill();

    const ratio = Math.max(0, Math.min(1, val / Math.max(1, max)));
    if (previewVal !== null && previewVal < val) {
      // Show damaged portion pulsing in bright amber
      ctx.fillStyle = 'rgba(251, 191, 36, 0.72)';
      this.roundRect(ctx, clampedX, y, w * ratio, h, 5);
      ctx.fill();
      const predRatio = Math.max(0, Math.min(1, previewVal / Math.max(1, max)));
      ctx.fillStyle = color;
      this.roundRect(ctx, clampedX, y, w * predRatio, h, 5);
      ctx.fill();
    } else {
      ctx.fillStyle = color;
      this.roundRect(ctx, clampedX, y, w * ratio, h, 5);
      ctx.fill();
    }

    ctx.font = '700 10px -apple-system, "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(label, clampedX + w / 2, y + h + 11);
  }

  roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
}
