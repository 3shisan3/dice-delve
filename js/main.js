// 骰子地牢 (Dice Delve) — 主控制器、触屏拖放、性能预算、新手引导与边界异常加固
import { sound } from './audio.js';
import { DIFFICULTIES, FLOORS, RELICS, SLATES } from './data.js';
import { ArenaRenderer } from './renderer.js';
import {
  GAME_CONFIG,
  advanceToNextBattle,
  applyEnemyTurn,
  applyPlayerResolution,
  createInitialState,
  getPreviewEvaluation,
  handleBattleWon,
  placeDieAtCell,
  rerollUnplacedDice,
  saveMeta,
  selectDie,
  setDifficulty,
  startNewRun,
  startPlayerTurn,
  unplaceFromCell,
} from './state.js';

const state = createInitialState();
sound.setMuted(!!state.meta.muted);
let runGeneration = 0;
let activeDragCleanup = null;
let lastPlacedCell = -1;
let rerollAnimToken = 0;
let lastRenderedScore = 0;
let suppressCellClickUntil = 0;

// 性能采样窗口（滚动最近 90 帧）
const perfStats = {
  deltas: [],
  longFrames: 0,
};

const dom = {
  hudProgress: document.getElementById('hudProgress'),
  score: document.getElementById('score'),
  scorePill: document.querySelector('.hud-pill.score'),
  bestScore: document.getElementById('bestScore'),
  hudHp: document.getElementById('hudHp'),
  hudTurn: document.getElementById('hudTurn'),
  btnGuide: document.getElementById('btnGuide'),
  btnMute: document.getElementById('btnMute'),
  btnPause: document.getElementById('btnPause'),
  btnRestartTop: document.getElementById('btnRestartTop'),
  arenaCanvas: document.getElementById('arenaCanvas'),
  pvDmg: document.getElementById('pvDmg'),
  pvShd: document.getElementById('pvShd'),
  pvPsnWrap: document.getElementById('pvPsnWrap'),
  pvPsn: document.getElementById('pvPsn'),
  pvHealWrap: document.getElementById('pvHealWrap'),
  pvHeal: document.getElementById('pvHeal'),
  pvLink: document.getElementById('pvLink'),
  pvLinkText: document.getElementById('pvLinkText'),
  combatLog: document.getElementById('combatLog'),
  coachBanner: document.getElementById('coachBanner'),
  coachText: document.getElementById('coachText'),
  btnDismissCoach: document.getElementById('btnDismissCoach'),
  installBanner: document.getElementById('installBanner'),
  installBannerText: document.getElementById('installBannerText'),
  btnCancelInstall: document.getElementById('btnCancelInstall'),
  boardGrid: document.getElementById('boardGrid'),
  synergySvg: document.getElementById('synergySvg'),
  diceTray: document.getElementById('diceTray'),
  btnReroll: document.getElementById('btnReroll'),
  rerollCount: document.getElementById('rerollCount'),
  btnResolve: document.getElementById('btnResolve'),
  btnResolveText: document.getElementById('btnResolveText'),
  relicBar: document.getElementById('relicBar'),
  overlayStart: document.getElementById('overlayStart'),
  startBestScore: document.getElementById('startBestScore'),
  startBestProg: document.getElementById('startBestProg'),
  startWins: document.getElementById('startWins'),
  diffPicker: document.getElementById('diffPicker'),
  diffDesc: document.getElementById('diffDesc'),
  btnStartGuide: document.getElementById('btnStartGuide'),
  btnStart: document.getElementById('btnStart'),
  versionBadge: document.getElementById('versionBadge'),
  overlayPause: document.getElementById('overlayPause'),
  pauseSub: document.getElementById('pauseSub'),
  btnResume: document.getElementById('btnResume'),
  btnPauseMute: document.getElementById('btnPauseMute'),
  btnPauseGuide: document.getElementById('btnPauseGuide'),
  btnPauseRestart: document.getElementById('btnPauseRestart'),
  overlayGuide: document.getElementById('overlayGuide'),
  btnCloseGuide: document.getElementById('btnCloseGuide'),
  overlayReward: document.getElementById('overlayReward'),
  rewardBadge: document.getElementById('rewardBadge'),
  rewardTitle: document.getElementById('rewardTitle'),
  rewardSub: document.getElementById('rewardSub'),
  rewardList: document.getElementById('rewardList'),
  btnSkipReward: document.getElementById('btnSkipReward'),
  overlayEnd: document.getElementById('overlayEnd'),
  endEmblem: document.getElementById('endEmblem'),
  endBadge: document.getElementById('endBadge'),
  endTitle: document.getElementById('endTitle'),
  endSub: document.getElementById('endSub'),
  endScore: document.getElementById('endScore'),
  endBest: document.getElementById('endBest'),
  endStats: document.getElementById('endStats'),
  btnPlayAgain: document.getElementById('btnPlayAgain'),
};

const renderer = new ArenaRenderer(dom.arenaCanvas);
let currentPreview = getPreviewEvaluation(state);

const hudVersionEl = document.getElementById('hudVersion');
if (dom.versionBadge) {
  dom.versionBadge.textContent = `v${GAME_CONFIG.version}`;
}
if (hudVersionEl) {
  hudVersionEl.textContent = `v${GAME_CONFIG.version}`;
}

function cancelActiveDrag() {
  if (typeof activeDragCleanup === 'function') {
    const fn = activeDragCleanup;
    activeDragCleanup = null;
    fn();
  }
}

function clearDragHover() {
  dom.boardGrid.querySelectorAll('.slate-cell.drag-hover').forEach((el) => {
    el.classList.remove('drag-hover');
  });
}

