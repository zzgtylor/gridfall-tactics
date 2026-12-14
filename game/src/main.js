// main.js — the game itself: state, turn flow, UI wiring, and the win/lose
// path. Rendering lives in render.js, fighting maths in combat.js, the enemy
// brain in ai.js; this file is the conductor between them.

import { COLS, ROWS, TILE, MISSIONS, PLAYER_CLASSES, SQUAD_ORDER, HEAL_BASIC } from './config.js';
import { parseMap, reachableTiles, inBounds } from './terrain.js';
import {
  makePlayerUnit, makeEnemyUnit, resetUnitIds, aliveUnits, unitAt,
  canAct, canMove, startTurn,
} from './units.js';
import {
  damagePreview, hitChance, inActionRange, legalTargets, resolveAttack,
  splashDamage, resolveFireball, resolveHeal, resolveMassHeal, fireballTiles, roll,
} from './combat.js';
import { takeEnemyTurn } from './ai.js';
import { drawBoard } from './render.js';
import { createInput } from './input.js';
import * as sound from './sound.js';

// Small seeded RNG (mulberry32) so screenshots are reproducible with ?seed=.
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (id) => document.getElementById(id);

const canvas = $('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const seedParam = Number(params.get('seed'));
const SHOT = params.get('shot') || null;

const state = {
  missionIndex: 0,
  turn: 1,
  phase: 'player', // 'player' | 'enemy' | 'over'
  board: null,
  units: [],
  selectedId: null,
  mode: 'idle', // idle | move | attack | ability | preview
  moveTiles: null,
  attackTiles: null,
  healTiles: null,
  aoeTiles: null,
  preview: null, // {attacker, target, chance, mods, dmgLo, dmgHi, defParts, heal}
  hover: [-1, -1],
  floaters: [],
  animating: false,
  doubleShot: false,
  over: null,
  rng: mulberry32(Number.isFinite(seedParam) && seedParam > 0 ? seedParam : (Date.now() % 2147483647) || 1),
  stats: { turns: 0, lost: 0, kills: 0 },
  campaign: { missionsWon: 0, totalTurns: 0, totalLost: 0, totalKills: 0 },
  activeId: null,
};

function selectedUnit() {
  return state.units.find((u) => u.id === state.selectedId) || null;
}

function tileCenter(u) {
  return [u.x * TILE + TILE / 2, u.y * TILE + TILE / 2];
}

function syncRenderPos(u) {
  const [cx, cy] = tileCenter(u);
  u.rx = cx; u.ry = cy;
}

// ---- log ----
function log(text, cls = 'log-info') {
  const div = document.createElement('p');
  div.className = cls;
  div.textContent = text;
  const box = $('log');
  box.appendChild(div);
  while (box.children.length > 40) box.removeChild(box.firstChild);
  box.scrollTop = box.scrollHeight;
  $('status').textContent = text;
}

function addFloater(x, y, text, kind) {
  state.floaters.push({ x, y, text, kind, ttl: 1100, maxTtl: 1100 });
}

// ---- mission setup ----
function startMission(index) {
  const mission = MISSIONS[index];
  resetUnitIds();
  state.missionIndex = index;
  state.turn = 1;
  state.phase = 'player';
  state.board = parseMap(mission.map);
  state.units = [];
  state.selectedId = null;
  state.mode = 'idle';
  state.moveTiles = null; state.attackTiles = null; state.healTiles = null; state.aoeTiles = null;
  state.preview = null;
  state.floaters = [];
  state.animating = false;
  state.doubleShot = false;
  state.over = null;
  state.stats = { turns: 0, lost: 0, kills: 0 };
  SQUAD_ORDER.forEach((cls, i) => {
    const [x, y] = mission.playerSpawns[i];
    const u = makePlayerUnit(cls, x, y, i);
    syncRenderPos(u);
    state.units.push(u);
  });
  mission.enemies.forEach((e, i) => {
    const u = makeEnemyUnit(e.cls, e.at[0], e.at[1], i);
    syncRenderPos(u);
    state.units.push(u);
  });
  $('mission-name').textContent = `Mission ${mission.id} — ${mission.name}`;
  $('turn-count').textContent = 'Turn 1';
  $('objective').textContent = mission.objective;
  $('mission-progress').textContent = `Mission ${mission.id} / ${MISSIONS.length}`;
  $('log').innerHTML = '';
  log(`Mission ${mission.id}: ${mission.name} — ${mission.brief}`, 'log-turn');
  log(`Objective: ${mission.objective}. Defeat all ${aliveUnits(state.units, 'enemy').length} Hollow.`, 'log-info');
  hideOverlay();
  showBanner(`MISSION ${mission.id}`);
  selectFirstReady();
  renderAll();
  if (SHOT) applyShot(SHOT);
}

// ---- selection and modes ----
function computeOverlays() {
  const u = selectedUnit();
  state.moveTiles = null; state.attackTiles = null; state.healTiles = null; state.aoeTiles = null;
  if (!u || state.phase !== 'player') return;
  if (state.mode === 'move' && canMove(u)) {
    state.moveTiles = reachableTiles(state.board, state.units, u);
  }
  if (state.mode === 'attack' && canAct(u)) {
    const targets = legalTargets(state.units, u);
    const set = new Set();
    for (const t of targets) set.add(`${t.x},${t.y}`);
    if (u.cls === 'mendicant') state.healTiles = set;
    else state.attackTiles = set;
  }
  if (state.mode === 'ability' && u.cls === 'arcanist' && canAct(u)) {
    const set = new Set();
    for (const [x, y] of fireballTiles(u)) set.add(`${x},${y}`);
    state.aoeTiles = set;
  }
}

function setMode(mode) {
  const u = selectedUnit();
  if (!u || state.phase !== 'player' || state.animating) return;
  if (mode === 'move' && !canMove(u)) return;
  if ((mode === 'attack' || mode === 'ability') && !canAct(u)) return;
  if (mode === 'ability' && u.cls !== 'arcanist') { useAbility(); return; }
  state.mode = mode;
  state.preview = null;
  state.aoeTiles = null;
  computeOverlays();
  renderAll();
}

function selectUnit(u) {
  if (!u || u.side !== 'player' || !u.alive) return;
  state.selectedId = u.id;
  state.preview = null;
  state.doubleShot = false;
  state.mode = canMove(u) ? 'move' : canAct(u) ? 'attack' : 'idle';
  computeOverlays();
  sound.playSelect();
  renderAll();
}

function selectFirstReady() {
  const ready = aliveUnits(state.units, 'player').find((u) => canMove(u) || canAct(u));
  if (ready) selectUnit(ready);
  else { state.selectedId = null; state.mode = 'idle'; computeOverlays(); renderAll(); }
}

function clearSelection() {
  state.selectedId = null;
  state.mode = 'idle';
  state.preview = null;
  state.moveTiles = null; state.attackTiles = null; state.healTiles = null; state.aoeTiles = null;
  renderAll();
}

// ---- movement ----
async function moveUnitTo(u, x, y) {
  const prev = { x: u.x, y: u.y };
  u.moveFrom = prev;
  u.x = x; u.y = y;
  u.moved = true;
  state.animating = true;
  sound.playMove();
  // Step the rendered position along the straight line to the tile.
  const [tx, ty] = tileCenter(u);
  const steps = 6;
  const sx = u.rx, sy = u.ry;
  for (let i = 1; i <= steps; i++) {
    u.rx = sx + ((tx - sx) * i) / steps;
    u.ry = sy + ((ty - sy) * i) / steps;
    await sleep(28);
  }
  syncRenderPos(u);
  state.animating = false;
  log(`${u.name} moves to (${x + 1}, ${y + 1}).`, 'log-info');
  state.mode = canAct(u) ? 'attack' : 'idle';
  computeOverlays();
  renderAll();
}

function undoMove() {
  const u = selectedUnit();
  if (!u || !u.moved || u.acted || !u.moveFrom) return;
  u.x = u.moveFrom.x; u.y = u.moveFrom.y;
  u.moveFrom = null;
  u.moved = false;
  syncRenderPos(u);
  log(`${u.name} steps back.`, 'log-info');
  state.mode = 'move';
  computeOverlays();
  renderAll();
}

// ---- attacks and abilities ----
function enterPreview(target) {
  const u = selectedUnit();
  if (!u || !canAct(u)) return;
  const isHeal = u.cls === 'mendicant';
  if (isHeal) {
    state.preview = {
      attacker: u, target, heal: true,
      healLo: HEAL_BASIC[0], healHi: HEAL_BASIC[1],
    };
  } else {
    const { chance, mods } = hitChance(state.board, u, target);
    const prev = damagePreview(state.board, u, target);
    state.preview = {
      attacker: u, target, chance, mods,
      dmgLo: prev.lo, dmgHi: prev.hi, defParts: prev.defenceParts,
    };
  }
  state.mode = 'preview';
  renderAll();
}

async function confirmAttack() {
  const u = selectedUnit();
  const pv = state.preview;
  if (!u || !pv || state.animating) return;
  const target = pv.target;
  state.animating = true;
  state.preview = null;
  const shots = u.cls === 'ranger' && state.doubleShot ? 2 : 1;
  for (let s = 0; s < shots; s++) {
    if (!target.alive) break;
    if (u.cls === 'mendicant') {
      const ev = resolveHeal(state.rng, u, target);
      const [cx, cy] = tileCenter(target);
      addFloater(cx, cy - 20, `+${ev.damage}`, 'heal');
      log(`${u.name} heals ${target.name} for ${ev.damage} HP.`, 'log-heal');
      sound.playHeal();
    } else {
      const ev = resolveAttack(state.board, state.rng, u, target);
      const [cx, cy] = tileCenter(target);
      if (ev.kind === 'miss') {
        addFloater(cx, cy - 20, 'Miss', 'miss');
        log(`${u.name} misses ${target.name} — ${ev.reason} (${ev.chance}% to hit).`, 'log-miss');
        sound.playMiss();
      } else {
        addFloater(cx, cy - 20, `-${ev.damage}`, 'hit');
        log(`${u.name} hits ${target.name} for ${ev.damage} damage (${ev.chance}% to hit).`, 'log-hit');
        sound.playHit();
        if (ev.killed) {
          state.stats.kills += 1;
          state.campaign.totalKills += 1;
          log(`${target.name} is destroyed!`, 'log-turn');
        }
        if (u.cls === 'arcanist') {
          for (const sp of splashDamage(state.board, u, target, state.units)) {
            const [sx, sy] = tileCenter(sp.target);
            addFloater(sx, sy - 20, `-${sp.damage}`, 'hit');
            log(`Splash hits ${sp.target.name} for ${sp.damage}.`, 'log-hit');
            if (sp.killed) { state.stats.kills += 1; state.campaign.totalKills += 1; }
          }
        }
      }
    }
    await sleep(280);
  }
  u.acted = true;
  state.doubleShot = false;
  state.animating = false;
  state.mode = 'idle';
  computeOverlays();
  renderAll();
  if (checkEnd()) return;
  selectFirstReady();
}

function useAbility() {
  const u = selectedUnit();
  if (!u || !canAct(u) || u.abilityCd > 0 || state.animating) return;
  if (u.cls === 'vanguard') {
    u.shieldTurns = 1;
    u.abilityCd = 3;
    u.acted = true;
    const [cx, cy] = tileCenter(u);
    addFloater(cx, cy - 20, 'Shield Wall', 'buff');
    log(`${u.name} raises Shield Wall (+2 defence until your next turn).`, 'log-info');
    sound.playAbility();
    state.mode = 'idle';
    computeOverlays();
    renderAll();
    selectFirstReady();
  } else if (u.cls === 'ranger') {
    state.doubleShot = true;
    u.abilityCd = 3;
    log(`${u.name} readies Double Shot — pick a target to strike twice.`, 'log-info');
    sound.playAbility();
    setMode('attack');
  } else if (u.cls === 'arcanist') {
    setMode('ability');
  } else if (u.cls === 'mendicant') {
    const events = resolveMassHeal(u, state.units);
    for (const ev of events) {
      const [cx, cy] = tileCenter(ev.target);
      addFloater(cx, cy - 20, `+${ev.damage}`, 'heal');
    }
    if (events.length > 0) log(`${u.name} heals the squad (${events.map((e) => `${e.target.name} +${e.damage}`).join(', ')}).`, 'log-heal');
    else log(`${u.name}'s Mass Heal finds no one hurt nearby.`, 'log-info');
    u.abilityCd = 4;
    u.acted = true;
    sound.playHeal();
    state.mode = 'idle';
    computeOverlays();
    renderAll();
    selectFirstReady();
  }
}

async function fireballAt(x, y) {
  const u = selectedUnit();
  if (!u || u.cls !== 'arcanist' || !canAct(u) || state.animating) return;
  const tiles = fireballTiles(u);
  if (!tiles.some(([tx, ty]) => tx === x && ty === y)) return;
  state.animating = true;
  const events = resolveFireball(state.board, state.rng, u, x, y, state.units);
  for (const ev of events) {
    const [cx, cy] = tileCenter(ev.target);
    addFloater(cx, cy - 20, `-${ev.damage}`, 'hit');
    if (ev.killed) { state.stats.kills += 1; state.campaign.totalKills += 1; }
  }
  if (events.length === 0) log(`${u.name}'s Fireball scorches empty ground.`, 'log-info');
  else log(`${u.name} hurls a Fireball at (${x + 1}, ${y + 1}): ${events.map((e) => `${e.target.name} -${e.damage}`).join(', ')}.`, 'log-hit');
  sound.playAbility();
  u.abilityCd = 4;
  u.acted = true;
  state.mode = 'idle';
  state.aoeTiles = null;
  computeOverlays();
  renderAll();
  await sleep(320);
  state.animating = false;
  if (checkEnd()) return;
  selectFirstReady();
}

function waitUnit() {
  const u = selectedUnit();
  if (!u || state.animating) return;
  u.moved = true;
  u.acted = true;
  u.moveFrom = null;
  log(`${u.name} waits.`, 'log-info');
  selectFirstReady();
}

// ---- turn flow ----
async function endTurn() {
  if (state.phase !== 'player' || state.animating || state.over) return;
  state.phase = 'enemy';
  clearSelection();
  showBanner('ENEMY TURN');
  sound.playTurn();
  await sleep(650);
  const enemies = aliveUnits(state.units, 'enemy');
  for (const e of enemies) {
    if (state.over) break;
    if (aliveUnits(state.units, 'player').length === 0) break;
    state.activeId = e.id;
    renderAll();
    const events = takeEnemyTurn(state.board, state.rng, state.units, e);
    for (const ev of events) {
      if (ev.type === 'move') {
        // Step the rendered position along the path, one tile at a time.
        for (const [px, py] of ev.path) {
          e.rx = px * TILE + TILE / 2;
          e.ry = py * TILE + TILE / 2;
          await sleep(90);
        }
        syncRenderPos(e);
        log(`${e.name} advances.`, 'log-info');
      } else if (ev.type === 'attack') {
        const [cx, cy] = tileCenter(ev.target);
        if (ev.kind === 'miss') {
          addFloater(cx, cy - 20, 'Miss', 'miss');
          log(`${e.name} misses ${ev.target.name} — ${ev.reason} (${ev.chance}% to hit).`, 'log-miss');
          sound.playMiss();
        } else {
          addFloater(cx, cy - 20, `-${ev.damage}`, 'hit');
          log(`${e.name} hits ${ev.target.name} for ${ev.damage} damage.`, 'log-hit');
          sound.playHit();
          if (ev.killed) {
            state.stats.lost += 1;
            state.campaign.totalLost += 1;
            log(`${ev.target.name} falls!`, 'log-turn');
          }
        }
        await sleep(320);
      }
      renderAll();
      if (checkEnd()) return;
    }
    await sleep(220);
  }
  state.activeId = null;
  if (checkEnd()) return;
  // New player turn.
  state.turn += 1;
  state.stats.turns = state.turn;
  $('turn-count').textContent = `Turn ${state.turn}`;
  for (const u of state.units) if (u.alive) startTurn(u);
  state.phase = 'player';
  log(`Turn ${state.turn} — your move.`, 'log-turn');
  showBanner('YOUR TURN');
  sound.playTurn();
  selectFirstReady();
}

// ---- win / lose ----
function checkEnd() {
  if (state.over) return true;
  if (aliveUnits(state.units, 'enemy').length === 0) { missionComplete(); return true; }
  if (aliveUnits(state.units, 'player').length === 0) { defeat(); return true; }
  return false;
}

function missionComplete() {
  state.over = { type: 'mission' };
  state.phase = 'over';
  state.campaign.missionsWon += 1;
  state.campaign.totalTurns += state.turn;
  const last = state.missionIndex === MISSIONS.length - 1;
  sound.playWin();
  const lost = state.stats.lost;
  const turns = state.turn;
  if (last) {
    showOverlay(`
      <h1 class="gold">THE MARCH IS WON</h1>
      <p>Every Hollow in the Ashen Marches is broken. The wardens stand — the road home is open.</p>
      <div class="ov-stats">
        <div><b>${state.campaign.totalTurns}</b><span>turns total</span></div>
        <div><b>${state.campaign.totalKills}</b><span>Hollow destroyed</span></div>
        <div><b>${state.campaign.totalLost}</b><span>wardens lost</span></div>
      </div>
      <div class="ov-actions">
        <button class="primary" data-act="again">Play again</button>
        <button data-act="title">Back to title</button>
      </div>`);
  } else {
    showOverlay(`
      <h1 class="gold">MISSION COMPLETE</h1>
      <p><strong>${MISSIONS[state.missionIndex].name}</strong> is clear. The Hollow fall back — deeper into the Marches.</p>
      <div class="ov-stats">
        <div><b>${turns}</b><span>turns</span></div>
        <div><b>${state.stats.kills}</b><span>Hollow destroyed</span></div>
        <div><b>${lost}</b><span>wardens lost</span></div>
      </div>
      <div class="ov-actions">
        <button class="primary" data-act="next">Next mission — ${MISSIONS[state.missionIndex + 1].name}</button>
        <button data-act="replay">Replay this mission</button>
      </div>`);
  }
  wireOverlay();
}

function defeat() {
  state.over = { type: 'lose' };
  state.phase = 'over';
  sound.playLose();
  showOverlay(`
    <h1 class="red">THE MARCH FALLS</h1>
    <p>Every warden has fallen on <strong>${MISSIONS[state.missionIndex].name}</strong>. The Hollow keep the field — for now.</p>
    <div class="ov-stats">
      <div><b>${state.turn}</b><span>turns held</span></div>
      <div><b>${state.stats.kills}</b><span>Hollow destroyed</span></div>
    </div>
    <div class="ov-actions">
      <button class="primary" data-act="retry">Retry the mission</button>
      <button data-act="title">Back to title</button>
    </div>`);
  wireOverlay();
}

function showTitle() {
  showOverlay(`
    <h1 class="gold">GRIDFALL TACTICS</h1>
    <p>Lead four wardens across the Ashen Marches and break the Hollow. Three missions, one march — positioning wins fights.</p>
    <div class="ov-actions">
      <button class="primary" data-act="m0">Begin the March — Mission 1</button>
      <button data-act="m1">Mission 2 — The Broken Bridge</button>
      <button data-act="m2">Mission 3 — The High March</button>
    </div>
    <p class="muted">Click a warden, then a blue tile to move. Attack shows damage and hit chance before you commit. Full rules under “How to play”.</p>`);
  wireOverlay();
}

function wireOverlay() {
  document.querySelectorAll('#overlay-panel [data-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-act');
      if (act === 'next') startMission(state.missionIndex + 1);
      else if (act === 'replay' || act === 'retry') startMission(state.missionIndex);
      else if (act === 'again') { state.campaign = { missionsWon: 0, totalTurns: 0, totalLost: 0, totalKills: 0 }; startMission(0); }
      else if (act === 'title') showTitle();
      else if (act === 'm0') startMission(0);
      else if (act === 'm1') startMission(1);
      else if (act === 'm2') startMission(2);
    });
  });
}

