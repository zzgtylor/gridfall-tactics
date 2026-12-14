// ai.js — the enemy brain. Each Hollow, on its turn: if a player unit is in
// range it strikes the weakest one there; otherwise it walks toward the
// nearest player unit and strikes if the walk brought it into range.

import { findPath, manhattan, reachableTiles } from './terrain.js';
import { legalTargets, resolveAttack } from './combat.js';
import { aliveUnits } from './units.js';

// The nearest living player unit to `enemy`, by Manhattan distance.
export function nearestPlayer(units, enemy) {
  let best = null, bestD = Infinity;
  for (const p of aliveUnits(units, 'player')) {
    const d = manhattan(enemy.x, enemy.y, p.x, p.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

// The weakest legal target in range (lowest HP, then lowest max HP).
function pickTarget(units, enemy) {
  const targets = legalTargets(units, enemy);
  if (targets.length === 0) return null;
  targets.sort((a, b) => (a.hp - b.hp) || (a.maxHp - b.maxHp));
  return targets[0];
}

// Walk `enemy` toward `target` as far as its move allows, stopping on the
// reachable tile closest to the target. Returns the tile moved to, or null.
function advance(board, units, enemy, target) {
  const reach = reachableTiles(board, units, enemy);
  let bestTile = null, bestD = Infinity;
  for (const key of reach.keys()) {
    const [x, y] = key.split(',').map(Number);
    if (x === enemy.x && y === enemy.y) continue;
    const d = manhattan(x, y, target.x, target.y);
    if (d < bestD) { bestD = d; bestTile = [x, y]; }
  }
  if (!bestTile) return null;
  // Walk the path so the move reads as a move, not a teleport.
  const path = findPath(board, units, enemy.x, enemy.y, bestTile[0], bestTile[1]);
  if (!path) return null;
  enemy.x = bestTile[0];
  enemy.y = bestTile[1];
  enemy.moved = true;
  return { to: bestTile, path };
}

// One enemy's whole turn. Returns a list of events the game loop animates and
// logs: {type:'move'|'attack', ...}.
export function takeEnemyTurn(board, rng, units, enemy) {
  const events = [];
  const target = nearestPlayer(units, enemy);
  if (!target) return events;
  let victim = pickTarget(units, enemy);
  if (!victim) {
    const moved = advance(board, units, enemy, target);
    if (moved) events.push({ type: 'move', unit: enemy, to: moved.to, path: moved.path });
    victim = pickTarget(units, enemy);
  }
  if (victim) {
    const hit = resolveAttack(board, rng, enemy, victim);
    events.push({ type: 'attack', ...hit });
    enemy.acted = true;
  }
  return events;
}

// Is any enemy able to act right now (used to skip a stalled enemy phase)?
export function anyEnemyCanAct(units) {
  return aliveUnits(units, 'enemy').some((e) => !e.acted);
}
