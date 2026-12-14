// config.js — every number that defines Gridfall Tactics: board size, terrain,
// unit classes, abilities and the three missions. No logic lives here, only data.

export const TILE = 64;
export const COLS = 12;
export const ROWS = 9;

// Terrain glyphs used in the mission maps below.
export const TERRAIN = {
  '.': { name: 'Stone', moveCost: 1, blocks: false },
  H: { name: 'High Ground', moveCost: 1, blocks: false },
  B: { name: 'Brush', moveCost: 1, blocks: false },
  R: { name: 'Rubble', moveCost: Infinity, blocks: true },
  W: { name: 'Water', moveCost: 2, blocks: false },
};

// Hit chance: base 85%, -15% when the target hides in brush, +10% when the
// attacker shoots down from high ground. Always between 5% and 95%.
export const HIT_BASE = 85;
export const HIT_BRUSH_PENALTY = 15;
export const HIT_HIGH_GROUND_BONUS = 10;
export const HIT_MIN = 5;
export const HIT_MAX = 95;

// Defence: brush and high ground each add 1 defence to the unit standing on
// them (high ground only against an attacker standing lower).
export const DEF_BRUSH = 1;
export const DEF_HIGH_GROUND = 1;

// Player classes. range is [min, max] in Chebyshev tiles. dmg is [low, high].
export const PLAYER_CLASSES = {
  vanguard: {
    name: 'Vanguard', title: 'Shield of the March', color: '#5b8fd9', dark: '#2e5a96',
    hp: 34, move: 4, range: [1, 1], dmg: [7, 10], def: 1, shape: 'shield',
    ability: { name: 'Shield Wall', cd: 3, desc: '+2 defence until your next turn.' },
    blurb: 'Melee sword. Holds the line so the others can work.',
  },
  ranger: {
    name: 'Ranger', title: 'Longbow of the Hollow Wood', color: '#58b26a', dark: '#2c6b3a',
    hp: 20, move: 4, range: [2, 4], dmg: [6, 9], def: 0, shape: 'bow',
    ability: { name: 'Double Shot', cd: 3, desc: 'Attack twice at the same target.' },
    blurb: 'Bow. Deadly at range, fragile up close.',
  },
  arcanist: {
    name: 'Arcanist', title: 'Ember of the Old Fire', color: '#a06fd6', dark: '#5e3490',
    hp: 18, move: 3, range: [2, 3], dmg: [5, 7], def: 0, shape: 'diamond',
    ability: { name: 'Fireball', cd: 4, desc: 'A 3x3 blast: 9-12 damage, 4 splash around it.' },
    blurb: 'AoE blast. Splash damage hits tiles next to the target.',
  },
  mendicant: {
    name: 'Mendicant', title: 'Lantern of the Ashen March', color: '#e0b84f', dark: '#8a6d1f',
    hp: 22, move: 4, range: [1, 3], dmg: [0, 0], def: 0, shape: 'cross',
    ability: { name: 'Mass Heal', cd: 4, desc: 'Heal every ally within 2 tiles for 8 HP.' },
    blurb: 'Heals allies instead of attacking. Keeps the squad standing.',
  },
};

// Enemy classes. The AI moves them toward the nearest player unit and prefers
// the weakest target in range.
export const ENEMY_CLASSES = {
  grunt: {
    name: 'Grunt', color: '#c0392b', dark: '#7e1f1f', hp: 22, move: 3,
    range: [1, 1], dmg: [5, 8], def: 0, shape: 'square',
    blurb: 'Melee Hollow. Shambles forward and swings.',
  },
  skirmisher: {
    name: 'Skirmisher', color: '#d97b2f', dark: '#8a4d16', hp: 16, move: 4,
    range: [2, 3], dmg: [4, 7], def: 0, shape: 'triangle',
    blurb: 'Ranged Hollow. Keeps its distance and throws shards.',
  },
  brute: {
    name: 'Brute', color: '#8e2f2f', dark: '#4d1414', hp: 40, move: 2,
    range: [1, 1], dmg: [8, 12], def: 1, shape: 'hexagon',
    blurb: 'A wall of Hollow flesh. Slow, heavy, hard to drop.',
  },
};

// Splash damage from the Arcanist's basic blast.
export const SPLASH_DMG = 3;
// Fireball: centre damage range, and splash to the 8 tiles around the centre.
export const FIREBALL_DMG = [9, 12];
export const FIREBALL_SPLASH = 4;
// Mendicant basic heal and Mass Heal amounts.
export const HEAL_BASIC = [6, 9];
export const HEAL_MASS = 8;
export const HEAL_MASS_RADIUS = 2;
// Shield Wall defence bonus.
export const SHIELD_WALL_DEF = 2;

// Missions. Each map is 9 rows of 12 glyphs (see TERRAIN). Player units spawn
// on the 'P' markers, enemies on the 'E' markers — markers sit on stone.
// Row 0 is the top of the board (enemy side); row 8 is the bottom (player side).
export const MISSIONS = [
  {
    id: 1,
    name: 'The Ashen Field',
    objective: 'Defeat all Hollow',
    brief: 'An open field with brush to hide in and rubble to work around. Learn the ropes: move, then strike.',
    map: [
      '............',
      '....BB......',
      '..R....H....',
      '....H.......',
      '.......BB...',
      '.....R......',
      '..B.........',
      '............',
      '....B.......',
    ],
    playerSpawns: [[3, 7], [4, 8], [6, 8], [7, 7]],
    enemies: [
      { cls: 'grunt', at: [5, 1] },
      { cls: 'skirmisher', at: [8, 2] },
      { cls: 'grunt', at: [3, 2] },
    ],
  },
  {
    id: 2,
    name: 'The Broken Bridge',
    objective: 'Defeat all Hollow',
    brief: 'A river cuts the field in two. Water costs 2 move — cross at the bridge, or wade and arrive late.',
    map: [
      '......W.....',
      '...B..W..B..',
      '......W.....',
      '..R...W..H..',
      '......W.....',
      '......W.....',
      '..B...W.....',
      '......W..B..',
      '......W.....',
    ],
    playerSpawns: [[3, 7], [4, 8], [6, 8], [7, 7]],
    enemies: [
      { cls: 'grunt', at: [4, 1] },
      { cls: 'skirmisher', at: [8, 1] },
      { cls: 'brute', at: [6, 2] },
      { cls: 'grunt', at: [9, 3] },
    ],
  },
  {
    id: 3,
    name: 'The High March',
    objective: 'Defeat all Hollow',
    brief: 'The Hollow hold the high ground and the brush. Take the ridge first — a shot from above hits harder.',
    map: [
      '...HHHHH....',
      '..HHHHHHH.B.',
      '...HHHHH....',
      '......B.....',
      '..B.....R...',
      '......R.....',
      '...B........',
      '............',
      '....B.......',
    ],
    playerSpawns: [[3, 7], [4, 8], [6, 8], [7, 7]],
    enemies: [
      { cls: 'grunt', at: [5, 1] },
      { cls: 'skirmisher', at: [8, 1] },
      { cls: 'brute', at: [4, 2] },
      { cls: 'skirmisher', at: [2, 3] },
      { cls: 'grunt', at: [9, 2] },
    ],
  },
];

// The order the four player classes join the squad.
export const SQUAD_ORDER = ['vanguard', 'ranger', 'arcanist', 'mendicant'];

// Small deterministic hash for per-tile shading so the board never looks flat.
export function tileHash(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
