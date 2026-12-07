// 骰子地牢 (Dice Delve) — 游戏状态机与战斗结算逻辑
import { FLOORS, RELICS, SLATES, createStarterBoard } from './data.js';
import { evaluateBoard } from './synergy.js';

export const GAME_CONFIG = {
  version: '0.1.0-p0',
  maxFloors: 1, // P0 先完整开放第 1 层 5 场战斗；P1 扩展全部 3 层 15 场 + 难度曲线
  baseHeroHp: 42,
  baseDiceCount: 4,
  baseRerolls: 2,
};

let dieCounter = 1;

export function createInitialState() {
  return {
    screen: 'start', // 'start' | 'battle' | 'reward' | 'victory' | 'defeat'
    floor: 1,
    battleIndex: 0, // 0..4
    turn: 1,
    score: 0,
    totalLinksTriggered: 0,
    battlesWon: 0,
    hero: {
      hp: GAME_CONFIG.baseHeroHp,
      maxHp: GAME_CONFIG.baseHeroHp,
      shield: 0,
    },
    enemy: null,
    board: createStarterBoard(),
    relics: [],
    dice: [],
    placedDice: Array(9).fill(null),
    selectedDieId: null,
    cursorCell: 4,
    rerollsLeft: GAME_CONFIG.baseRerolls,
    resolving: false,
    rewardChoices: [],
    pendingSlate: null, // 选择新石板后等待点击 3x3 棋盘安装
    combatLog: '把骰子嵌进相邻石板，触发连携加成！',
  };
}

export function startNewRun(state) {
  const fresh = createInitialState();
  Object.assign(state, fresh);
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

  const floorDef = FLOORS[floorNum - 1];
  const tpl = floorDef.enemies[battleIdx];
  state.enemy = {
    id: tpl.id,
    name: tpl.name,
    title: tpl.title,
    sprite: tpl.sprite,
    hp: tpl.hp,
    maxHp: tpl.hp,
    shield: 0,
    poison: 0,
    weak: 0,
    isBoss: !!tpl.isBoss,
    isElite: !!tpl.isElite,
    intents: tpl.intents,
    intentIndex: 0,
    intent: { ...tpl.intents[0] },
  };

  startPlayerTurn(state);
}

export function startPlayerTurn(state) {
  state.hero.shield = state.relics.includes('frost_charm') ? 4 : 0;
  state.rerollsLeft = GAME_CONFIG.baseRerolls + (state.relics.includes('lucky_reroll') ? 1 : 0);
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
  state.combatLog = `第 ${state.turn} 回合：点击或拖拽骰子嵌入石板，邻接同点/顺子触发连携！`;
}

export function rollDieValue(relics = []) {
  let v = Math.floor(Math.random() * 6) + 1;
  if (v === 1 && relics.includes('forge_anvil')) {
    v = 3;
  }
  return v;
}

export function rerollUnplacedDice(state) {
  if (state.screen !== 'battle' || state.resolving || state.rerollsLeft <= 0) return false;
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
  if (state.screen !== 'battle' || state.resolving) return false;
  const die = state.dice.find((d) => d.id === dieId);
  if (!die) return false;
  // 若点到已嵌入棋盘的骰子，先将其取回
  if (die.placedAt !== null) {
    unplaceFromCell(state, die.placedAt);
  }
  state.selectedDieId = die.id;
  return true;
}

export function placeDieAtCell(state, dieId, cellIdx) {
  if (state.screen !== 'battle' || state.resolving) return false;
  if (cellIdx < 0 || cellIdx >= 9 || !state.board[cellIdx]) return false;
  const die = state.dice.find((d) => d.id === dieId);
  if (!die) return false;

  // 如果该骰子已在其他格子，先清掉原位置
  if (die.placedAt !== null) {
    state.placedDice[die.placedAt] = null;
  }

  // 如果目标格子已有别的骰子，把旧骰子退回托盘
  const existing = state.placedDice[cellIdx];
  if (existing && existing.id !== die.id) {
    existing.placedAt = null;
  }

  die.placedAt = cellIdx;
  state.placedDice[cellIdx] = die;

  // 自动选中下一颗未嵌入的骰子，让操作极度顺滑
  const nextFree = state.dice.find((d) => d.placedAt === null);
  state.selectedDieId = nextFree ? nextFree.id : null;
  return true;
}

export function unplaceFromCell(state, cellIdx) {
  if (state.screen !== 'battle' || state.resolving) return false;
  const die = state.placedDice[cellIdx];
  if (!die) return false;
  state.placedDice[cellIdx] = null;
  die.placedAt = null;
  state.selectedDieId = die.id;
  return true;
}

export function getPreviewEvaluation(state) {
  return evaluateBoard(state.board, state.placedDice, state.relics);
}