function waitGameMs(ms, myGen) {
  return new Promise((resolve) => {
    let elapsed = 0;
    let last = performance.now();
    function step(now) {
      if (myGen !== runGeneration) {
        resolve(false);
        return;
      }
      if (!state.paused && !state.showGuide) {
        elapsed += Math.min(Math.max(0, now - last), 50);
      }
      last = now;
      if (elapsed >= ms) {
        resolve(true);
      } else {
        requestAnimationFrame(step);
      }
    }
    requestAnimationFrame(step);
  });
}

function createDieFaceEl(value, { small = false, boosted = false, pop = false, tumble = false } = {}) {
  const el = document.createElement('div');
  const cls = ['die-face'];
  if (small) cls.push('small');
  if (pop) cls.push('pop');
  if (tumble) cls.push('tumble');
  el.className = cls.join(' ');
  el.dataset.val = String(value);

  const img = document.createElement('img');
  const clamped = Math.max(1, Math.min(6, Number(value) || 1));
  img.src = boosted ? `./assets/dice/die-red-${clamped}.png` : `./assets/dice/die-white-${clamped}.png`;
  img.alt = `${clamped}点骰子`;
  img.draggable = false;
  el.appendChild(img);
  return el;
}

function createIconImg(src, sizeClass = 'sm') {
  const img = document.createElement('img');
  img.className = sizeClass ? `px-icon ${sizeClass}` : 'px-icon';
  img.src = src;
  img.alt = '';
  img.draggable = false;
  return img;
}

function getCoachHintState() {
  const active =
    state.screen === 'battle' &&
    !state.pendingSlate &&
    !state.coachDismissed &&
    state.floor === 1 &&
    state.battleIndex === 0 &&
    state.turn === 1;
  if (!active) return { show: false, targetCell: -1, pulseResolve: false, html: '' };

  if (currentPreview.placedCount === 0) {
    return {
      show: true,
      targetCell: 4,
      pulseResolve: false,
      html: '<strong>新手引导 (1/3)</strong>：点击或拖一颗骰子到发光的【剑板】！',
    };
  }
  if (currentPreview.linkCount === 0) {
    // 找一个与已嵌骰子相邻的空石板提示
    const placedIdx = state.placedDice.findIndex((d) => d !== null);
    const candidates = [1, 3, 5, 4, 0, 2, 7];
    let target = 1;
    for (const c of candidates) {
      if (!state.board[c] || state.placedDice[c]) continue;
      if (placedIdx >= 0) {
        const dr = Math.abs(Math.floor(placedIdx / 3) - Math.floor(c / 3));
        const dc = Math.abs((placedIdx % 3) - (c % 3));
        if (dr + dc === 1) {
          target = c;
          break;
        }
      }
    }
    return {
      show: true,
      targetCell: target,
      pulseResolve: false,
      html: '<strong>新手引导 (2/3)</strong>：再把骰子嵌进相邻发光格，点亮连携加成！',
    };
  }
  return {
    show: true,
    targetCell: -1,
    pulseResolve: true,
    html: '<strong>新手引导 (3/3)</strong>：已点亮邻接连携！点【发动符文】攻击敌人！',
  };
}

function renderAll() {
  currentPreview = getPreviewEvaluation(state);
  const coach = getCoachHintState();
  renderHud();
  renderPreview();
  renderBoard(coach);
  renderSynergyLinks();
  renderDiceTray(coach);
  renderRelics();
  renderOverlays();
  lastPlacedCell = -1;
}

function renderHud() {
  const floorDef = FLOORS[state.floor - 1] || FLOORS[0];
  const totalBattles = floorDef.enemies.length;
  dom.hudProgress.textContent = `${state.floor}/${GAME_CONFIG.maxFloors}层 · ${state.battleIndex + 1}/${totalBattles}`;
  dom.score.textContent = String(state.score);
  if (state.score > lastRenderedScore && dom.scorePill) {
    dom.scorePill.classList.remove('pop');
    void dom.scorePill.offsetWidth;
    dom.scorePill.classList.add('pop');
  }
  lastRenderedScore = state.score;

  dom.bestScore.textContent = String(state.meta.bestScore || 0);
  dom.hudHp.textContent = `${state.hero.hp}/${state.hero.maxHp}`;
  dom.hudTurn.textContent = `回 ${state.turn}`;

  const muted = sound.isMuted();
  dom.btnMute.textContent = muted ? '静音' : '音效';
  dom.btnMute.classList.toggle('muted-on', muted);
  dom.btnMute.title = muted ? '取消静音 (M)' : '静音 (M)';
  dom.btnPauseMute.textContent = muted ? '音效：已静音' : '音效：开启';
  dom.btnPause.disabled = state.screen !== 'battle' && state.screen !== 'reward';
}

function renderPreview() {
  const p = currentPreview;
  dom.pvDmg.textContent = String(p.totalDamage);
  dom.pvShd.textContent = String(p.totalShield);

  dom.pvPsnWrap.classList.toggle('hidden', p.totalPoison <= 0);
  dom.pvPsn.textContent = String(p.totalPoison);

  dom.pvHealWrap.classList.toggle('hidden', p.totalHeal <= 0);
  dom.pvHeal.textContent = String(p.totalHeal);

  dom.pvLinkText.textContent = `连携 ×${p.linkCount}`;
  dom.pvLink.classList.toggle('hot', p.linkCount > 0);
  dom.combatLog.textContent = state.combatLog;
}