function showOverlay(html) {
  $('overlay-panel').innerHTML = html;
  $('overlay').classList.remove('hidden');
}

function hideOverlay() {
  $('overlay').classList.add('hidden');
}

let bannerTimer = null;
function showBanner(text) {
  const b = $('phase-banner');
  b.textContent = text;
  b.classList.remove('hidden');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => b.classList.add('hidden'), 1100);
}

// ---- UI rendering ----
function renderAll() {
  renderRoster();
  renderTurnOrder();
  renderUnitCard();
  renderPreview();
  renderActions();
}

function renderRoster() {
  const box = $('roster');
  box.innerHTML = '<h3>Squad</h3>';
  for (const u of aliveUnits(state.units, 'player').concat(state.units.filter((x) => x.side === 'player' && !x.alive))) {
    const def = PLAYER_CLASSES[u.cls];
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'roster-card' + (state.selectedId === u.id ? ' selected' : '') + (u.acted ? ' done' : '');
    card.disabled = !u.alive;
    const frac = u.hp / u.maxHp;
    const hpCls = frac > 0.5 ? '' : frac > 0.25 ? ' low' : ' crit';
    card.innerHTML = `
      <div class="rc-head"><span class="rc-dot" style="background:${u.color}"></span>
      <span class="rc-name">${u.name}</span><span class="rc-class">${def.title}</span></div>
      <div class="hpbar${hpCls}"><div style="width:${Math.round(frac * 100)}%"></div></div>
      <div class="rc-meta"><span>HP ${u.hp}/${u.maxHp}</span>
      <span>${u.abilityCd > 0 ? `Ability ${u.abilityCd}t` : u.acted ? 'Done' : u.moved ? 'Moved' : 'Ready'}</span></div>`;
    card.addEventListener('click', () => { if (u.alive) selectUnit(u); });
    box.appendChild(card);
  }
}

