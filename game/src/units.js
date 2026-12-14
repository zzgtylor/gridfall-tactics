// units.js — making units and asking questions about them: who is alive, who
// can still act, what a unit's defence is on the tile it stands on.

import { ENEMY_CLASSES, PLAYER_CLASSES, SHIELD_WALL_DEF } from './config.js';
import { isBrush, isHighGround } from './terrain.js';

let nextId = 1;

export function makePlayerUnit(cls, x, y, index) {
  const def = PLAYER_CLASSES[cls];
  return {
    id: `p${nextId++}`, side: 'player', cls, name: def.name,
    x, y, hp: def.hp, maxHp: def.hp, move: def.move,
    range: [...def.range], dmg: [...def.dmg], def: def.def,
    shape: def.shape, color: def.color, dark: def.dark,
    moved: false, acted: false, abilityCd: 0, shieldTurns: 0,
    moveFrom: null, alive: true, order: index,
  };
}

export function makeEnemyUnit(cls, x, y, index) {
  const def = ENEMY_CLASSES[cls];
  return {
    id: `e${nextId++}`, side: 'enemy', cls, name: def.name,
    x, y, hp: def.hp, maxHp: def.hp, move: def.move,
    range: [...def.range], dmg: [...def.dmg], def: def.def,
    shape: def.shape, color: def.color, dark: def.dark,
    moved: false, acted: false, abilityCd: 0, shieldTurns: 0,
    moveFrom: null, alive: true, order: index,
  };
}

export function resetUnitIds() {
  nextId = 1;
}

export function aliveUnits(units, side) {
  return units.filter((u) => u.alive && (!side || u.side === side));
}

export function unitAt(units, x, y) {
  return units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

export function canAct(unit) {
  return unit.alive && !unit.acted;
}

export function canMove(unit) {
  return unit.alive && !unit.moved;
}

// Defence of `unit` against an attacker standing at (ax, ay): base defence,
// +1 for brush, +1 for high ground when the attacker is lower, +2 while
// Shield Wall holds.
export function defenceOf(board, unit, ax, ay) {
  let d = unit.def;
  if (isBrush(board, unit.x, unit.y)) d += 1;
  if (isHighGround(board, unit.x, unit.y) && !isHighGround(board, ax, ay)) d += 1;
  if (unit.shieldTurns > 0) d += SHIELD_WALL_DEF;
  return d;
}

// Start-of-turn housekeeping for one unit: cooldowns tick down, Shield Wall
// wears off after the turn it was raised for.
export function startTurn(unit) {
  unit.moved = false;
  unit.acted = false;
  unit.moveFrom = null;
  if (unit.abilityCd > 0) unit.abilityCd -= 1;
  if (unit.shieldTurns > 0) unit.shieldTurns -= 1;
}