function renderBoard(coach) {
  dom.boardGrid.innerHTML = '';
  const installing = !!state.pendingSlate;

  dom.coachBanner.classList.toggle('hidden', !coach.show);
  if (coach.show) {
    dom.coachText.innerHTML = coach.html;
  }

  dom.installBanner.classList.toggle('hidden', !installing);
  if (installing) {
    const sDef = SLATES[state.pendingSlate.slateType];
    dom.installBannerText.textContent = `点击棋盘任意格子安装【${sDef.name}】(同类型将升至 Lv.2)`;
  }

  for (let i = 0; i < 9; i++) {
    const slate = state.board[i];
    const die = state.placedDice[i];
    const cellEval = currentPreview.cells[i];

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'slate-cell';
    btn.dataset.cell = String(i);

    if (i === state.cursorCell && (state.screen === 'battle' || installing)) {
      btn.classList.add('cursor');
    }
    if (state.floor === 2 && i === 4) {
      btn.classList.add('forge-hot');
    }
    if (coach.show && coach.targetCell === i) {
      btn.classList.add('coach-pulse');
    }

    if (!slate) {
      btn.classList.add('empty');
      btn.innerHTML = installing ? '<span>＋<br>点击安装</span>' : '<span>空符槽</span>';
      if (installing) btn.classList.add('install-target');
    } else {
      const def = SLATES[slate.type];
      btn.style.background = def.bg;
      btn.style.borderColor = cellEval.bonus > 0 ? '#fbbf24' : def.border;
      if (die) btn.classList.add('has-die');
      if (cellEval.bonus > 0) btn.classList.add('boosted');
      if (installing) btn.classList.add('install-target');

      const head = document.createElement('div');
      head.className = 'slate-head';
      const headMain = document.createElement('span');
      headMain.className = 'slate-head-main';
      headMain.appendChild(createIconImg(def.iconImg, 'sm'));
      const labelSpan = document.createElement('span');
      labelSpan.textContent = def.short;
      headMain.appendChild(labelSpan);
      head.appendChild(headMain);
      if (slate.level > 1) {
        const lv = document.createElement('span');
        lv.className = 'slate-lv';
        lv.textContent = 'Lv2';
        head.appendChild(lv);
      }
      btn.appendChild(head);

      const center = document.createElement('div');
      center.className = 'slate-center';
      if (die) {
        center.appendChild(
          createDieFaceEl(die.value, {
            small: true,
            boosted: cellEval.bonus > 0,
            pop: i === lastPlacedCell,
          })
        );
      } else {
        const hint = document.createElement('div');
        hint.className = 'slate-hint';
        hint.textContent = getShortSlateHint(slate.type, slate.level);
        center.appendChild(hint);
      }
      btn.appendChild(center);

      if (die) {
        const out = document.createElement('div');
        out.className = cellEval.bonus > 0 ? 'slate-output boosted' : 'slate-output';
        out.textContent = formatCellOutput(cellEval);
        btn.appendChild(out);

        // 支持直接从棋盘格子拖拽已嵌骰子换位
        btn.addEventListener('pointerdown', (ev) => {
          if (state.screen === 'battle' && !state.paused && !state.showGuide && !state.resolving && !state.pendingSlate) {
            startDiePointer(ev, die, i);
          }
        });
      }
    }

    btn.addEventListener('click', () => {
      if (performance.now() < suppressCellClickUntil) return;
      handleCellClick(i);
    });
    dom.boardGrid.appendChild(btn);
  }
}

function getShortSlateHint(type, lv) {
  switch (type) {
    case 'blade': return `伤害 点+${lv === 1 ? 1 : 3}`;
    case 'shield': return `护盾 点+${lv === 1 ? 1 : 3}`;
    case 'prism': return `邻接+${lv === 1 ? 3 : 5}`;
    case 'venom': return `施毒${lv === 1 ? '点数' : '点+2'}`;
    case 'forge': return `邻攻+${lv === 1 ? 3 : 4}`;
    case 'siphon': return '邻接回血';
    case 'frost': return '护盾+削攻';
    case 'bolt': return `每邻+${lv === 1 ? 3 : 4}`;
    default: return '';
  }
}

function formatCellOutput(c) {
  const parts = [];
  if (c.damage > 0) parts.push(`攻${c.damage}`);
  if (c.shield > 0) parts.push(`盾${c.shield}`);
  if (c.poison > 0) parts.push(`毒${c.poison}`);
  if (c.heal > 0) parts.push(`回${c.heal}`);
  if (c.weaken > 0) parts.push(`弱${c.weaken}`);
  return parts.join(' ');
}

function renderSynergyLinks() {
  const svg = dom.synergySvg;
  svg.innerHTML = '';
  if (!currentPreview.links.length) return;

  const cellCenter = (idx) => {
    const r = Math.floor(idx / 3);
    const c = idx % 3;
    return { x: c * 100 + 50, y: r * 100 + 50 };
  };

  for (const link of currentPreview.links) {
    const p1 = cellCenter(link.a);
    const p2 = cellCenter(link.b);
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy) || 1;
    const isVertical = Math.abs(dy) > Math.abs(dx);
    const trim = isVertical ? 36 : 28;
    const x1 = p1.x + (dx / dist) * trim;
    const y1 = p1.y + (dy / dist) * trim;
    const x2 = p2.x - (dx / dist) * trim;
    const y2 = p2.y - (dy / dist) * trim;
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;

    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', 'synergy-line');
    line.setAttribute('x1', String(x1));
    line.setAttribute('y1', String(y1));
    line.setAttribute('x2', String(x2));
    line.setAttribute('y2', String(y2));
    line.setAttribute('stroke', link.color);
    line.setAttribute('stroke-width', '4.5');
    line.setAttribute('stroke-linecap', 'round');
    svg.appendChild(line);

    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', String(mx - 23));
    rect.setAttribute('y', String(my - 9));
    rect.setAttribute('width', '46');
    rect.setAttribute('height', '18');
    rect.setAttribute('rx', '8');
    rect.setAttribute('fill', '#0f172a');
    rect.setAttribute('stroke', link.color);
    rect.setAttribute('stroke-width', '1.6');
    svg.appendChild(rect);

    const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    txt.setAttribute('x', String(mx));
    txt.setAttribute('y', String(my + 3.5));
    txt.setAttribute('text-anchor', 'middle');
    txt.setAttribute('fill', '#fef9c3');
    txt.setAttribute('font-size', '9.5');
    txt.setAttribute('font-weight', '800');
    txt.textContent = link.label;
    svg.appendChild(txt);
  }
}