export function applyPlayerResolution(state, evalResult) {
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

  // 伤害先扣敌人护盾，再扣生命
  let remainingDmg = evalResult.totalDamage;
  let blocked = 0;
  if (enemy.shield > 0 && remainingDmg > 0) {
    blocked = Math.min(enemy.shield, remainingDmg);
    enemy.shield -= blocked;
    remainingDmg -= blocked;
  }
  const hpLost = Math.min(enemy.hp, remainingDmg);
  enemy.hp -= hpLost;

  // 毒伤结算（无视护盾）
  let poisonTick = 0;
  if (enemy.hp > 0 && enemy.poison > 0) {
    poisonTick = Math.min(enemy.hp, enemy.poison);
    enemy.hp -= poisonTick;
    enemy.poison = Math.max(0, enemy.poison - 1);
  }

  // 计分：伤害 + 连携奖励
  const turnPoints = (hpLost + blocked + poisonTick) * 4 + evalResult.linkCount * 25;
  state.score += turnPoints;
  state.totalLinksTriggered += evalResult.linkCount;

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
    const raw = Math.max(1, intent.value - enemy.weak);
    totalIncoming = raw;
  } else if (intent.type === 'multi_attack') {
    hits = intent.hits || 2;
    const perHit = Math.max(1, intent.value - Math.ceil(enemy.weak / 2));
    totalIncoming = perHit * hits;
  }

  // 护盾先抵挡
  let blocked = 0;
  let hpDmg = 0;
  if (totalIncoming > 0) {
    blocked = Math.min(hero.shield, totalIncoming);
    hero.shield -= blocked;
    hpDmg = Math.min(hero.hp, totalIncoming - blocked);
    hero.hp -= hpDmg;
  }

  // 敌人虚弱衰减，切换下一个意图
  enemy.weak = Math.max(0, Math.floor(enemy.weak / 2));
  enemy.intentIndex = (enemy.intentIndex + 1) % enemy.intents.length;
  enemy.intent = { ...enemy.intents[enemy.intentIndex] };

  const heroDefeated = hero.hp <= 0;
  if (!heroDefeated) {
    state.turn++;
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
  state.battlesWon++;
  const clearBonus = state.enemy.isBoss ? 250 : state.enemy.isElite ? 140 : 80;
  const speedBonus = Math.max(0, 60 - state.turn * 10);
  state.score += clearBonus + speedBonus;

  if (state.relics.includes('vampiric_cup')) {
    state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + 6);
  }

  const floorDef = FLOORS[state.floor - 1];
  const isLastBattleOnFloor = state.battleIndex >= floorDef.enemies.length - 1;
  const isFinalFloor = state.floor >= GAME_CONFIG.maxFloors;

  if (isLastBattleOnFloor && isFinalFloor) {
    state.score += 300;
    state.screen = 'victory';
    state.combatLog = `恭喜通关！最终得分 ${state.score}！`;
    return 'victory';
  }

  // 生成战后 3 选 1 构筑奖励
  state.rewardChoices = generateRewardChoices(state);
  state.screen = 'reward';
  state.combatLog = `战胜 ${state.enemy.name}！选择 1 项构筑奖励继续深入地牢`;
  return 'reward';
}

export function generateRewardChoices(state) {
  const slateIds = Object.keys(SLATES);
  const pickSlateId = slateIds[Math.floor(Math.random() * slateIds.length)];
  const slateDef = SLATES[pickSlateId];

  const unownedRelics = Object.keys(RELICS).filter((id) => !state.relics.includes(id));
  const choices = [
    {
      kind: 'slate',
      slateType: pickSlateId,
      level: state.enemy.isElite || state.enemy.isBoss ? 2 : 1,
      icon: slateDef.icon,
      title: `石板：${slateDef.name}`,
      desc: slateDef.desc(state.enemy.isElite || state.enemy.isBoss ? 2 : 1),
      tag: '嵌入/替换棋盘',
    },
  ];

  if (unownedRelics.length > 0) {
    const relicId = unownedRelics[Math.floor(Math.random() * unownedRelics.length)];
    const r = RELICS[relicId];
    choices.push({
      kind: 'relic',
      relicId,
      icon: r.icon,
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
      icon: s2.icon,
      title: `强化石板：${s2.name} Lv.2`,
      desc: s2.desc(2),
      tag: 'Lv.2 强力石板',
    });
  }

  choices.push({
    kind: 'heal',
    heal: 12,
    maxHpGain: 4,
    icon: '🏕️',
    title: '营火休整',
    desc: '最大生命 +4，并立即回复 12 点生命',
    tag: '续航强化',
  });

  return choices;
}

export function advanceToNextBattle(state) {
  const floorDef = FLOORS[state.floor - 1];
  let nextFloor = state.floor;
  let nextIdx = state.battleIndex + 1;
  if (nextIdx >= floorDef.enemies.length) {
    nextFloor++;
    nextIdx = 0;
  }
  state.screen = 'battle';
  setupBattle(state, nextFloor, nextIdx);
}
