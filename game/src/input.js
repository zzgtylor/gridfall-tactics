// input.js — mouse and keyboard, nothing else. It turns pointer positions into
// board tiles and key presses into commands, then hands them to main.js, which
// owns every state transition. No game logic lives here.

import { COLS, ROWS, TILE } from './config.js';

// Convert a pointer event on the canvas to a board tile, accounting for the
// canvas being CSS-scaled. Returns [x, y] or null when off the board.
export function eventToTile(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const sx = canvas.width / rect.width;
  const sy = canvas.height / rect.height;
  const px = (event.clientX - rect.left) * sx;
  const py = (event.clientY - rect.top) * sy;
  const x = Math.floor(px / TILE);
  const y = Math.floor(py / TILE);
  if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return null;
  return [x, y];
}

// Wire the canvas and the keyboard. `api` is the command surface main.js
// provides: onTileClick(x, y), onTileHover(x, y), onKey(command).
// Returns a cleanup function.
export function createInput(canvas, api) {
  const onClick = (event) => {
    const tile = eventToTile(canvas, event);
    if (tile) api.onTileClick(tile[0], tile[1]);
  };
  const onMove = (event) => {
    const tile = eventToTile(canvas, event);
    api.onTileHover(tile ? tile[0] : -1, tile ? tile[1] : -1);
  };
  const onLeave = () => api.onTileHover(-1, -1);
  const onContext = (event) => {
    event.preventDefault();
    api.onKey('cancel');
  };
  const onKey = (event) => {
    if (event.target && (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA')) return;
    const k = event.key.toLowerCase();
    const map = {
      m: 'move', a: 'attack', q: 'ability', w: 'wait', e: 'endturn',
      u: 'undo', escape: 'cancel', enter: 'confirm',
    };
    if (k >= '1' && k <= '4') { api.onSelectIndex(Number(k) - 1); return; }
    if (map[k]) { event.preventDefault(); api.onKey(map[k]); }
  };
  canvas.addEventListener('click', onClick);
  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('mouseleave', onLeave);
  canvas.addEventListener('contextmenu', onContext);
  window.addEventListener('keydown', onKey);
  return () => {
    canvas.removeEventListener('click', onClick);
    canvas.removeEventListener('mousemove', onMove);
    canvas.removeEventListener('mouseleave', onLeave);
    canvas.removeEventListener('contextmenu', onContext);
    window.removeEventListener('keydown', onKey);
  };
}