function renderTurnOrder() {
  const box = $('turnorder');
  box.innerHTML = '<span class="to-label">Turn order</span>';
  const players = state.units.filter((u) => u.side === 'player');
  const enemies = state.units.filter((u) => u.side === 'enemy');
  const chip = (u) => {
    const el = document.createElement('span');
    el.className = 'to-chip' + (state.selectedId === u.id || state.activeId === u.id ? ' active' : '')
      + (u.acted && u.side === 'player' ? ' done' : '') + (!u.alive ? ' dead' : '');
    el.innerHTML = `<span class="dot" style="background:${u.color}"></span>${u.name} ${u.hp}/${u.maxHp}`;
    return el;
  };
  players.forEach((u) => box.appendChild(chip(u)));
  const sep = document.createElement('span');
  sep.className = 'to-sep';
  sep.textContent = state.phase === 'enemy' ? '▸ Hollow act' : '▸ then Hollow';
  box.appendChild(sep);
  enemies.forEach((u) => box.appendChild(chip(u)));
}

function renderUnitCard() {
  const box = $('unit-card');
  const u = selectedUnit();
  if (!u) { box.innerHTML = '<p class="muted">Select a unit to see its stats.</p>'; return; }
  const def = PLAYER_CLASSES[u.cls];
  const cd = u.abilityCd > 0 ? ` — ready in ${u.abilityCd} turn${u.abilityCd > 1 ? 's' : ''}` : ' — ready';
  box.innerHTML = `
    <div class="uc-head"><span class="uc-dot" style="background:${u.color}"></span>
    <span class="uc-name">${u.name}</span><span class="uc-class">${def.title}</span></div>
    <div class="uc-stats"><span>HP <b>${u.hp}/${u.maxHp}</b></span><span>Move <b>${u.move}</b></span>
    <span>Range <b>${u.range[0]}–${u.range[1]}</b></span><span>Damage <b>${u.cls === 'mendicant' ? 'Heal 6–9' : `${u.dmg[0]}–${u.dmg[1]}`}</b></span>
    <span>Defence <b>${u.def}</b></span></div>
    <p class="uc-blurb">${def.blurb}</p>
    <div class="uc-ability"><b>${def.ability.name}</b> — ${def.ability.desc}${cd}</div>`;
}

