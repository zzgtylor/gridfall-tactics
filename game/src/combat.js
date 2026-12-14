// combat.js — the fighting maths: hit chance, damage preview, attacks, heals
// and area blasts. Every number shown in a preview is computed here, so the
// preview and the roll can never disagree.

import {
  DEF_BRUSH, DEF_HIGH_GROUND, FIREBALL_DMG, FIREBALL_SPLASH,
  HEAL_BASIC, HEAL_MASS, HEAL_MASS_RADIUS, HIT_BASE, HIT_BRUSH_PENALTY,
  HIT_HIGH_GROUND_BONUS, HIT_MAX, HIT_MIN, SHIELD_WALL_DEF, SPLASH_DMG,
} from './config.js';
import { cheb, isBrush, isHighGround } from './terrain.js';
import { defenceOf } from './units.js';

// Inclusive integer roll in [lo, hi] from the game's RNG.
export function roll(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

// Hit chance for `attacker` shooting `target`, with the reason for each
// modifier so the UI can explain a miss.
export function hitChance(board, attacker, target) {
  let chance = HIT_BASE;
  const mods = [];
  if (isBrush(board, target.x, target.y)) {
    chance -= HIT_BRUSH_PENALTY;
    mods.push(`-15% target in brush`);
  }
  if (isHighGround(board, attacker.x, attacker.y) && !isHighGround(board, target.x, target.y)) {
    chance += HIT_HIGH_GROUND_BONUS;
    mods.push(`+10% firing from high ground`);
  }
  return { chance: Math.max(HIT_MIN, Math.min(HIT_MAX, chance)), mods };
}

// Expected damage of `attacker` on `target` before the roll: base range, the
// +1 for firing from high ground, and the target's defence.
export function damagePreview(board, attacker, target) {
  const [lo, hi] = attacker.dmg;
  const hg = isHighGround(board, attacker.x, attacker.y) && !isHighGround(board, target.x, target.y) ? 1 : 0;
  const def = defenceOf(board, target, attacker.x, attacker.y);
  const defParts = [];
  if (target.def > 0) defParts.push(`armour ${target.def}`);
  if (isBrush(board, target.x, target.y)) defParts.push(`brush +${DEF_BRUSH}`);
  if (isHighGround(board, target.x, target.y) && !isHighGround(board, attacker.x, attacker.y)) defParts.push(`high ground +${DEF_HIGH_GROUND}`);
  if (target.shieldTurns > 0) defParts.push(`Shield Wall +${SHIELD_WALL_DEF}`);
  return {
    lo: Math.max(1, lo + hg - def),
    hi: Math.max(1, hi + hg - def),
    highGroundBonus: hg,
    defence: def,
    defenceParts: defParts,
  };
}

// Can `attacker` use its basic action on `target`? The Mendicant heals allies;
// everyone else attacks enemies. Range is Chebyshev.
export function inActionRange(attacker, target) {
  const d = cheb(attacker.x, attacker.y, target.x, target.y);
  const [lo, hi] = attacker.range;
  if (d < lo || d > hi) return false;
  if (attacker.cls === 'mendicant') return target.side === 'player' && target.id !== attacker.id;
  return target.side !== attacker.side;
}

// All legal targets for `attacker's` basic action right now.
export function legalTargets(units, attacker) {
  return units.filter((t) => t.alive && inActionRange(attacker, t));
}

// Resolve one basic attack. Returns an event object the log and the floating
// numbers can read. `rng` is the game's seeded random source.
export function resolveAttack(board, rng, attacker, target) {
  const { chance, mods } = hitChance(board, attacker, target);
  const prev = damagePreview(board, attacker, target);
  if (rng() * 100 >= chance) {
    const reason = mods.length > 0 ? mods.join(', ') : 'the shot just missed';
    return { kind: 'miss', attacker, target, chance, reason, damage: 0 };
  }
  const dmg = Math.max(1, roll(rng, prev.lo, prev.hi));
  target.hp = Math.max(0, target.hp - dmg);
  if (target.hp === 0) target.alive = false;
  return { kind: 'hit', attacker, target, chance, damage: dmg, killed: !target.alive };
}

// The Arcanist's basic blast also splashes 3 damage onto enemy units on the
// four tiles around the target (never the target itself, never allies).
export function splashDamage(board, attacker, target, units) {
  const events = [];
  for (const u of units) {
    if (!u.alive || u.side === attacker.side || u.id === target.id) continue;
    if (cheb(u.x, u.y, target.x, target.y) === 1) {
      u.hp = Math.max(0, u.hp - SPLASH_DMG);
      if (u.hp === 0) u.alive = false;
      events.push({ kind: 'splash', attacker, target: u, damage: SPLASH_DMG, killed: !u.alive });
    }
  }
  return events;
}

// The Arcanist's Fireball: a 3x3 blast centred on (cx, cy). Centre takes
// 9-12, the ring takes 4. Enemies only; allies are safe.
export function resolveFireball(board, rng, attacker, cx, cy, units) {
  const events = [];
  for (const u of units) {
    if (!u.alive || u.side === attacker.side) continue;
    const d = cheb(u.x, u.y, cx, cy);
    if (d === 0) {
      const dmg = roll(rng, FIREBALL_DMG[0], FIREBALL_DMG[1]);
      u.hp = Math.max(0, u.hp - dmg);
      if (u.hp === 0) u.alive = false;
      events.push({ kind: 'fireball', attacker, target: u, damage: dmg, killed: !u.alive, centre: true });
    } else if (d === 1) {
      u.hp = Math.max(0, u.hp - FIREBALL_SPLASH);
      if (u.hp === 0) u.alive = false;
      events.push({ kind: 'fireball', attacker, target: u, damage: FIREBALL_SPLASH, killed: !u.alive, centre: false });
    }
  }
  return events;
}

// The Mendicant's basic heal on one ally.
export function resolveHeal(rng, healer, target) {
  const amount = roll(rng, HEAL_BASIC[0], HEAL_BASIC[1]);
  const healed = Math.min(amount, target.maxHp - target.hp);
  target.hp += healed;
  return { kind: 'heal', attacker: healer, target, damage: healed };
}

// Mass Heal: every ally within 2 tiles of the Mendicant gains 8 HP.
export function resolveMassHeal(healer, units) {
  const events = [];
  for (const u of units) {
    if (!u.alive || u.side !== 'player') continue;
    if (cheb(u.x, u.y, healer.x, healer.y) <= HEAL_MASS_RADIUS) {
      const healed = Math.min(HEAL_MASS, u.maxHp - u.hp);
      if (healed > 0) {
        u.hp += healed;
        events.push({ kind: 'heal', attacker: healer, target: u, damage: healed });
      }
    }
  }
  return events;
}

// Where a Fireball may be aimed: any tile within the Arcanist's range.
export function fireballTiles(attacker) {
  const tiles = [];
  const [lo, hi] = attacker.range;
  for (let y = 0; y < 9; y++) {
    for (let x = 0; x < 12; x++) {
      const d = cheb(attacker.x, attacker.y, x, y);
      if (d >= lo && d <= hi) tiles.push([x, y]);
    }
  }
  return tiles;
}
