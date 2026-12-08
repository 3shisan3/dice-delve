// 骰子地牢 (Dice Delve) — 游戏状态机、三层15战难度曲线与本地持久化
import { DIFFICULTIES, FLOORS, RELICS, SLATES, createStarterBoard } from './data.js';
import { evaluateBoard } from './synergy.js';

export const GAME_CONFIG = {
  version: '0.3.0-p2',
  maxFloors: 3, // 三层地牢共 15 场战斗
  baseDiceCount: 4,
  saveKey: 'dd_save_v1',
};

let dieCounter = 1;

export function loadMeta() {
  const fallback = {
    bestScore: 0,
    bestFloor: 0,
    bestBattle: 0,
    cleared: false,
    totalRuns: 0,
    totalWins: 0,
    difficulty: 'standard',
    muted: false,
    seenGuide: false,
  };
  try {
    const raw = window.localStorage.getItem(GAME_CONFIG.saveKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

export function saveMeta(meta) {
  try {
    window.localStorage.setItem(GAME_CONFIG.saveKey, JSON.stringify(meta));
  } catch {
    // 隐私模式或禁用存储时静默降级
  }
}

export function createInitialState() {
  const meta = loadMeta();
  const diff = DIFFICULTIES[meta.difficulty] || DIFFICULTIES.standard;
  return {
    screen: 'start', // 'start' | 'battle' | 'reward' | 'victory' | 'defeat'
    difficulty: diff.id,
    paused: false,
    showGuide: false,
    coachDismissed: !!meta.seenGuide,
    meta,
    floor: 1,
    battleIndex: 0, // 0..4
    turn: 1,
    score: 0,
    totalLinksTriggered: 0,
    battlesWon: 0,
    hero: {
      hp: diff.heroHp,
      maxHp: diff.heroHp,
      shield: 0,
    },
    enemy: null,
    board: createStarterBoard(),
    relics: [],
    dice: [],
    placedDice: Array(9).fill(null),
    selectedDieId: null,
    cursorCell: 4,
    rerollsLeft: diff.rerolls,
    resolving: false,
    rewardChoices: [],
    pendingSlate: null,
    combatLog: '把骰子嵌进相邻石板，触发连携加成！',
  };
}

export function setDifficulty(state, diffId) {
  if (!DIFFICULTIES[diffId]) return;
  state.difficulty = diffId;
  state.meta.difficulty = diffId;
  saveMeta(state.meta);
}

export function syncBestStats(state, isClear = false) {
  let dirty = false;
  if (state.score > state.meta.bestScore) {
    state.meta.bestScore = state.score;
    dirty = true;
  }
  const curRank = state.floor * 10 + (state.battleIndex + 1);
  const bestRank = state.meta.bestFloor * 10 + state.meta.bestBattle;
  if (curRank > bestRank) {
    state.meta.bestFloor = state.floor;
    state.meta.bestBattle = state.battleIndex + 1;
    dirty = true;
  }
  if (isClear) {
    state.meta.cleared = true;
    state.meta.totalWins = (state.meta.totalWins || 0) + 1;
    dirty = true;
  }
  if (dirty) saveMeta(state.meta);
}

export function startNewRun(state, diffId = null) {
  const meta = loadMeta();
  const chosen = diffId && DIFFICULTIES[diffId] ? diffId : (state.difficulty || meta.difficulty || 'standard');
  meta.difficulty = chosen;
  meta.totalRuns = (meta.totalRuns || 0) + 1;
  saveMeta(meta);

  const diff = DIFFICULTIES[chosen];
  const fresh = createInitialState();
  Object.assign(state, fresh);
  state.difficulty = chosen;
  state.meta = meta;
  state.hero = { hp: diff.heroHp, maxHp: diff.heroHp, shield: 0 };
  state.rerollsLeft = diff.rerolls;
  state.paused = false;
  state.showGuide = false;
  state.screen = 'battle';
  setupBattle(state, 1, 0);
  return state;
}

export function setupBattle(state, floorNum, battleIdx) {
  state.floor = floorNum;
  state.battleIndex = battleIdx;
  state.turn = 1;
  state.resolving = false;
  state.pendingSlate = null;
  state.rewardChoices = [];

  const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.standard;
  const floorDef = FLOORS[floorNum - 1];
  const tpl = floorDef.enemies[battleIdx];
  const scaledHp = Math.max(12, Math.round(tpl.hp * diff.enemyHpMult));
  const scaledIntents = tpl.intents.map((it) => {
    const val = it.value ? Math.max(2, Math.round(it.value * diff.enemyAtkMult)) : 0;
    const shd = it.shield ? Math.max(2, Math.round(it.shield * diff.enemyHpMult)) : 0;
    let label = it.label;
    if (it.type === 'attack') label = `${it.label.split(' ')[0]} ${val}`;
    else if (it.type === 'defend') label = `${it.label.split(' ')[0]} 盾${shd}`;
    else if (it.type === 'defend_attack') label = `${it.label.split(' ')[0]} ${val} / 盾${shd}`;
    else if (it.type === 'multi_attack') label = `${it.label.split(' ')[0]} ${val}×${it.hits}`;
    return { ...it, value: val, shield: shd, label };
  });

  state.enemy = {
    id: tpl.id,
    name: tpl.name,
    title: tpl.title,
    sprite: tpl.sprite,
    hp: scaledHp,
    maxHp: scaledHp,
    shield: 0,
    poison: 0,
    weak: 0,
    isBoss: !!tpl.isBoss,
    isElite: !!tpl.isElite,
    intents: scaledIntents,
    intentIndex: 0,
    intent: { ...scaledIntents[0] },
  };

  syncBestStats(state, false);
  startPlayerTurn(state);
}

export function startPlayerTurn(state) {
  const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.standard;
  state.hero.shield = state.relics.includes('frost_charm') ? 4 : 0;
  state.rerollsLeft = diff.rerolls + (state.relics.includes('lucky_reroll') ? 1 : 0);
  state.placedDice = Array(9).fill(null);

  const count = Math.min(5, GAME_CONFIG.baseDiceCount + (state.relics.includes('extra_die') ? 1 : 0));
  state.dice = [];
  for (let i = 0; i < count; i++) {
    state.dice.push({
      id: `d${dieCounter++}`,
      value: rollDieValue(state.relics),
      placedAt: null,
    });
  }
  state.selectedDieId = state.dice[0]?.id || null;
  const floorDef = FLOORS[state.floor - 1];
  state.combatLog = `第 ${state.turn} 回合 · ${floorDef.shortName}（${floorDef.modifierName}）：嵌入相邻骰子触发连携！`;
}

export function rollDieValue(relics = []) {
  let v = Math.floor(Math.random() * 6) + 1;
  if (v === 1 && relics.includes('forge_anvil')) {
    v = 3;
  }
  return v;
}

export function rerollUnplacedDice(state) {
  if (state.screen !== 'battle' || state.paused || state.resolving || state.rerollsLeft <= 0) return false;
  const unplaced = state.dice.filter((d) => d.placedAt === null);
  if (unplaced.length === 0) return false;

  state.rerollsLeft--;
  for (const d of unplaced) {
    d.value = rollDieValue(state.relics);
  }
  if (!state.selectedDieId || !unplaced.some((d) => d.id === state.selectedDieId)) {
    state.selectedDieId = unplaced[0].id;
  }
  state.combatLog = `重掷了 ${unplaced.length} 颗未嵌骰子（剩余重掷 ${state.rerollsLeft} 次）`;
  return true;
}

export function selectDie(state, dieId) {
  if (state.screen !== 'battle' || state.paused || state.resolving) return false;
  const die = state.dice.find((d) => d.id === dieId);
  if (!die) return false;
  if (die.placedAt !== null) {
    unplaceFromCell(state, die.placedAt);
  }
  state.selectedDieId = die.id;
  return true;
}

export function placeDieAtCell(state, dieId, cellIdx) {
  if (state.screen !== 'battle' || state.paused || state.resolving) return false;
  if (cellIdx < 0 || cellIdx >= 9 || !state.board[cellIdx]) return false;
  const die = state.dice.find((d) => d.id === dieId);
  if (!die) return false;

  if (die.placedAt !== null) {
    state.placedDice[die.placedAt] = null;
  }

  const existing = state.placedDice[cellIdx];
  if (existing && existing.id !== die.id) {
    existing.placedAt = null;
  }

  die.placedAt = cellIdx;
  state.placedDice[cellIdx] = die;

  const nextFree = state.dice.find((d) => d.placedAt === null);
  state.selectedDieId = nextFree ? nextFree.id : null;
  return true;
}

export function unplaceFromCell(state, cellIdx) {
  if (state.screen !== 'battle' || state.paused || state.resolving) return false;
  const die = state.placedDice[cellIdx];
  if (!die) return false;
  state.placedDice[cellIdx] = null;
  die.placedAt = null;
  state.selectedDieId = die.id;
  return true;
}

export function getPreviewEvaluation(state) {
  return evaluateBoard(state.board, state.placedDice, state.relics, state.floor);
}

export function applyPlayerResolution(state, evalResult) {
  const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.standard;
  const enemy = state.enemy;
  const hero = state.hero;

  hero.shield += evalResult.totalShield;
  if (evalResult.totalHeal > 0) {
    hero.hp = Math.min(hero.maxHp, hero.hp + evalResult.totalHeal);
  }
  if (evalResult.totalPoison > 0) {
    enemy.poison += evalResult.totalPoison;
  }
  if (evalResult.totalWeaken > 0) {
    enemy.weak += evalResult.totalWeaken;
  }

  let remainingDmg = evalResult.totalDamage;
  let blocked = 0;
  if (enemy.shield > 0 && remainingDmg > 0) {
    blocked = Math.min(enemy.shield, remainingDmg);
    enemy.shield -= blocked;
    remainingDmg -= blocked;
  }
  const hpLost = Math.min(enemy.hp, remainingDmg);
  enemy.hp -= hpLost;

  let poisonTick = 0;
  if (enemy.hp > 0 && enemy.poison > 0) {
    poisonTick = Math.min(enemy.hp, enemy.poison);
    enemy.hp -= poisonTick;
    enemy.poison = Math.max(0, enemy.poison - 1);
  }

  const rawPoints = (hpLost + blocked + poisonTick) * 4 + evalResult.linkCount * 25;
  const turnPoints = Math.round(rawPoints * diff.scoreMult);
  state.score += turnPoints;
  state.totalLinksTriggered += evalResult.linkCount;
  syncBestStats(state, false);

  return {
    totalDamage: evalResult.totalDamage,
    hpLost,
    blocked,
    poisonTick,
    shieldGained: evalResult.totalShield,
    healed: evalResult.totalHeal,
    linkCount: evalResult.linkCount,
    enemyDefeated: enemy.hp <= 0,
  };
}

export function applyEnemyTurn(state) {
  const enemy = state.enemy;
  const hero = state.hero;
  const intent = enemy.intent;

  enemy.shield = 0;
  let totalIncoming = 0;
  let hits = 1;
  let enemyShieldGained = 0;

  if (intent.shield) {
    enemy.shield += intent.shield;
    enemyShieldGained = intent.shield;
  }

  if (intent.type === 'attack' || intent.type === 'defend_attack') {
    totalIncoming = Math.max(1, intent.value - enemy.weak);
  } else if (intent.type === 'multi_attack') {
    hits = intent.hits || 2;
    const perHit = Math.max(1, intent.value - Math.ceil(enemy.weak / 2));
    totalIncoming = perHit * hits;
  }

  let blocked = 0;
  let hpDmg = 0;
  if (totalIncoming > 0) {
    blocked = Math.min(hero.shield, totalIncoming);
    hero.shield -= blocked;
    hpDmg = Math.min(hero.hp, totalIncoming - blocked);
    hero.hp -= hpDmg;
  }

  enemy.weak = Math.max(0, Math.floor(enemy.weak / 2));
  enemy.intentIndex = (enemy.intentIndex + 1) % enemy.intents.length;
  enemy.intent = { ...enemy.intents[enemy.intentIndex] };

  const heroDefeated = hero.hp <= 0;
  if (!heroDefeated) {
    state.turn++;
  } else {
    syncBestStats(state, false);
  }

  return {
    intent,
    totalIncoming,
    hits,
    blocked,
    hpDmg,
    enemyShieldGained,
    heroDefeated,
  };
}

export function handleBattleWon(state) {
  const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.standard;
  state.battlesWon++;
  const clearBonus = state.enemy.isBoss ? 280 : state.enemy.isElite ? 150 : 90;
  const speedBonus = Math.max(0, 60 - state.turn * 10);
  state.score += Math.round((clearBonus + speedBonus) * diff.scoreMult);

  if (state.relics.includes('vampiric_cup')) {
    state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + 6);
  }

  const floorDef = FLOORS[state.floor - 1];
  const isLastBattleOnFloor = state.battleIndex >= floorDef.enemies.length - 1;
  const isFinalFloor = state.floor >= GAME_CONFIG.maxFloors;

  if (isLastBattleOnFloor && isFinalFloor) {
    state.score += Math.round(400 * diff.scoreMult);
    state.screen = 'victory';
    syncBestStats(state, true);
    state.combatLog = `三层地牢全破！最终得分 ${state.score}！`;
    return 'victory';
  }

  syncBestStats(state, false);
  state.rewardChoices = generateRewardChoices(state);
  state.screen = 'reward';
  state.combatLog = isLastBattleOnFloor
    ? `击破第 ${state.floor} 层领主！进入下一层将自动回复 14 点生命！`
    : `战胜 ${state.enemy.name}！选择 1 项构筑奖励继续深入地牢`;
  return 'reward';
}

export function generateRewardChoices(state) {
  const slateIds = Object.keys(SLATES);
  const pickSlateId = slateIds[Math.floor(Math.random() * slateIds.length)];
  const slateDef = SLATES[pickSlateId];
  const highTier = state.enemy.isElite || state.enemy.isBoss || state.floor >= 2;

  const unownedRelics = Object.keys(RELICS).filter((id) => !state.relics.includes(id));
  const choices = [
    {
      kind: 'slate',
      slateType: pickSlateId,
      level: highTier ? 2 : 1,
      iconImg: slateDef.iconImg,
      title: `石板：${slateDef.name}${highTier ? ' Lv.2' : ''}`,
      desc: slateDef.desc(highTier ? 2 : 1),
      tag: '嵌入/升级棋盘',
    },
  ];

  if (unownedRelics.length > 0) {
    const relicId = unownedRelics[Math.floor(Math.random() * unownedRelics.length)];
    const r = RELICS[relicId];
    choices.push({
      kind: 'relic',
      relicId,
      iconImg: r.iconImg,
      title: `遗物：${r.name}`,
      desc: r.desc,
      tag: '永久被动',
    });
  } else {
    const altSlateId = slateIds[(slateIds.indexOf(pickSlateId) + 3) % slateIds.length];
    const s2 = SLATES[altSlateId];
    choices.push({
      kind: 'slate',
      slateType: altSlateId,
      level: 2,
      iconImg: s2.iconImg,
      title: `强化石板：${s2.name} Lv.2`,
      desc: s2.desc(2),
      tag: 'Lv.2 强力石板',
    });
  }

  choices.push({
    kind: 'heal',
    heal: 14,
    maxHpGain: 4,
    iconImg: './assets/icons/icon-siphon.png',
    title: '营火休整',
    desc: '最大生命 +4，并立即回复 14 点生命',
    tag: '续航强化',
  });

  return choices;
}

export function advanceToNextBattle(state) {
  const floorDef = FLOORS[state.floor - 1];
  let nextFloor = state.floor;
  let nextIdx = state.battleIndex + 1;
  let floorChanged = false;
  if (nextIdx >= floorDef.enemies.length) {
    nextFloor++;
    nextIdx = 0;
    floorChanged = true;
    state.hero.maxHp += 4;
    state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + 14);
  }
  state.screen = 'battle';
  setupBattle(state, nextFloor, nextIdx);
  return { floorChanged, floor: nextFloor, battleIndex: nextIdx };
}