function renderPreview() {
  const box = $('preview-panel');
  const pv = state.preview;
  if (!pv) {
    if (state.mode === 'ability') {
      box.innerHTML = `<div class="pv-title">Fireball</div>
        <p class="pv-mods">Click a highlighted tile: 9–12 damage in the centre, 4 to the tiles around it. Enemies only.</p>`;
    } else if (state.mode === 'attack' && selectedUnit()) {
      box.innerHTML = `<div class="pv-title">${selectedUnit().cls === 'mendicant' ? 'Heal — pick an ally in range' : 'Attack — pick a target in range'}</div>
        <p class="pv-mods">The preview shows damage and hit chance before you commit.</p>`;
    } else {
      box.innerHTML = '';
    }
    return;
  }
  const { attacker, target } = pv;
  if (pv.heal) {
    box.innerHTML = `
      <div class="pv-title">${attacker.name} <span class="vs">heals</span> ${target.name}</div>
      <div class="pv-row"><span>Heal</span><span>+${pv.healLo}–${pv.healHi} HP</span></div>
      <div class="pv-row"><span>${target.name} now</span><span>${target.hp}/${target.maxHp} HP</span></div>
      <div class="pv-actions">
        <button class="primary" id="pv-confirm" type="button">Heal</button>
        <button id="pv-cancel" type="button">Cancel</button>
      </div>`;
  } else {
    box.innerHTML = `
      <div class="pv-title">${attacker.name} <span class="vs">vs</span> ${target.name}</div>
      <div class="pv-row"><span>Damage</span><span>${pv.dmgLo}–${pv.dmgHi}</span></div>
      <div class="pv-row"><span>Hit chance</span><span>${pv.chance}%</span></div>
      ${pv.defParts.length > 0 ? `<div class="pv-mods">Target defence: ${pv.defParts.join(' · ')}</div>` : ''}
      ${pv.mods.length > 0 ? `<div class="pv-mods">${pv.mods.join(' · ')}</div>` : ''}
      <div class="pv-actions">
        <button class="primary" id="pv-confirm" type="button">Attack (${pv.chance}%)</button>
        <button id="pv-cancel" type="button">Cancel</button>
      </div>`;
  }
  $('pv-confirm').addEventListener('click', () => confirmAttack());
  $('pv-cancel').addEventListener('click', () => {
    state.preview = null;
    state.mode = 'attack';
    computeOverlays();
    renderAll();
  });
}

