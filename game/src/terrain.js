// terrain.js — the board: parsing a mission map, asking what a tile is, and
// finding where a unit can walk (BFS with per-terrain move costs).

import { COLS, ROWS, TERRAIN } from './config.js';

export function inBounds(x, y) {
  return x >= 0 && x < COLS && y >= 0 && y < ROWS;
}

// Parse a mission's 9 strings of 12 glyphs into a 2D array of terrain keys.
export function parseMap(rows) {
  return rows.map((row) => row.split('').map((g) => (TERRAIN[g] ? g : '.')));
}

export function terrainAt(board, x, y) {
  if (!inBounds(x, y)) return null;
  return TERRAIN[board[y][x]];
}

export function isHighGround(board, x, y) {
  return inBounds(x, y) && board[y][x] === 'H';
}

export function isBrush(board, x, y) {
  return inBounds(x, y) && board[y][x] === 'B';
}

export function isBlocked(board, x, y) {
  if (!inBounds(x, y)) return true;
  return TERRAIN[board[y][x]].blocks;
}

// Chebyshev distance (diagonal steps count as 1): used for attack ranges.
export function cheb(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

// Manhattan distance: used for movement and "nearest unit" measures.
export function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// All tiles a unit can reach with `move` points, as a Map "x,y" -> cost paid.
// Rubble is impassable; water costs 2; occupied tiles cannot be entered (the
// unit's own tile is free). Returns the reachable set including the start.
export function reachableTiles(board, units, unit) {
  const occupied = new Set();
  for (const u of units) {
    if (u.alive && u.id !== unit.id) occupied.add(`${u.x},${u.y}`);
  }
  const best = new Map();
  best.set(`${unit.x},${unit.y}`, 0);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length > 0) {
    // Cheapest first: the queue is small, a linear scan is fine.
    let bi = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].cost < queue[bi].cost) bi = i;
    const cur = queue.splice(bi, 1)[0];
    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny) || isBlocked(board, nx, ny)) continue;
      if (occupied.has(`${nx},${ny}`)) continue;
      const step = TERRAIN[board[ny][nx]].moveCost;
      const nc = cur.cost + step;
      if (nc > unit.move) continue;
      const key = `${nx},${ny}`;
      if (best.has(key) && best.get(key) <= nc) continue;
      best.set(key, nc);
      queue.push({ x: nx, y: ny, cost: nc });
    }
  }
  return best;
}

// A shortest 4-direction path from (sx, sy) to (tx, ty) avoiding rubble and
// occupied tiles (the target tile itself may be occupied). Returns an array of
// [x, y] steps, or null when unreachable.
export function findPath(board, units, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [];
  const occupied = new Set();
  for (const u of units) {
    if (u.alive && !(u.x === sx && u.y === sy)) occupied.add(`${u.x},${u.y}`);
  }
  const prev = new Map();
  const seen = new Set([`${sx},${sy}`]);
  const queue = [[sx, sy]];
  while (queue.length > 0) {
    const [cx, cy] = queue.shift();
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      const key = `${nx},${ny}`;
      if (seen.has(key) || !inBounds(nx, ny) || isBlocked(board, nx, ny)) continue;
      if (occupied.has(key) && !(nx === tx && ny === ty)) continue;
      seen.add(key);
      prev.set(key, [cx, cy]);
      if (nx === tx && ny === ty) {
        const path = [[tx, ty]];
        let cur = [cx, cy];
        while (!(cur[0] === sx && cur[1] === sy)) {
          path.unshift(cur);
          cur = prev.get(`${cur[0]},${cur[1]}`);
        }
        return path;
      }
      queue.push([nx, ny]);
    }
  }
  return null;
}