function renderDiceTray(coach) {
  dom.diceTray.innerHTML = '';
  const blocked = state.resolving || state.paused || state.showGuide || state.screen !== 'battle';

  state.dice.forEach((die, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'die-slot-btn';
    btn.dataset.dieId = die.id;
    if (die.id === state.selectedDieId) btn.classList.add('selected');
    if (die.placedAt !== null) btn.classList.add('placed');
    btn.disabled = blocked;

    btn.appendChild(
      createDieFaceEl(die.value, {
        small: false,
        boosted: false,
        tumble: rerollAnimToken > 0 && die.placedAt === null,
      })
    );

    const keyHint = document.createElement('span');
    keyHint.className = 'die-key';
    keyHint.textContent = String(idx + 1);
    btn.appendChild(keyHint);

    btn.addEventListener('pointerdown', (ev) => startDiePointer(ev, die, null));
    dom.diceTray.appendChild(btn);
  });

  rerollAnimToken = 0;

  const unplacedCount = state.dice.filter((d) => d.placedAt === null).length;
  dom.rerollCount.textContent = String(state.rerollsLeft);
  dom.btnReroll.disabled = blocked || state.rerollsLeft <= 0 || unplacedCount === 0;

  dom.btnResolve.disabled = blocked || currentPreview.placedCount === 0;
  dom.btnResolve.classList.toggle('coach-pulse', !!(coach && coach.pulseResolve));
  dom.btnResolveText.textContent =
    currentPreview.placedCount === 0
      ? '请先嵌入骰子'
      : `发动符文 (${currentPreview.totalDamage}伤 / ${currentPreview.totalShield}盾)`;
}

function renderRelics() {
  dom.relicBar.innerHTML = '';
  const floorDef = FLOORS[state.floor - 1] || FLOORS[0];
  const modChip = document.createElement('span');
  modChip.className = 'relic-chip';
  modChip.title = floorDef.modifierDesc;
  modChip.appendChild(createIconImg('./assets/icons/icon-flag.png', 'sm'));
  modChip.appendChild(document.createTextNode(floorDef.modifierName));
  dom.relicBar.appendChild(modChip);

  for (const id of state.relics) {
    const r = RELICS[id];
    if (!r) continue;
    const chip = document.createElement('span');
    chip.className = 'relic-chip';
    chip.title = r.desc;
    chip.appendChild(createIconImg(r.iconImg, 'sm'));
    chip.appendChild(document.createTextNode(r.name));
    dom.relicBar.appendChild(chip);
  }
}