function renderActions() {
  const u = selectedUnit();
  const playing = state.phase === 'player' && !state.animating && !state.over;
  $('act-move').disabled = !(playing && u && canMove(u));
  $('act-attack').disabled = !(playing && u && canAct(u));
  $('act-ability').disabled = !(playing && u && canAct(u) && u.abilityCd === 0);
  $('act-wait').disabled = !(playing && u && (canMove(u) || canAct(u)));
  $('act-undo').disabled = !(playing && u && u.moved && !u.acted && u.moveFrom);
  $('act-end').disabled = !(playing);
}

// ---- pointer and keyboard commands ----
function onTileClick(x, y) {
  if (state.phase !== 'player' || state.animating || state.over) return;
  const u = selectedUnit();
  const clicked = unitAt(state.units, x, y);
  // A damage preview is open: clicking the same target confirms it.
  if (state.mode === 'preview' && state.preview) {
    if (clicked && clicked.id === state.preview.target.id) { confirmAttack(); return; }
    state.preview = null;
    state.mode = 'attack';
    computeOverlays();
    renderAll();
    return;
  }
  // Fireball targeting.
  if (state.mode === 'ability' && u && u.cls === 'arcanist') {
    fireballAt(x, y);
    return;
  }
  // Clicking one of your own wardens selects it — unless it is a legal target
  // for the selected unit's action (the Mendicant heals allies).
  if (clicked && clicked.side === 'player') {
    if (state.mode === 'attack' && inActionRange(u, clicked)) {
      enterPreview(clicked);
      return;
    }
    selectUnit(clicked);
    return;
  }
  if (!u) return;
  // Attack mode: clicking a legal target opens the damage preview.
  if (state.mode === 'attack' && clicked && inActionRange(u, clicked)) {
    enterPreview(clicked);
    return;
  }
  // Move mode: clicking a blue tile moves there.
  if ((state.mode === 'move' || state.mode === 'idle') && canMove(u) && state.moveTiles && state.moveTiles.has(`${x},${y}`)) {
    moveUnitTo(u, x, y);
    return;
  }
  // Quick attack: clicking an enemy in range while a unit is selected.
  if (clicked && clicked.side === 'enemy' && canAct(u) && inActionRange(u, clicked)) {
    enterPreview(clicked);
    return;
  }
  // Clicking empty ground clears the selection.
  if (!clicked) clearSelection();
}

