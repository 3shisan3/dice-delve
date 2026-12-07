// 骰子地牢 (Dice Delve) — 邻接连携计算引擎（纯函数，供实时预览与结算复用）
import { SLATES } from './data.js';

export const ADJ_PAIRS = [
  [0, 1], [1, 2],
  [3, 4], [4, 5],
  [6, 7], [7, 8],
  [0, 3], [3, 6],
  [1, 4], [4, 7],
  [2, 5], [5, 8],
];

export function getNeighbors(idx) {
  const r = Math.floor(idx / 3);
  const c = idx % 3;
  const out = [];
  if (r > 0) out.push((r - 1) * 3 + c);
  if (r < 2) out.push((r + 1) * 3 + c);
  if (c > 0) out.push(r * 3 + (c - 1));
  if (c < 2) out.push(r * 3 + (c + 1));
  return out;
}

/**
 * 计算当前 3x3 棋盘所有石板的输出与邻接连携
 * @param {Array<{type:string, level:number}|null>} board 长度 9
 * @param {Array<{id:string, value:number}|null>} placedDice 长度 9
 * @param {string[]} relics 遗物 ID 列表
 * @param {number} floor 当前地牢层数 (1..3)
 */
export function evaluateBoard(board, placedDice, relics = [], floor = 1) {
  const hasRelic = (id) => relics.includes(id);

  // 每个格子的基础输出与加成记录
  const cells = Array.from({ length: 9 }, (_, i) => {
    const slate = board[i];
    const die = placedDice[i];
    if (!slate || !die) {
      return {
        index: i,
        active: false,
        damage: 0,
        shield: 0,
        poison: 0,
        heal: 0,
        weaken: 0,
        bonus: 0,
        tags: [],
      };
    }

    const v = die.value;
    const lv = slate.level || 1;
    let damage = 0;
    let shield = 0;
    let poison = 0;
    let heal = 0;
    let weaken = 0;

    switch (slate.type) {
      case 'blade':
        damage = v + (lv === 1 ? 1 : 3);
        break;
      case 'shield':
        shield = v + (lv === 1 ? 1 : 3);
        break;
      case 'prism':
        damage = v;
        break;
      case 'venom':
        damage = Math.ceil(v / 2);
        poison = v + (lv === 1 ? 0 : 2) + (hasRelic('venom_fang') ? 2 : 0);
        break;
      case 'forge':
        shield = v;
        break;
      case 'siphon':
        damage = v;
        break;
      case 'frost':
        shield = v;
        weaken = Math.ceil(v / 2) + (lv === 1 ? 0 : 1);
        break;
      case 'bolt':
        damage = v;
        break;
      default:
        damage = v;
    }

    return {
      index: i,
      active: true,
      slateType: slate.type,
      role: SLATES[slate.type]?.role || 'attack',
      value: v,
      level: lv,
      damage,
      shield,
      poison,
      heal,
      weaken,
      bonus: 0,
      tags: [],
    };
  });

  const links = [];
  let seqBonusShield = 0;

  // 1. 邻接骰子关系：同点共振 & 顺子导流
  const twinBonus = hasRelic('twin_mirror') ? 6 : 3;
  for (const [a, b] of ADJ_PAIRS) {
    const ca = cells[a];
    const cb = cells[b];
    if (!ca.active || !cb.active) continue;

    if (ca.value === cb.value) {
      applyPrimaryBonus(ca, twinBonus);
      applyPrimaryBonus(cb, twinBonus);
      ca.bonus += twinBonus;
      cb.bonus += twinBonus;
      ca.tags.push(`共振+${twinBonus}`);
      cb.tags.push(`共振+${twinBonus}`);
      links.push({
        a,
        b,
        kind: 'twin',
        label: `共振+${twinBonus}`,
        color: '#fbbf24',
      });
    } else if (Math.abs(ca.value - cb.value) === 1) {
      applyPrimaryBonus(ca, 2);
      applyPrimaryBonus(cb, 2);
      ca.bonus += 2;
      cb.bonus += 2;
      seqBonusShield += 1;
      ca.tags.push('顺流+2');
      cb.tags.push('顺流+2');
      links.push({
        a,
        b,
        kind: 'seq',
        label: '顺流+2',
        color: '#38bdf8',
      });
    }
  }

  // 2. 石板专属邻接光环（棱镜 / 增幅 / 连锁雷 / 汲魂）
  for (let i = 0; i < 9; i++) {
    const src = cells[i];
    if (!src.active) continue;
    const neighbors = getNeighbors(i).filter((n) => cells[n].active);

    if (src.slateType === 'prism' && neighbors.length > 0) {
      const amp = src.level === 1 ? 3 : 5;
      for (const n of neighbors) {
        const dst = cells[n];
        applyPrimaryBonus(dst, amp);
        dst.bonus += amp;
        dst.tags.push(`棱镜+${amp}`);
        if (!links.some((l) => (l.a === Math.min(i, n) && l.b === Math.max(i, n)))) {
          links.push({
            a: Math.min(i, n),
            b: Math.max(i, n),
            kind: 'aura',
            label: `棱镜+${amp}`,
            color: '#c084fc',
          });
        }
      }
    } else if (src.slateType === 'forge' && neighbors.length > 0) {
      const atkAmp = src.level === 1 ? 3 : 4;
      const defAmp = src.level === 1 ? 2 : 3;
      for (const n of neighbors) {
        const dst = cells[n];
        if (dst.damage > 0) {
          dst.damage += atkAmp;
          dst.bonus += atkAmp;
          dst.tags.push(`增幅+${atkAmp}`);
        } else {
          dst.shield += defAmp;
          dst.bonus += defAmp;
          dst.tags.push(`增幅+${defAmp}`);
        }
        if (!links.some((l) => (l.a === Math.min(i, n) && l.b === Math.max(i, n)))) {
          links.push({
            a: Math.min(i, n),
            b: Math.max(i, n),
            kind: 'aura',
            label: `增幅`,
            color: '#fb923c',
          });
        }
      }
    } else if (src.slateType === 'bolt' && neighbors.length > 0) {
      const perLink = src.level === 1 ? 3 : 4;
      const extra = neighbors.length * perLink;
      src.damage += extra;
      src.bonus += extra;
      src.tags.push(`雷链+${extra}`);
      for (const n of neighbors) {
        if (!links.some((l) => (l.a === Math.min(i, n) && l.b === Math.max(i, n)))) {
          links.push({
            a: Math.min(i, n),
            b: Math.max(i, n),
            kind: 'aura',
            label: `雷链+${perLink}`,
            color: '#facc15',
          });
        }
      }
    } else if (src.slateType === 'siphon' && neighbors.length > 0) {
      const healAmt = Math.ceil(src.value / 2) + (src.level === 1 ? 1 : 2);
      src.heal += healAmt;
      src.bonus += healAmt;
      src.tags.push(`汲魂+${healAmt}`);
      for (const n of neighbors) {
        if (!links.some((l) => (l.a === Math.min(i, n) && l.b === Math.max(i, n)))) {
          links.push({
            a: Math.min(i, n),
            b: Math.max(i, n),
            kind: 'aura',
            label: `汲魂`,
            color: '#34d399',
          });
        }
      }
    }
  }

  // 2.5 地牢层级场地规则
  if (floor === 2 && cells[4].active) {
    applyPrimaryBonus(cells[4], 2);
    cells[4].bonus += 2;
    cells[4].tags.push('锻炉+2');
  }

  let totalDamage = 0;
  let totalShield = seqBonusShield;
  let totalPoison = 0;
  let totalHeal = 0;
  let totalWeaken = 0;
  let placedCount = 0;

  for (const c of cells) {
    if (!c.active) continue;
    placedCount++;
    totalDamage += c.damage;
    totalShield += c.shield;
    totalPoison += c.poison;
    totalHeal += c.heal;
    totalWeaken += c.weaken;
  }

  const linkCount = links.length;
  const floorVoidBonus = floor === 3 ? linkCount : 0;
  const synergyBonusDamage = (hasRelic('synergy_core') ? linkCount * 2 : 0) + floorVoidBonus;
  totalDamage += synergyBonusDamage;

  return {
    cells,
    links,
    linkCount,
    placedCount,
    totalDamage,
    totalShield,
    totalPoison,
    totalHeal,
    totalWeaken,
    synergyBonusDamage,
  };
}

function applyPrimaryBonus(cell, amount) {
  if (cell.role === 'defense' || (cell.shield > 0 && cell.damage === 0)) {
    cell.shield += amount;
  } else {
    cell.damage += amount;
  }
}