function renderOverlays() {
  // 开始界面
  dom.overlayStart.classList.toggle('hidden', state.screen !== 'start' || state.showGuide);
  if (state.screen === 'start') {
    dom.startBestScore.textContent = String(state.meta.bestScore || 0);
    dom.startWins.textContent = String(state.meta.totalWins || 0);
    if (state.meta.cleared) {
      dom.startBestProg.textContent = '全3层通关';
    } else if (state.meta.bestFloor > 0) {
      dom.startBestProg.textContent = `${state.meta.bestFloor}层第${state.meta.bestBattle}战`;
    } else {
      dom.startBestProg.textContent = '未探索';
    }
    const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.standard;
    dom.diffDesc.textContent = diff.desc;
    dom.diffPicker.querySelectorAll('.diff-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.diff === diff.id);
    });
  }

  // 暂停界面
  dom.overlayPause.classList.toggle('hidden', !state.paused || state.showGuide);
  if (state.paused) {
    const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.standard;
    dom.pauseSub.textContent = `当前：${diff.badge} · 第 ${state.floor} 层第 ${state.battleIndex + 1} 战 · 分数 ${state.score}`;
  }

  // 规则界面
  dom.overlayGuide.classList.toggle('hidden', !state.showGuide);

  // 战后奖励界面
  dom.overlayReward.classList.toggle(
    'hidden',
    state.screen !== 'reward' || !!state.pendingSlate || state.paused || state.showGuide
  );

  if (state.screen === 'reward' && !state.pendingSlate) {
    const isFloorEnd = state.battleIndex >= FLOORS[state.floor - 1].enemies.length - 1;
    dom.rewardBadge.textContent = isFloorEnd
      ? `第 ${state.floor} 层领主已击破`
      : `第 ${state.floor} 层 · 第 ${state.battleIndex + 1} 战胜利`;
    dom.rewardTitle.textContent = isFloorEnd ? '领取领主战利品，迈向下一层' : '选择 1 项构筑奖励';
    dom.rewardSub.textContent = isFloorEnd
      ? `进入第 ${state.floor + 1} 层（${FLOORS[state.floor].shortName}）时将自动提升最大生命 +4 并回复 14 点生命！`
      : '强化你的符文棋盘或获取地牢遗物，迎接下一位强敌。';
    dom.rewardList.innerHTML = '';
    state.rewardChoices.forEach((choice, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'reward-card';
      card.dataset.rewardIdx = String(idx);

      const iconWrap = document.createElement('span');
      iconWrap.className = 'reward-icon-wrap';
      iconWrap.appendChild(createIconImg(choice.iconImg, 'lg'));

      const info = document.createElement('div');
      info.className = 'reward-info';
      const t = document.createElement('div');
      t.className = 'reward-title';
      t.textContent = choice.title;
      const d = document.createElement('div');
      d.className = 'reward-desc';
      d.textContent = choice.desc;
      info.append(t, d);

      const tag = document.createElement('span');
      tag.className = 'reward-tag';
      tag.textContent = choice.tag;

      card.append(iconWrap, info, tag);
      card.addEventListener('click', () => handleRewardPick(choice));
      dom.rewardList.appendChild(card);
    });
  }

  // 结算界面
  const isEnd = state.screen === 'victory' || state.screen === 'defeat';
  dom.overlayEnd.classList.toggle('hidden', !isEnd || state.showGuide);
  if (isEnd) {
    const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.standard;
    if (state.screen === 'victory') {
      dom.endEmblem.src = './assets/icons/icon-chest.png';
      dom.endBadge.textContent = `${diff.badge} · 三层全破`;
      dom.endTitle.textContent = '凯旋归来！';
      dom.endSub.textContent = '你凭符文邻接连携征服了三层地牢全部 15 场战斗与骰运魔主！';
    } else {
      dom.endEmblem.src = './assets/sprite-skeleton.png';
      dom.endBadge.textContent = `${diff.badge} · 探索失败`;
      dom.endTitle.textContent = '力竭倒下';
      dom.endSub.textContent = `止步于第 ${state.floor} 层第 ${state.battleIndex + 1} 战（${state.enemy?.name || ''}），重整符文再来一局！`;
    }
    dom.endScore.textContent = String(state.score);
    dom.endBest.textContent = String(state.meta.bestScore || state.score);
    dom.endStats.textContent = `${state.battlesWon} / ${state.totalLinksTriggered}`;
  }
}

function dismissCoach() {
  if (!state.coachDismissed) {
    state.coachDismissed = true;
    state.meta.seenGuide = true;
    saveMeta(state.meta);
  }
}

function togglePause(forceVal = null) {
  if (state.screen !== 'battle' && state.screen !== 'reward') return;
  const next = forceVal === null ? !state.paused : !!forceVal;
  if (next === state.paused) return;
  cancelActiveDrag();
  state.paused = next;
  renderAll();
}

function toggleMute() {
  const next = !sound.isMuted();
  sound.setMuted(next);
  state.meta.muted = next;
  saveMeta(state.meta);
  if (!next) sound.playSelect();
  renderAll();
}

function openGuide() {
  cancelActiveDrag();
  state.showGuide = true;
  renderAll();
}

function closeGuide() {
  state.showGuide = false;
  renderAll();
}

function triggerBattleEntryBanner(floorChanged = false) {
  const floorDef = FLOORS[state.floor - 1] || FLOORS[0];
  const enemy = state.enemy;
  if (!enemy) return;
  if (floorChanged || state.battleIndex === 0) {
    renderer.triggerTransition(floorDef.name, `第 ${state.battleIndex + 1} 战 · ${enemy.name}`, floorDef.accent);
  } else if (enemy.isBoss) {
    renderer.triggerTransition(`领主降临 · ${enemy.name}`, floorDef.name, '#fbbf24');
  } else {
    renderer.triggerTransition(`第 ${state.battleIndex + 1} 战 · ${enemy.name}`, floorDef.shortName, floorDef.accent);
  }
}

// 交互处理
function handleCellClick(cellIdx) {
  if (state.paused || state.showGuide) return;
  state.cursorCell = cellIdx;

  if (state.screen === 'reward' && state.pendingSlate) {
    const existing = state.board[cellIdx];
    const incoming = state.pendingSlate;
    if (existing && existing.type === incoming.slateType) {
      state.board[cellIdx] = { type: incoming.slateType, level: 2 };
    } else {
      state.board[cellIdx] = { type: incoming.slateType, level: incoming.level || 1 };
    }
    state.pendingSlate = null;
    sound.playReward();
    const adv = advanceToNextBattle(state);
    renderer.resetFx();
    triggerBattleEntryBanner(adv.floorChanged);
    renderAll();
    return;
  }

  if (state.screen !== 'battle' || state.resolving) return;
  if (!state.board[cellIdx]) return;

  const existingDie = state.placedDice[cellIdx];
  if (state.selectedDieId) {
    if (existingDie && existingDie.id === state.selectedDieId) {
      unplaceFromCell(state, cellIdx);
      sound.playUnplace();
    } else {
      placeDieAtCell(state, state.selectedDieId, cellIdx);
      lastPlacedCell = cellIdx;
      const nextEval = getPreviewEvaluation(state);
      sound.playPlace(nextEval.linkCount);
    }
  } else if (existingDie) {
    unplaceFromCell(state, cellIdx);
    sound.playUnplace();
  }
  renderAll();
}