function onTileHover(x, y) {
  state.hover = [x, y];
  const u = selectedUnit();
  // Hovering an enemy in attack mode previews the shot live.
  if (state.mode === 'attack' && u && canAct(u) && x >= 0) {
    const t = unitAt(state.units, x, y);
    if (t && t.side !== 'player' && inActionRange(u, t)) {
      if (!state.preview || state.preview.target.id !== t.id) enterPreview(t);
      return;
    }
    if (state.preview) {
      state.preview = null;
      renderAll();
    }
  }
  // Hovering a tile in ability mode shows the blast area.
  if (state.mode === 'ability' && u && u.cls === 'arcanist' && x >= 0) {
    const set = new Set();
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (inBounds(nx, ny)) set.add(`${nx},${ny}`);
      }
    }
    state.aoeTiles = set;
  }
}

function onKey(cmd) {
  if (state.phase !== 'player' || state.animating || state.over) {
    if (cmd === 'cancel') { $('help-modal').classList.add('hidden'); }
    return;
  }
  switch (cmd) {
    case 'move': setMode('move'); break;
    case 'attack': setMode('attack'); break;
    case 'ability': { const u = selectedUnit(); if (u) { if (u.cls === 'arcanist') setMode('ability'); else useAbility(); } break; }
    case 'wait': waitUnit(); break;
    case 'endturn': endTurn(); break;
    case 'undo': undoMove(); break;
    case 'confirm': if (state.preview) confirmAttack(); break;
    case 'cancel':
      if (state.preview) { state.preview = null; state.mode = 'attack'; computeOverlays(); renderAll(); }
      else if (state.mode !== 'idle') { state.mode = 'move'; computeOverlays(); renderAll(); }
      else clearSelection();
      break;
    default: break;
  }
}

