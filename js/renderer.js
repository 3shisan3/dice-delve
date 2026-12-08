// 骰子地牢 (Dice Delve) — Canvas 2D 战斗舞台、像素渲染、冲击动效与性能预算控制
import { FLOORS } from './data.js';

const MAX_PARTICLES = 64;
const MAX_FLOATERS = 16;

export class ArenaRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.images = new Map();
    this.particles = [];
    this.rings = [];
    this.slashes = [];
    this.floaters = [];
    this.time = 0;
    this.shake = 0;
    this.heroRecoil = 0;
    this.heroLunge = 0;
    this.enemyRecoil = 0;
    this.enemyLunge = 0;
    this.heroHitFlash = 0;
    this.enemyHitFlash = 0;
    this.damageVignette = 0;
    this.shieldFlash = 0;
    this.enemyTrailHp = null;
    this.transitionBanner = null;
    this.width = 640;
    this.height = 180;
    this.dpr = 1;
    this.needsResize = true;

    this.preloadDefaults();
    this.setupResizeObserver();
  }

  setupResizeObserver() {
    if (typeof ResizeObserver === 'function' && this.canvas.parentElement) {
      this.ro = new ResizeObserver(() => {
        this.needsResize = true;
      });
      this.ro.observe(this.canvas.parentElement);
    }
  }

  markResize() {
    this.needsResize = true;
  }

  preloadDefaults() {
    this.loadImage('./assets/sprite-hero.png');
    this.loadImage('./assets/icons/icon-dagger.png');
    this.loadImage('./assets/icons/icon-shield.png');
    this.loadImage('./assets/icons/icon-heart.png');
    this.loadImage('./assets/icons/icon-venom.png');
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

  resize(force = false) {
    if (!force && !this.needsResize) return;
    this.needsResize = false;
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect.width));
    const h = Math.max(116, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.floor(w * dpr);
    const ph = Math.floor(h * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }

  triggerTransition(title, sub = '', accent = '#fbbf24') {
    this.transitionBanner = {
      title,
      sub,
      accent,
      life: 1.25,
      maxLife: 1.25,
    };
    this.enemyTrailHp = null;
  }

  triggerHeroAttack(damage, linkCount) {
    this.heroLunge = 1;
    if (damage > 0) {
      this.enemyRecoil = 1;
      this.enemyHitFlash = 1;
      this.shake = Math.min(11, 3.5 + linkCount * 2.2);
      const ex = this.width * 0.74;
      const ey = this.height * 0.52;
      this.slashes.push({
        x: ex,
        y: ey,
        life: 0.28,
        maxLife: 0.28,
        color: linkCount > 0 ? '#fde047' : '#fb923c',
        big: linkCount > 0,
      });
      this.rings.push({
        x: ex,
        y: ey,
        r: 8,
        maxR: linkCount > 0 ? 52 : 36,
        life: 0.36,
        maxLife: 0.36,
        color: linkCount > 0 ? '#fbbf24' : '#f97316',
      });
      this.spawnBurst(ex, ey, '#f97316', Math.min(20, 10 + linkCount * 3));
      this.addFloater(ex, this.height * 0.30, `-${damage}`, linkCount > 0 ? '#fde047' : '#fb923c', linkCount > 0 ? 22 : 18);
    }
    if (linkCount > 0) {
      this.spawnBurst(this.width * 0.5, this.height * 0.46, '#fbbf24', Math.min(18, 8 + linkCount * 3));
      this.addFloater(this.width * 0.5, this.height * 0.22, `连携 ×${linkCount}!`, '#fde047', 16);
    }
  }

  triggerHeroShield(amount) {
    if (amount <= 0) return;
    this.shieldFlash = 1;
    const hx = this.width * 0.24;
    const hy = this.height * 0.54;
    this.rings.push({
      x: hx,
      y: hy,
      r: 10,
      maxR: 42,
      life: 0.38,
      maxLife: 0.38,
      color: '#38bdf8',
    });
    this.spawnBurst(hx, hy, '#38bdf8', 9);
    this.addFloater(hx, this.height * 0.30, `护盾 +${amount}`, '#7dd3fc', 15);
  }

  triggerHeroHeal(amount) {
    if (amount <= 0) return;
    const hx = this.width * 0.24;
    this.spawnBurst(hx, this.height * 0.50, '#34d399', 9);
    this.addFloater(hx, this.height * 0.20, `生命 +${amount}`, '#6ee7b7', 15);
  }

  triggerPoisonTick(amount) {
    if (amount <= 0) return;
    this.spawnBurst(this.width * 0.74, this.height * 0.50, '#4ade80', 8);
    this.addFloater(this.width * 0.78, this.height * 0.42, `毒伤 -${amount}`, '#86efac', 14);
  }

  triggerEnemyAttack(hpDmg, blocked) {
    this.enemyLunge = 1;
    this.heroRecoil = 1;
    const hx = this.width * 0.24;
    const hy = this.height * 0.54;
    if (hpDmg > 0) {
      this.heroHitFlash = 1;
      this.damageVignette = 1;
      this.shake = Math.max(this.shake, 7);
      this.slashes.push({
        x: hx,
        y: hy,
        life: 0.26,
        maxLife: 0.26,
        color: '#ef4444',
        big: false,
      });
      this.spawnBurst(hx, hy, '#ef4444', 12);
      this.addFloater(hx, this.height * 0.32, `-${hpDmg}`, '#f87171', 20);
    } else if (blocked > 0) {
      this.shieldFlash = 1;
      this.rings.push({
        x: hx,
        y: hy,
        r: 12,
        maxR: 44,
        life: 0.34,
        maxLife: 0.34,
        color: '#38bdf8',
      });
      this.spawnBurst(hx, hy, '#38bdf8', 9);
      this.addFloater(hx, this.height * 0.32, `格挡 ${blocked}`, '#7dd3fc', 15);
    }
  }

  triggerEnemyDefeat() {
    const ex = this.width * 0.74;
    const ey = this.height * 0.52;
    this.rings.push({
      x: ex,
      y: ey,
      r: 8,
      maxR: 64,
      life: 0.45,
      maxLife: 0.45,
      color: '#fde047',
    });
    this.spawnBurst(ex, ey, '#fbbf24', 18);
  }

  spawnBurst(x, y, color, count = 10) {
    const room = Math.max(0, MAX_PARTICLES - this.particles.length);
    const n = Math.min(count, room);
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / Math.max(1, n) + (Math.random() - 0.5) * 0.5;
      const spd = 42 + Math.random() * 108;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 22,
        life: 0.42 + Math.random() * 0.32,
        maxLife: 0.74,
        size: 2.5 + Math.random() * 3.0,
        color,
      });
    }
  }

  addFloater(x, y, text, color, size = 18) {
    if (this.floaters.length >= MAX_FLOATERS) {
      this.floaters.shift();
    }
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
    this.rings.length = 0;
    this.slashes.length = 0;
    this.floaters.length = 0;
    this.shake = 0;
    this.heroRecoil = 0;
    this.heroLunge = 0;
    this.enemyRecoil = 0;
    this.enemyLunge = 0;
    this.heroHitFlash = 0;
    this.enemyHitFlash = 0;
    this.damageVignette = 0;
    this.shieldFlash = 0;
    this.enemyTrailHp = null;
  }

  update(dt, state) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 28);
    this.heroLunge = Math.max(0, this.heroLunge - dt * 5.2);
    this.heroRecoil = Math.max(0, this.heroRecoil - dt * 4.8);
    this.enemyLunge = Math.max(0, this.enemyLunge - dt * 5.2);
    this.enemyRecoil = Math.max(0, this.enemyRecoil - dt * 4.8);
    this.heroHitFlash = Math.max(0, this.heroHitFlash - dt * 4.2);
    this.enemyHitFlash = Math.max(0, this.enemyHitFlash - dt * 4.2);
    this.damageVignette = Math.max(0, this.damageVignette - dt * 3.0);
    this.shieldFlash = Math.max(0, this.shieldFlash - dt * 3.4);

    // Smooth enemy HP damage trail
    if (state && state.enemy) {
      if (this.enemyTrailHp === null || this.enemyTrailHp < state.enemy.hp) {
        this.enemyTrailHp = state.enemy.hp;
      } else if (this.enemyTrailHp > state.enemy.hp) {
        this.enemyTrailHp = Math.max(state.enemy.hp, this.enemyTrailHp - dt * Math.max(24, state.enemy.maxHp * 0.7));
      }
    }

    if (this.transitionBanner) {
      this.transitionBanner.life -= dt;
      if (this.transitionBanner.life <= 0) {
        this.transitionBanner = null;
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.life -= dt;
      if (s.life <= 0) this.slashes.splice(i, 1);
    }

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
    ctx.imageSmoothingEnabled = false;
    if (this.shake > 0.2) {
      const sx = (Math.random() - 0.5) * this.shake;
      const sy = (Math.random() - 0.5) * this.shake;
      ctx.translate(sx, sy);
    }

    // 1. Real CC0 Dungeon Tilemap Background
    const floorDef = FLOORS[(state.floor || 1) - 1] || FLOORS[0];
    const bgImg = this.images.get(floorDef.bg);
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      ctx.drawImage(bgImg, 0, 0, w, h);
    } else {
      ctx.fillStyle = '#0d1320';
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle ambient dungeon embers
    ctx.fillStyle = floorDef.accent;
    for (let i = 0; i < 8; i++) {
      const px = ((i * 97 + this.time * 15) % (w + 20)) - 10;
      const py = h - 18 - ((i * 41 + this.time * (13 + (i % 3) * 5)) % Math.max(24, h - 26));
      ctx.globalAlpha = 0.22 + 0.2 * Math.sin(this.time * 2.8 + i);
      ctx.fillRect(Math.round(px), Math.round(py), 3, 3);
    }
    ctx.globalAlpha = 1;

    // 2. Hero & Enemy pixel sprites
    const spriteSize = Math.min(76, Math.round(h * 0.48));
    const baseY = h * 0.48;
    const heroX = w * 0.23 + this.heroLunge * 28 - this.heroRecoil * 14;
    const heroY = baseY + Math.sin(this.time * 3.1) * 2.2;
    const enemyX = w * 0.75 - this.enemyLunge * 28 + this.enemyRecoil * 14;
    const enemyY = baseY + Math.sin(this.time * 2.6 + 1.2) * 2.6;

    this.drawFighter(
      './assets/sprite-hero.png',
      heroX,
      heroY,
      spriteSize,
      this.heroHitFlash,
      state.hero.shield > 0 ? '#38bdf8' : null,
      false
    );

    this.drawBar(
      heroX - 48,
      h - 26,
      96,
      10,
      state.hero.hp,
      state.hero.maxHp,
      '#22c55e',
      `HP ${state.hero.hp}/${state.hero.maxHp}${state.hero.shield > 0 ? ` · 盾${state.hero.shield}` : ''}`
    );

    if (state.enemy) {
      const enemy = state.enemy;
      const scale = enemy.isBoss ? 1.16 : enemy.isElite ? 1.07 : 1;
      const enemyAura = enemy.shield > 0 ? '#94a3b8' : enemy.isBoss ? '#fbbf24' : enemy.isElite ? '#fb923c' : null;
      this.drawFighter(
        enemy.sprite,
        enemyX,
        enemyY,
        Math.round(spriteSize * scale),
        this.enemyHitFlash,
        enemyAura,
        enemy.isBoss
      );

      this.drawIntentBadge(enemyX, Math.max(17, enemyY - spriteSize * scale * 0.56 - 10), enemy);

      const previewDmg = preview ? preview.totalDamage : 0;
      const hpAfterShield = Math.max(0, previewDmg - enemy.shield);
      const predictedHp = Math.max(0, enemy.hp - hpAfterShield);
      const statusText = [
        `HP ${enemy.hp}/${enemy.maxHp}`,
        enemy.shield > 0 ? `盾${enemy.shield}` : '',
        enemy.poison > 0 ? `毒${enemy.poison}` : '',
        enemy.weak > 0 ? `弱-${enemy.weak}` : '',
      ].filter(Boolean).join(' · ');

      this.drawBar(
        enemyX - 54,
        h - 26,
        108,
        10,
        enemy.hp,
        enemy.maxHp,
        '#ef4444',
        statusText,
        predictedHp,
        this.enemyTrailHp
      );

      ctx.font = 'bold 11px -apple-system, "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(9, 13, 22, 0.92)';
      const titlePrefix = enemy.isBoss ? '【领主】' : enemy.isElite ? '【精英】' : '';
      ctx.strokeText(titlePrefix + enemy.name, enemyX, h - 30);
      ctx.fillStyle = enemy.isBoss ? '#fde047' : enemy.isElite ? '#fb923c' : '#f1f5f9';
      ctx.fillText(titlePrefix + enemy.name, enemyX, h - 30);
    }

    // Center Synergy energy arc
    if (preview && preview.linkCount > 0) {
      ctx.save();
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 7.5);
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.38 + pulse * 0.48})`;
      ctx.lineWidth = 2 + Math.min(preview.linkCount, 4) * 0.6;
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = -this.time * 36;
      ctx.beginPath();
      ctx.moveTo(heroX + spriteSize * 0.42, heroY);
      ctx.quadraticCurveTo(w * 0.5, heroY - 30, enemyX - spriteSize * 0.42, enemyY);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Shockwave rings
    for (const r of this.rings) {
      const prog = 1 - r.life / r.maxLife;
      const rad = r.r + (r.maxR - r.r) * prog;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - prog) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3 * (1 - prog) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Weapon slash arcs
    for (const s of this.slashes) {
      const prog = 1 - s.life / s.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - prog);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.big ? 5 : 3.5;
      ctx.lineCap = 'round';
      const span = s.big ? 34 : 24;
      ctx.beginPath();
      ctx.moveTo(s.x - span, s.y - span * 0.75);
      ctx.quadraticCurveTo(s.x + 8, s.y - 4, s.x + span, s.y + span * 0.75);
      ctx.stroke();
      if (s.big) {
        ctx.beginPath();
        ctx.moveTo(s.x + span * 0.85, s.y - span * 0.75);
        ctx.quadraticCurveTo(s.x - 6, s.y + 4, s.x - span * 0.85, s.y + span * 0.75);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Pixel particles
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      const sz = Math.max(2, Math.round(p.size));
      ctx.fillRect(Math.round(p.x - sz / 2), Math.round(p.y - sz / 2), sz, sz);
    }
    ctx.globalAlpha = 1;

    // 6. Floating combat numbers
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.max(0, Math.min(1, (f.life / f.maxLife) * 1.45));
      ctx.font = `800 ${f.size}px -apple-system, "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(10, 14, 24, 0.92)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // 7. Damage / Shield edge flash vignette
    if (this.damageVignette > 0.02) {
      ctx.save();
      ctx.strokeStyle = `rgba(239, 68, 68, ${this.damageVignette * 0.55})`;
      ctx.lineWidth = 10;
      ctx.strokeRect(0, 0, w, h);
      ctx.restore();
    } else if (this.shieldFlash > 0.02) {
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${this.shieldFlash * 0.4})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(0, 0, w, h);
      ctx.restore();
    }

    // 8. Battle / Floor transition banner
    if (this.transitionBanner) {
      const tb = this.transitionBanner;
      const ratio = tb.life / tb.maxLife;
      const alpha = ratio > 0.8 ? (1 - ratio) / 0.2 : Math.min(1, ratio / 0.35);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = 'rgba(9, 13, 22, 0.82)';
      ctx.fillRect(0, h * 0.32, w, 46);
      ctx.fillStyle = tb.accent;
      ctx.fillRect(0, h * 0.32, w, 2);
      ctx.fillRect(0, h * 0.32 + 44, w, 2);
      ctx.font = '900 15px -apple-system, "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef9c3';
      ctx.fillText(tb.title, w * 0.5, h * 0.32 + 21);
      if (tb.sub) {
        ctx.font = '600 11px -apple-system, "Microsoft YaHei", sans-serif';
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText(tb.sub, w * 0.5, h * 0.32 + 37);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  drawFighter(src, x, y, size, hitFlash, auraColor, isBoss = false) {
    const ctx = this.ctx;
    const img = this.images.get(src);

    // Grounded shadow oval
    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 18, 0.58)';
    ctx.beginPath();
    ctx.ellipse(x, y + size * 0.44, size * 0.38, size * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (auraColor) {
      ctx.save();
      ctx.strokeStyle = auraColor;
      ctx.lineWidth = isBoss ? 3 : 2.2;
      ctx.globalAlpha = 0.52 + 0.26 * Math.sin(this.time * 5.2);
      ctx.beginPath();
      ctx.arc(x, y, size * 0.52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (img && img.complete && img.naturalWidth > 0) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, Math.round(x - size / 2), Math.round(y - size / 2), size, size);
    }

    if (hitFlash > 0.05) {
      ctx.save();
      ctx.globalAlpha = hitFlash * 0.62;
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
      label = `${reduced} (已虚弱)`;
    }

    const iconSrc = intent.type === 'defend' ? './assets/icons/icon-shield.png' : './assets/icons/icon-dagger.png';
    const iconImg = this.images.get(iconSrc);
    const hasIcon = iconImg && iconImg.complete && iconImg.naturalWidth > 0;

    ctx.font = '700 11px -apple-system, "Microsoft YaHei", sans-serif';
    const tw = ctx.measureText(label).width;
    const iconPad = hasIcon ? 18 : 0;
    const bw = Math.min(this.width * 0.48, tw + iconPad + 16);
    const bh = 22;
    const bx = Math.min(this.width - bw - 6, Math.max(6, x - bw / 2));
    const by = Math.max(5, y - bh / 2);

    ctx.fillStyle = 'rgba(13, 19, 34, 0.92)';
    ctx.strokeStyle = intent.type === 'defend' ? '#38bdf8' : '#f87171';
    ctx.lineWidth = 1.5;
    this.roundRect(ctx, bx, by, bw, bh, 8);
    ctx.fill();
    ctx.stroke();

    if (hasIcon) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(iconImg, Math.round(bx + 6), Math.round(by + 4), 14, 14);
    }

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + iconPad * 0.5 + bw / 2, by + bh / 2 + 0.5, bw - iconPad - 10);
    ctx.textBaseline = 'alphabetic';
  }

  drawBar(x, y, w, h, val, max, color, label, previewVal = null, trailVal = null) {
    const ctx = this.ctx;
    const clampedX = Math.max(6, Math.min(this.width - w - 6, x));
    ctx.fillStyle = 'rgba(13, 19, 34, 0.88)';
    this.roundRect(ctx, clampedX, y, w, h, 5);
    ctx.fill();

    const safeMax = Math.max(1, max);
    if (trailVal !== null && trailVal > val) {
      const trailRatio = Math.max(0, Math.min(1, trailVal / safeMax));
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      this.roundRect(ctx, clampedX, y, w * trailRatio, h, 5);
      ctx.fill();
    }

    const ratio = Math.max(0, Math.min(1, val / safeMax));
    if (previewVal !== null && previewVal < val) {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.78)';
      this.roundRect(ctx, clampedX, y, w * ratio, h, 5);
      ctx.fill();
      const predRatio = Math.max(0, Math.min(1, previewVal / safeMax));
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