function handleRewardPick(choice) {
  if (state.screen !== 'reward' || state.paused || state.showGuide || state.pendingSlate) return;
  if (choice.kind === 'slate') {
    state.pendingSlate = choice;
    state.combatLog = `点击棋盘任意格子安装【${choice.title}】`;
    sound.playSelect();
    renderAll();
    return;
  }
  if (choice.kind === 'relic') {
    if (!state.relics.includes(choice.relicId)) {
      state.relics.push(choice.relicId);
    }
  } else if (choice.kind === 'heal') {
    state.hero.maxHp += choice.maxHpGain;
    state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + choice.heal);
  }
  sound.playReward();
  const adv = advanceToNextBattle(state);
  renderer.resetFx();
  triggerBattleEntryBanner(adv.floorChanged);
  renderAll();
}

function startDiePointer(ev, die, fromCellIdx = null) {
  if (state.screen !== 'battle' || state.paused || state.showGuide || state.resolving) return;
  if (ev.button !== undefined && ev.button !== 0) return;
  cancelActiveDrag();
  ev.preventDefault();

  const startX = ev.clientX;
  const startY = ev.clientY;
  let dragged = false;
  let ghost = null;

  const onMove = (mEv) => {
    const dist = Math.hypot(mEv.clientX - startX, mEv.clientY - startY);
    if (!dragged && dist > 9) {
      dragged = true;
      ghost = createDieFaceEl(die.value, { small: false, boosted: false });
      ghost.classList.add('drag-ghost');
      document.body.appendChild(ghost);
    }
    if (ghost) {
      ghost.style.left = `${mEv.clientX}px`;
      ghost.style.top = `${mEv.clientY}px`;
      clearDragHover();
      const targetEl = document.elementFromPoint(mEv.clientX, mEv.clientY)?.closest('.slate-cell');
      if (targetEl && targetEl.dataset.cell !== undefined) {
        const idx = Number(targetEl.dataset.cell);
        if (state.board[idx]) {
          targetEl.classList.add('drag-hover');
        }
      }
    }
  };

  const cleanup = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    clearDragHover();
    if (ghost) {
      ghost.remove();
      ghost = null;
    }
    if (activeDragCleanup === cleanup) {
      activeDragCleanup = null;
    }
  };

  const onUp = (uEv) => {
    cleanup();
    if (state.screen !== 'battle' || state.paused || state.showGuide || state.resolving) return;

    if (dragged) {
      suppressCellClickUntil = performance.now() + 260;
      const targetEl = document.elementFromPoint(uEv.clientX, uEv.clientY)?.closest('.slate-cell');
      if (targetEl && targetEl.dataset.cell !== undefined) {
        const idx = Number(targetEl.dataset.cell);
        if (state.board[idx]) {
          placeDieAtCell(state, die.id, idx);
          lastPlacedCell = idx;
          state.cursorCell = idx;
          const nextEval = getPreviewEvaluation(state);
          sound.playPlace(nextEval.linkCount);
          renderAll();
          return;
        }
      }
      // 从棋盘拖出到空白区 -> 取回骰子
      if (fromCellIdx !== null) {
        unplaceFromCell(state, fromCellIdx);
        sound.playUnplace();
        renderAll();
        return;
      }
      return;
    }

    // 轻点行为
    if (fromCellIdx !== null) {
      suppressCellClickUntil = performance.now() + 220;
      unplaceFromCell(state, fromCellIdx);
      sound.playUnplace();
      renderAll();
      return;
    }

    if (selectDie(state, die.id)) {
      sound.playSelect();
      renderAll();
    }
  };

  const onCancel = () => cleanup();

  activeDragCleanup = cleanup;
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
}

async function handleResolveTurn() {
  if (state.screen !== 'battle' || state.paused || state.showGuide || state.resolving) return;
  const preview = getPreviewEvaluation(state);
  if (preview.placedCount === 0) return;

  cancelActiveDrag();
  dismissCoach();
  const myGen = runGeneration;
  state.resolving = true;
  state.combatLog = preview.linkCount > 0
    ? `发动符文连携 ×${preview.linkCount}！造成 ${preview.totalDamage} 伤、${preview.totalShield} 盾！`
    : `发动符文！造成 ${preview.totalDamage} 伤、${preview.totalShield} 盾！`;
  renderAll();

  // 1. 玩家结算
  const pRes = applyPlayerResolution(state, preview);
  renderer.triggerHeroAttack(pRes.hpLost + pRes.blocked, pRes.linkCount);
  if (pRes.totalDamage > 0) sound.playAttack(pRes.linkCount);
  if (pRes.shieldGained > 0) {
    renderer.triggerHeroShield(pRes.shieldGained);
    if (pRes.totalDamage === 0) sound.playShield();
  }
  if (pRes.healed > 0) {
    renderer.triggerHeroHeal(pRes.healed);
    sound.playHeal();
  }
  if (pRes.poisonTick > 0) {
    renderer.triggerPoisonTick(pRes.poisonTick);
  }
  if (pRes.enemyDefeated) {
    renderer.triggerEnemyDefeat();
  }
  renderAll();

  const ok1 = await waitGameMs(380, myGen);
  if (!ok1) return;

  if (pRes.enemyDefeated) {
    state.resolving = false;
    const outcome = handleBattleWon(state);
    if (outcome === 'victory') sound.playVictory();
    else sound.playReward();
    renderAll();
    return;
  }

  // 2. 敌人回合
  const eRes = applyEnemyTurn(state);
  if (eRes.totalIncoming > 0) {
    renderer.triggerEnemyAttack(eRes.hpDmg, eRes.blocked);
    sound.playEnemyHit(eRes.hpDmg === 0);
    state.combatLog = eRes.hpDmg > 0
      ? `${state.enemy.name} 发动攻击，格挡 ${eRes.blocked}，受到 ${eRes.hpDmg} 伤害！`
      : `完美格挡了 ${state.enemy.name} 的 ${eRes.blocked} 点攻击！`;
  } else {
    sound.playShield();
    state.combatLog = `${state.enemy.name} 举盾防御 (+${eRes.enemyShieldGained} 护盾)！`;
  }
  renderAll();

  const ok2 = await waitGameMs(380, myGen);
  if (!ok2) return;

  state.resolving = false;
  if (eRes.heroDefeated) {
    state.screen = 'defeat';
    sound.playDefeat();
    state.combatLog = '你已力竭倒下，点击「再来一局」重新挑战！';
    renderAll();
    return;
  }

  // 3. 下一回合
  startPlayerTurn(state);
  rerollAnimToken++;
  renderAll();
}