function onSelectIndex(i) {
  const players = aliveUnits(state.units, 'player');
  if (players[i]) selectUnit(players[i]);
}

// ---- render loop ----
let lastT = 0;
function frame(t) {
  const dt = Math.min(50, t - lastT || 16);
  lastT = t;
  for (const f of state.floaters) { f.y -= dt * 0.045; f.ttl -= dt; }
  state.floaters = state.floaters.filter((f) => f.ttl > 0);
  drawBoard(ctx, {
    board: state.board || parseMap(MISSIONS[0].map),
    units: state.units,
    selected: selectedUnit(),
    moveTiles: state.moveTiles,
    attackTiles: state.attackTiles,
    healTiles: state.healTiles,
    aoeTiles: state.aoeTiles,
    hover: state.hover,
    floaters: state.floaters,
  });
  requestAnimationFrame(frame);
}

// ---- screenshot states (?shot=) ----
function applyShot(shot) {
  const S = state;
  const place = (cls, x, y, hp) => {
    const u = S.units.find((v) => v.cls === cls && v.side === 'player');
    if (u) { u.x = x; u.y = y; if (hp !== undefined) u.hp = hp; syncRenderPos(u); }
  };
  const placeEnemy = (cls, idx, x, y, hp) => {
    const list = S.units.filter((v) => v.cls === cls && v.side === 'enemy');
    const u = list[idx];
    if (u) { u.x = x; u.y = y; if (hp !== undefined) u.hp = hp; syncRenderPos(u); }
  };
  if (shot === 'battle') {
    S.turn = 2;
    $('turn-count').textContent = 'Turn 2';
    place('vanguard', 5, 5); place('ranger', 6, 5); place('arcanist', 4, 6); place('mendicant', 6, 6);
    placeEnemy('grunt', 0, 5, 2, 10); placeEnemy('skirmisher', 0, 8, 2); placeEnemy('grunt', 1, 3, 3);
    $('log').innerHTML = '';
    log('Turn 2 — your move.', 'log-turn');
    log('Vanguard moves to (6, 6).', 'log-info');
    log('Grunt hits Ranger for 6 damage.', 'log-hit');
    selectUnit(S.units.find((u) => u.cls === 'vanguard'));
  } else if (shot === 'preview') {
    place('ranger', 5, 5); place('vanguard', 4, 6); place('arcanist', 6, 6); place('mendicant', 5, 7);
    placeEnemy('grunt', 0, 7, 3); placeEnemy('skirmisher', 0, 8, 2); placeEnemy('grunt', 1, 3, 2);
    $('log').innerHTML = '';
    log('Turn 1 — your move.', 'log-turn');
    selectUnit(S.units.find((u) => u.cls === 'ranger'));
    setMode('attack');
    enterPreview(S.units.find((u) => u.side === 'enemy' && u.cls === 'grunt' && u.x === 7));
  } else if (shot === 'ability') {
    // Mission 3 was already started by init() for this shot.
    place('arcanist', 5, 4); place('vanguard', 4, 6); place('ranger', 6, 5); place('mendicant', 6, 6);
    placeEnemy('grunt', 0, 5, 2); placeEnemy('skirmisher', 0, 6, 2); placeEnemy('brute', 0, 4, 2);
    $('log').innerHTML = '';
    log('Turn 1 — your move.', 'log-turn');
    log('The Hollow hold the ridge. Take the high ground first.', 'log-info');
    selectUnit(S.units.find((u) => u.cls === 'arcanist'));
    setMode('ability');
    state.hover = [5, 2];
    const set = new Set();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) set.add(`${5 + dx},${2 + dy}`);
    state.aoeTiles = set;
    renderAll();
  } else if (shot === 'victory') {
    state.missionIndex = MISSIONS.length - 1;
    $('mission-name').textContent = `Mission 3 — ${MISSIONS[2].name}`;
    $('mission-progress').textContent = 'Mission 3 / 3';
    state.campaign = { missionsWon: 3, totalTurns: 13, totalLost: 1, totalKills: 12 };
    state.stats = { turns: 5, lost: 0, kills: 5 };
    missionComplete();
  }
}

