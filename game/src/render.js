// render.js — everything the board shows, drawn on one canvas: terrain, range
// overlays, units with their silhouettes and HP bars, and floating numbers.
// The overlay never covers the board: it is translucent colour on the tiles.

import { COLS, ROWS, TILE, tileHash } from './config.js';

// Draw one unit's silhouette at (cx, cy) with radius r, in its own colour.
// Player classes and enemy classes are distinct shapes on purpose.
export function drawUnitShape(ctx, unit, cx, cy, r) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = unit.color;
  ctx.strokeStyle = unit.dark;
  ctx.lineWidth = 2;
  switch (unit.shape) {
    case 'shield': { // Vanguard: a shield with a sword slash
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.85, -r * 0.5);
      ctx.lineTo(r * 0.7, r * 0.6);
      ctx.quadraticCurveTo(0, r * 1.05, -r * 0.7, r * 0.6);
      ctx.lineTo(-r * 0.85, -r * 0.5);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-r * 0.45, r * 0.5); ctx.lineTo(r * 0.45, -r * 0.55); ctx.stroke();
      break;
    }
    case 'bow': { // Ranger: a circle with a bow arc
      ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(r * 0.25, 0, r * 0.55, -Math.PI * 0.55, Math.PI * 0.55); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(r * 0.25 - r * 0.45, -r * 0.5); ctx.lineTo(r * 0.25 - r * 0.45, r * 0.5); ctx.stroke();
      break;
    }
    case 'diamond': { // Arcanist: a diamond with an ember core
      ctx.beginPath();
      ctx.moveTo(0, -r); ctx.lineTo(r * 0.8, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.8, 0);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'cross': { // Mendicant: a circle with a lantern cross
      ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -r * 0.45); ctx.lineTo(0, r * 0.45); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r * 0.45, 0); ctx.lineTo(r * 0.45, 0); ctx.stroke();
      break;
    }
    case 'square': { // Grunt: a jagged square
      ctx.beginPath();
      ctx.moveTo(-r * 0.8, -r * 0.8); ctx.lineTo(r * 0.8, -r * 0.8); ctx.lineTo(r * 0.6, 0);
      ctx.lineTo(r * 0.8, r * 0.8); ctx.lineTo(-r * 0.8, r * 0.8); ctx.lineTo(-r * 0.6, 0);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2b0d0d';
      ctx.beginPath(); ctx.arc(-r * 0.25, -r * 0.15, r * 0.12, 0, Math.PI * 2); ctx.arc(r * 0.25, -r * 0.15, r * 0.12, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'triangle': { // Skirmisher: a sharp triangle
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.95); ctx.lineTo(r * 0.85, r * 0.7); ctx.lineTo(-r * 0.85, r * 0.7);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2b1503';
      ctx.beginPath(); ctx.arc(0, r * 0.1, r * 0.22, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'hexagon': { // Brute: a heavy hexagon
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd9d9';
      ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.15, r * 0.13, 0, Math.PI * 2); ctx.arc(r * 0.3, -r * 0.15, r * 0.13, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-r * 0.35, r * 0.25, r * 0.7, r * 0.12);
      break;
    }
    default: {
      ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawTerrainTile(ctx, board, x, y) {
  const px = x * TILE, py = y * TILE;
  const g = board[y][x];
  const shade = tileHash(x, y) * 10 - 5;
  if (g === 'W') {
    ctx.fillStyle = '#274b6d';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(140,200,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 8, py + TILE / 2 - 6);
    ctx.quadraticCurveTo(px + TILE / 2, py + TILE / 2 + 4, px + TILE - 8, py + TILE / 2 - 6);
    ctx.moveTo(px + 8, py + TILE / 2 + 8);
    ctx.quadraticCurveTo(px + TILE / 2, py + TILE / 2 + 16, px + TILE - 8, py + TILE / 2 + 8);
    ctx.stroke();
    return;
  }
  if (g === 'R') {
    ctx.fillStyle = '#2c2f36';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = '#454a55';
    ctx.fillRect(px + 10, py + 12, 20, 16);
    ctx.fillRect(px + 36, py + 30, 18, 14);
    ctx.fillRect(px + 12, py + 40, 16, 12);
    return;
  }
  if (g === 'H') {
    ctx.fillStyle = `rgb(${139 + shade}, ${128 + shade}, ${84 + shade})`;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(255,240,180,0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
    ctx.fillStyle = 'rgba(255,240,180,0.7)';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('▲', px + 6, py + 18);
    return;
  }
  // Stone base, with brush tufts on top when the tile is brush.
  ctx.fillStyle = `rgb(${58 + shade}, ${63 + shade}, ${74 + shade})`;
  ctx.fillRect(px, py, TILE, TILE);
  if (g === 'B') {
    ctx.strokeStyle = '#4d8a4d';
    ctx.lineWidth = 2;
    for (const [ox, oy] of [[16, 40], [32, 46], [48, 38]]) {
      ctx.beginPath();
      ctx.moveTo(px + ox, py + oy);
      ctx.lineTo(px + ox - 5, py + oy - 12);
      ctx.moveTo(px + ox, py + oy);
      ctx.lineTo(px + ox, py + oy - 14);
      ctx.moveTo(px + ox, py + oy);
      ctx.lineTo(px + ox + 5, py + oy - 12);
      ctx.stroke();
    }
  }
}

function drawHpBar(ctx, unit, cx, topY) {
  const w = 44, h = 6;
  const x = cx - w / 2;
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(x - 1, topY - 1, w + 2, h + 2);
  ctx.fillStyle = '#3a0d0d';
  ctx.fillRect(x, topY, w, h);
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#58c96b' : frac > 0.25 ? '#e0b84f' : '#e05a4f';
  ctx.fillRect(x, topY, w * frac, h);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${unit.hp}/${unit.maxHp}`, cx, topY - 4);
}

// The whole board. `view` carries everything the renderer needs; it never
// mutates game state.
export function drawBoard(ctx, view) {
  const { board, units } = view;
  ctx.clearRect(0, 0, COLS * TILE, ROWS * TILE);
  // Terrain.
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) drawTerrainTile(ctx, board, x, y);
  }
  // Grid lines.
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= COLS; x++) {
    ctx.beginPath(); ctx.moveTo(x * TILE, 0); ctx.lineTo(x * TILE, ROWS * TILE); ctx.stroke();
  }
  for (let y = 0; y <= ROWS; y++) {
    ctx.beginPath(); ctx.moveTo(0, y * TILE); ctx.lineTo(COLS * TILE, y * TILE); ctx.stroke();
  }
  // Range overlays: move (blue), attack (red), AoE (orange). Translucent so
  // the board always shows through.
  if (view.moveTiles) {
    ctx.fillStyle = 'rgba(70,140,255,0.32)';
    for (const key of view.moveTiles.keys()) {
      const [x, y] = key.split(',').map(Number);
      ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
    }
  }
  if (view.attackTiles) {
    ctx.fillStyle = 'rgba(255,70,60,0.30)';
    for (const key of view.attackTiles) {
      const [x, y] = key.split(',').map(Number);
      ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
    }
  }
  if (view.healTiles) {
    ctx.fillStyle = 'rgba(90,220,120,0.32)';
    for (const key of view.healTiles) {
      const [x, y] = key.split(',').map(Number);
      ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
    }
  }
  if (view.aoeTiles) {
    ctx.fillStyle = 'rgba(255,150,30,0.45)';
    for (const key of view.aoeTiles) {
      const [x, y] = key.split(',').map(Number);
      ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
    }
  }
  // Hovered tile outline.
  if (view.hover && view.hover[0] >= 0) {
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.strokeRect(view.hover[0] * TILE + 2, view.hover[1] * TILE + 2, TILE - 4, TILE - 4);
  }
  // Units, in row order so lower units draw over higher ones.
  const sorted = [...units].filter((u) => u.alive).sort((a, b) => a.y - b.y);
  for (const u of sorted) {
    const cx = (u.rx ?? u.x * TILE + TILE / 2);
    const cy = (u.ry ?? u.y * TILE + TILE / 2);
    const isSel = view.selected && view.selected.id === u.id;
    // Side ring + selection ring.
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fillStyle = u.side === 'player' ? 'rgba(120,180,255,0.25)' : 'rgba(255,80,60,0.22)';
    ctx.fill();
    if (isSel) {
      ctx.strokeStyle = '#ffd94f';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, 27, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.strokeStyle = u.side === 'player' ? 'rgba(255,255,255,0.5)' : 'rgba(255,120,100,0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.stroke();
    }
    drawUnitShape(ctx, u, cx, cy, 17);
    // Acted / moved dimming: a unit that already acted gets a grey veil.
    if (u.side === 'player' && u.acted) {
      ctx.fillStyle = 'rgba(20,20,25,0.45)';
      ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.fill();
    }
    // Cooldown pip and shield icon.
    if (u.abilityCd > 0) {
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.arc(cx + 18, cy - 18, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(u.abilityCd), cx + 18, cy - 15);
    }
    if (u.shieldTurns > 0) {
      // Small shield mark for Shield Wall.
      ctx.fillStyle = '#9fc4ff';
      ctx.beginPath();
      ctx.moveTo(cx - 18, cy - 24);
      ctx.lineTo(cx - 10, cy - 22);
      ctx.lineTo(cx - 11, cy - 14);
      ctx.quadraticCurveTo(cx - 14, cy - 10, cx - 18, cy - 8);
      ctx.quadraticCurveTo(cx - 22, cy - 10, cx - 25, cy - 14);
      ctx.lineTo(cx - 26, cy - 22);
      ctx.closePath();
      ctx.fill();
    }
    drawHpBar(ctx, u, cx, cy - 34);
  }
  // Floating numbers: damage red, heals green, misses grey.
  ctx.textAlign = 'center';
  for (const f of view.floaters || []) {
    ctx.globalAlpha = Math.max(0, f.ttl / f.maxTtl);
    ctx.font = 'bold 18px sans-serif';
    ctx.fillStyle = f.kind === 'heal' ? '#7be495' : f.kind === 'miss' ? '#cfcfcf' : f.kind === 'buff' ? '#ffd94f' : '#ff8a7a';
    ctx.fillText(f.text, f.x, f.y);
    ctx.globalAlpha = 1;
  }
}