function handleRestart() {
  cancelActiveDrag();
  runGeneration++;
  renderer.resetFx();
  lastRenderedScore = 0;
  startNewRun(state, state.difficulty);
  rerollAnimToken++;
  triggerBattleEntryBanner(true);
  sound.playReroll();
  renderAll();
}

// 事件绑定（点击后主动释放按钮焦点，避免键盘空格/回车与鼠标混用时重复触发）
function blurAfter(fn) {
  return (ev) => {
    if (ev.currentTarget && typeof ev.currentTarget.blur === 'function') {
      ev.currentTarget.blur();
    }
    fn(ev);
  };
}

dom.diffPicker.addEventListener('click', (ev) => {
  const btn = ev.target.closest('.diff-btn');
  if (!btn || !btn.dataset.diff) return;
  btn.blur();
  setDifficulty(state, btn.dataset.diff);
  sound.playSelect();
  renderAll();
});

dom.btnStart.addEventListener('click', blurAfter(handleRestart));
dom.btnRestartTop.addEventListener('click', blurAfter(handleRestart));
dom.btnPauseRestart.addEventListener('click', blurAfter(handleRestart));
dom.btnPlayAgain.addEventListener('click', blurAfter(handleRestart));

dom.btnPause.addEventListener('click', blurAfter(() => togglePause()));
dom.btnResume.addEventListener('click', blurAfter(() => togglePause(false)));
dom.btnMute.addEventListener('click', blurAfter(toggleMute));
dom.btnPauseMute.addEventListener('click', blurAfter(toggleMute));

dom.btnGuide.addEventListener('click', blurAfter(openGuide));
dom.btnStartGuide.addEventListener('click', blurAfter(openGuide));
dom.btnPauseGuide.addEventListener('click', blurAfter(openGuide));
dom.btnCloseGuide.addEventListener('click', blurAfter(closeGuide));

dom.btnDismissCoach.addEventListener('click', blurAfter(() => {
  dismissCoach();
  renderAll();
}));

dom.btnReroll.addEventListener('click', blurAfter(() => {
  if (rerollUnplacedDice(state)) {
    rerollAnimToken++;
    sound.playReroll();
    renderAll();
  }
}));

dom.btnResolve.addEventListener('click', blurAfter(handleResolveTurn));

dom.btnSkipReward.addEventListener('click', blurAfter(() => {
  if (state.screen !== 'reward' || state.paused || state.showGuide) return;
  state.pendingSlate = null;
  const adv = advanceToNextBattle(state);
  renderer.resetFx();
  triggerBattleEntryBanner(adv.floorChanged);
  sound.playSelect();
  renderAll();
}));

dom.btnCancelInstall.addEventListener('click', blurAfter(() => {
  if (!state.pendingSlate) return;
  state.pendingSlate = null;
  renderAll();
}));

// 切后台 / 失焦自动暂停并清理拖拽状态
document.addEventListener('visibilitychange', () => {
  cancelActiveDrag();
  if (document.hidden && (state.screen === 'battle' || state.screen === 'reward')) {
    togglePause(true);
  }
});

window.addEventListener('blur', () => {
  cancelActiveDrag();
  if (state.screen === 'battle' || state.screen === 'reward') {
    togglePause(true);
  }
});