// ---- boot ----
function init() {
  createInput(canvas, { onTileClick, onTileHover, onKey, onSelectIndex });
  $('act-move').addEventListener('click', () => setMode('move'));
  $('act-attack').addEventListener('click', () => setMode('attack'));
  $('act-ability').addEventListener('click', () => { const u = selectedUnit(); if (u) { if (u.cls === 'arcanist') setMode('ability'); else useAbility(); } });
  $('act-wait').addEventListener('click', waitUnit);
  $('act-undo').addEventListener('click', undoMove);
  $('act-end').addEventListener('click', endTurn);
  $('btn-restart').addEventListener('click', () => startMission(state.missionIndex));
  $('btn-help').addEventListener('click', () => $('help-modal').classList.remove('hidden'));
  $('btn-close-help').addEventListener('click', () => $('help-modal').classList.add('hidden'));
  $('btn-sound').addEventListener('click', () => {
    const muted = sound.toggleMute();
    $('btn-sound').textContent = muted ? 'Sound: Off' : 'Sound: On';
  });
  requestAnimationFrame(frame);
  if (SHOT) {
    // Screenshot states skip the title screen.
    startMission(SHOT === 'ability' ? 2 : 0);
  } else {
    startMission(0);
    showTitle();
  }
}

// Debug/testing handle: drives the real UI commands so a headless playtest
// can exercise the game exactly as a player would.
window.__gridfall = {
  state,
  startMission,
  onTileClick,
  onTileHover,
  onKey,
  onSelectIndex,
  confirmAttack,
  endTurn,
  selectUnit,
  applyShot,
};

init();