// 键盘操控（兼容战斗、奖励三选一、石板安装、暂停、规则）
window.addEventListener('keydown', (ev) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ev.code)) {
    ev.preventDefault();
  }
  if (ev.repeat && (ev.code === 'Enter' || ev.code === 'Space' || ev.code === 'KeyP' || ev.code === 'Escape')) {
    return;
  }

  if (ev.code === 'KeyM') {
    toggleMute();
    return;
  }

  if (ev.code === 'KeyH') {
    if (state.showGuide) closeGuide();
    else openGuide();
    return;
  }

  if (state.showGuide) {
    if (ev.code === 'Escape' || ev.code === 'Enter' || ev.code === 'Space') {
      closeGuide();
    }
    return;
  }

  if (ev.code === 'Escape' && state.pendingSlate) {
    state.pendingSlate = null;
    renderAll();
    return;
  }

  if (ev.code === 'KeyP' || ev.code === 'Escape') {
    if (state.screen === 'battle' || state.screen === 'reward') {
      togglePause();
      return;
    }
  }

  if (state.paused) return;

  if (state.screen === 'start' && (ev.code === 'Enter' || ev.code === 'Space')) {
    handleRestart();
    return;
  }
  if ((state.screen === 'victory' || state.screen === 'defeat') && (ev.code === 'Enter' || ev.code === 'Space')) {
    handleRestart();
    return;
  }

  // 奖励界面键盘 1-3 快捷选择 / 石板安装模式光标移动与确认
  if (state.screen === 'reward') {
    if (state.pendingSlate) {
      const r = Math.floor(state.cursorCell / 3);
      const c = state.cursorCell % 3;
      if (ev.code === 'ArrowUp' || ev.code === 'KeyW') { state.cursorCell = ((r + 2) % 3) * 3 + c; renderAll(); }
      else if (ev.code === 'ArrowDown' || ev.code === 'KeyS') { state.cursorCell = ((r + 1) % 3) * 3 + c; renderAll(); }
      else if (ev.code === 'ArrowLeft' || ev.code === 'KeyA') { state.cursorCell = r * 3 + ((c + 2) % 3); renderAll(); }
      else if (ev.code === 'ArrowRight' || ev.code === 'KeyD') { state.cursorCell = r * 3 + ((c + 1) % 3); renderAll(); }
      else if (ev.code === 'Enter' || ev.code === 'Space') { handleCellClick(state.cursorCell); }
      return;
    }
    if (ev.key >= '1' && ev.key <= '3') {
      const choice = state.rewardChoices[Number(ev.key) - 1];
      if (choice) handleRewardPick(choice);
    }
    return;
  }

  if (state.screen !== 'battle' || state.resolving) return;

  if (ev.key >= '1' && ev.key <= '5') {
    const idx = Number(ev.key) - 1;
    if (state.dice[idx] && selectDie(state, state.dice[idx].id)) {
      sound.playSelect();
      renderAll();
    }
    return;
  }

  const r = Math.floor(state.cursorCell / 3);
  const c = state.cursorCell % 3;
  if (ev.code === 'ArrowUp' || ev.code === 'KeyW') {
    state.cursorCell = ((r + 2) % 3) * 3 + c;
    renderAll();
  } else if (ev.code === 'ArrowDown' || ev.code === 'KeyS') {
    state.cursorCell = ((r + 1) % 3) * 3 + c;
    renderAll();
  } else if (ev.code === 'ArrowLeft' || ev.code === 'KeyA') {
    state.cursorCell = r * 3 + ((c + 2) % 3);
    renderAll();
  } else if (ev.code === 'ArrowRight' || ev.code === 'KeyD') {
    state.cursorCell = r * 3 + ((c + 1) % 3);
    renderAll();
  } else if (ev.code === 'KeyR') {
    if (rerollUnplacedDice(state)) {
      rerollAnimToken++;
      sound.playReroll();
      renderAll();
    }
  } else if (ev.code === 'Backspace') {
    if (unplaceFromCell(state, state.cursorCell)) {
      sound.playUnplace();
      renderAll();
    }
  } else if (ev.code === 'Enter' || ev.code === 'Space') {
    if (state.selectedDieId && state.board[state.cursorCell]) {
      placeDieAtCell(state, state.selectedDieId, state.cursorCell);
      lastPlacedCell = state.cursorCell;
      const nextEval = getPreviewEvaluation(state);
      sound.playPlace(nextEval.linkCount);
      renderAll();
    } else if (currentPreview.placedCount > 0) {
      handleResolveTurn();
    }
  }
});

// 主渲染循环（性能预算：零每帧强制重排，dt 钳制，暂停停逻辑保留渲染）
let lastTime = performance.now();
function loop(now) {
  const rawDelta = Math.max(0, now - lastTime);
  const dt = Math.min(rawDelta / 1000, 0.05);
  lastTime = now;

  if (!document.hidden && rawDelta > 0 && rawDelta < 500) {
    perfStats.deltas.push(rawDelta);
    if (perfStats.deltas.length > 90) perfStats.deltas.shift();
    if (rawDelta > 50) perfStats.longFrames++;
  }

  renderer.resize(false);
  if (!state.paused && !state.showGuide) {
    renderer.update(dt, state);
  }
  renderer.render(state, currentPreview);
  requestAnimationFrame(loop);
}

window.addEventListener('resize', () => renderer.markResize());
window.addEventListener('orientationchange', () => renderer.markResize());

// 只读状态与性能遥测接口（供自动化验收脚本检查）
window.__DICE_DELVE__ = {
  getState: () => ({
    version: GAME_CONFIG.version,
    maxFloors: GAME_CONFIG.maxFloors,
    difficulty: state.difficulty,
    screen: state.screen,
    paused: state.paused,
    muted: sound.isMuted(),
    showGuide: state.showGuide,
    coachDismissed: state.coachDismissed,
    floor: state.floor,
    battleIndex: state.battleIndex,
    turn: state.turn,
    score: state.score,
    bestScore: state.meta.bestScore,
    heroHp: state.hero.hp,
    heroMaxHp: state.hero.maxHp,
    enemyHp: state.enemy?.hp ?? null,
    linkCount: currentPreview.linkCount,
    placedCount: currentPreview.placedCount,
    resolving: state.resolving,
    hasPendingSlate: !!state.pendingSlate,
    dragGhosts: document.querySelectorAll('.drag-ghost').length,
  }),
  getPerf: () => {
    const arr = perfStats.deltas;
    if (!arr.length) return { avgFps: 0, minFps: 0, maxFrameMs: 0, longFrames: perfStats.longFrames, samples: 0 };
    const avgMs = arr.reduce((a, b) => a + b, 0) / arr.length;
    const maxMs = Math.max(...arr);
    return {
      avgFps: Number((1000 / Math.max(1, avgMs)).toFixed(1)),
      minFps: Number((1000 / Math.max(1, maxMs)).toFixed(1)),
      maxFrameMs: Number(maxMs.toFixed(1)),
      longFrames: perfStats.longFrames,
      samples: arr.length,
    };
  },
};

renderer.resize(true);
renderAll();
requestAnimationFrame(loop);
