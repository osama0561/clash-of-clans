/**
 * Clash Royale — minimal essential engine (framework-agnostic, pure TypeScript).
 *
 * Everything here is plain data + functions that mutate a `World` object. The
 * React layer only renders the world and forwards player input; all rules live
 * here so the game is easy to reason about and test.
 */

// ─── Arena geometry (logical units — the canvas scales to fit) ──────────────
export const ARENA_W = 360;
export const ARENA_H = 620;
export const RIVER_Y = 310; // centre line of the river
export const RIVER_HALF = 16; // half the river's height
export const BRIDGES = [80, 280]; // x of the two crossing points

export type Side = 'player' | 'enemy';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type Status = 'playing' | 'player' | 'enemy' | 'draw';

export const MATCH_TIME = 180; // seconds of normal time
export const OVERTIME = 60; // sudden-death seconds if crowns are tied
export const ELIXIR_MAX = 10;
export const ELIXIR_TIME = 2.8; // seconds per elixir (single rate)

// ─── Card / troop definitions ───────────────────────────────────────────────
export interface CardDef {
  id: string;
  name: string;
  icon: string; // emoji, keeps things asset-free
  cost: number;
  kind: 'troop' | 'spell';
  // troop stats (per unit)
  hp?: number;
  damage?: number;
  attackSpeed?: number; // seconds between hits
  range?: number; // 0 = melee-ish
  speed?: number; // px / second
  radius?: number;
  count?: number; // how many units spawn
  targetsBuildingsOnly?: boolean;
  flying?: boolean; // ignores the river, only hit by air-targeting attacks
  airTarget?: boolean; // can attack flying units
  // area damage: for spells (target point) and for splash troops (on each hit)
  splashRadius?: number;
}

export const CARDS: Record<string, CardDef> = {
  knight: {
    id: 'knight', name: 'Knight', icon: '🛡️', cost: 3, kind: 'troop',
    hp: 690, damage: 79, attackSpeed: 1.1, range: 6, speed: 46, radius: 12, count: 1,
  },
  archers: {
    id: 'archers', name: 'Archers', icon: '🏹', cost: 3, kind: 'troop',
    hp: 125, damage: 42, attackSpeed: 1.0, range: 100, speed: 46, radius: 9, count: 2,
    airTarget: true,
  },
  minions: {
    id: 'minions', name: 'Minions', icon: '🦇', cost: 3, kind: 'troop',
    hp: 100, damage: 44, attackSpeed: 1.0, range: 40, speed: 68, radius: 9, count: 3,
    flying: true, airTarget: true,
  },
  valkyrie: {
    id: 'valkyrie', name: 'Valkyrie', icon: '🪓', cost: 4, kind: 'troop',
    hp: 940, damage: 122, attackSpeed: 1.5, range: 8, speed: 44, radius: 13, count: 1,
    splashRadius: 28,
  },
  giant: {
    id: 'giant', name: 'Giant', icon: '🗿', cost: 5, kind: 'troop',
    hp: 2200, damage: 126, attackSpeed: 1.5, range: 6, speed: 30, radius: 16, count: 1,
    targetsBuildingsOnly: true,
  },
  musketeer: {
    id: 'musketeer', name: 'Musketeer', icon: '🔫', cost: 4, kind: 'troop',
    hp: 360, damage: 103, attackSpeed: 1.0, range: 110, speed: 42, radius: 11, count: 1,
    airTarget: true,
  },
  hogrider: {
    id: 'hogrider', name: 'Hog Rider', icon: '🐗', cost: 4, kind: 'troop',
    hp: 800, damage: 120, attackSpeed: 1.6, range: 8, speed: 82, radius: 13, count: 1,
    targetsBuildingsOnly: true,
  },
  fireball: {
    id: 'fireball', name: 'Fireball', icon: '🔥', cost: 4, kind: 'spell',
    damage: 340, splashRadius: 44, airTarget: true,
  },
};

// Both players share the same 8-card deck; the hand shows 4 and cycles like the
// real game (play one → it goes to the back, the next card slides in).
export const DECK = [
  'knight', 'archers', 'minions', 'valkyrie', 'giant', 'musketeer', 'hogrider', 'fireball',
];

// ─── Live entities ──────────────────────────────────────────────────────────
export interface Unit {
  id: number;
  side: Side;
  card: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  cooldown: number; // time until next attack
  targetsBuildingsOnly: boolean;
  flying: boolean;
}

export interface Tower {
  id: number;
  side: Side;
  kind: 'king' | 'princess';
  lane: 'left' | 'right' | 'center';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  cooldown: number;
  active: boolean; // king towers start dormant
}

export interface Hand {
  slots: string[]; // 4 visible cards
  queue: string[]; // remaining cards in cycle order
}

export interface World {
  units: Unit[];
  towers: Tower[];
  playerElixir: number;
  enemyElixir: number;
  playerHand: Hand;
  enemyHand: Hand;
  time: number; // seconds elapsed
  status: Status;
  overtime: boolean;
  nextId: number;
  // transient visual effects (spell blasts) for the renderer
  blasts: { x: number; y: number; r: number; life: number }[];
}

// Tower tuning
const PRINCESS = { hp: 1500, damage: 92, attackSpeed: 0.8, range: 108, radius: 16 };
const KING = { hp: 2600, damage: 108, attackSpeed: 1.0, range: 108, radius: 20 };

function makeTowers(side: Side, startId: number): Tower[] {
  const top = side === 'enemy';
  const kingY = top ? 56 : ARENA_H - 56;
  const princessY = top ? 138 : ARENA_H - 138;
  return [
    {
      id: startId, side, kind: 'king', lane: 'center', x: 180, y: kingY,
      hp: KING.hp, maxHp: KING.hp, cooldown: 0, active: false,
    },
    {
      id: startId + 1, side, kind: 'princess', lane: 'left', x: 74, y: princessY,
      hp: PRINCESS.hp, maxHp: PRINCESS.hp, cooldown: 0, active: true,
    },
    {
      id: startId + 2, side, kind: 'princess', lane: 'right', x: 286, y: princessY,
      hp: PRINCESS.hp, maxHp: PRINCESS.hp, cooldown: 0, active: true,
    },
  ];
}

function dealHand(): Hand {
  const order = shuffle([...DECK]);
  return { slots: order.slice(0, 4), queue: order.slice(4) };
}

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function createWorld(): World {
  return {
    units: [],
    towers: [...makeTowers('player', 100), ...makeTowers('enemy', 200)],
    playerElixir: 5,
    enemyElixir: 5,
    playerHand: dealHand(),
    enemyHand: dealHand(),
    time: 0,
    status: 'playing',
    overtime: false,
    nextId: 1,
    blasts: [],
  };
}

// ─── Helpers ────────────────────────────────────────────────────────────────
function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function unitRadius(card: CardDef): number {
  return card.radius ?? 8;
}

function elixirRate(world: World): number {
  // Double elixir during the final minute of normal time and in overtime.
  const fast = world.overtime || world.time > MATCH_TIME - 60;
  return (fast ? 2 : 1) / ELIXIR_TIME;
}

export function towerCrowns(world: World): { player: number; enemy: number } {
  // A "crown" is an enemy tower you've destroyed.
  const alive = (s: Side) => world.towers.filter((t) => t.side === s).length;
  return { player: 3 - alive('enemy'), enemy: 3 - alive('player') };
}

/** Region where `side` is allowed to deploy troops. */
export function canDeploy(world: World, side: Side, x: number, y: number): boolean {
  if (x < 10 || x > ARENA_W - 10 || y < 10 || y > ARENA_H - 10) return false;
  const ownHalf = side === 'player' ? y > RIVER_Y + RIVER_HALF : y < RIVER_Y - RIVER_HALF;
  if (ownHalf) return true;
  // Once you destroy an enemy princess tower, that lane's forward area unlocks.
  const enemySide: Side = side === 'player' ? 'enemy' : 'player';
  const leftAlive = world.towers.some((t) => t.side === enemySide && t.lane === 'left');
  const rightAlive = world.towers.some((t) => t.side === enemySide && t.lane === 'right');
  const forward = side === 'player' ? y <= RIVER_Y - RIVER_HALF : y >= RIVER_Y + RIVER_HALF;
  if (!forward) return false;
  if (!leftAlive && x < ARENA_W / 2) return true;
  if (!rightAlive && x >= ARENA_W / 2) return true;
  return false;
}

/**
 * Try to play a card. Returns true on success. Handles elixir cost, hand
 * cycling and spawning units (or resolving a spell).
 */
export function deployCard(world: World, side: Side, slot: number, x: number, y: number): boolean {
  const hand = side === 'player' ? world.playerHand : world.enemyHand;
  const cardId = hand.slots[slot];
  if (!cardId) return false;
  const card = CARDS[cardId];
  const elixir = side === 'player' ? world.playerElixir : world.enemyElixir;
  if (elixir < card.cost) return false;
  if (!canDeploy(world, side, x, y)) return false;

  if (card.kind === 'spell') {
    resolveSpell(world, side, card, x, y);
  } else {
    spawnTroop(world, side, card, x, y);
  }

  // Pay and cycle the hand: played card goes to the back of the queue.
  if (side === 'player') world.playerElixir -= card.cost;
  else world.enemyElixir -= card.cost;
  hand.queue.push(cardId);
  hand.slots[slot] = hand.queue.shift()!;
  return true;
}

function spawnTroop(world: World, side: Side, card: CardDef, x: number, y: number): void {
  const n = card.count ?? 1;
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * Math.PI * 2;
    const off = n > 1 ? 12 : 0;
    world.units.push({
      id: world.nextId++,
      side,
      card: card.id,
      x: clamp(x + Math.cos(angle) * off, 10, ARENA_W - 10),
      y: clamp(y + Math.sin(angle) * off, 10, ARENA_H - 10),
      hp: card.hp!,
      maxHp: card.hp!,
      cooldown: 0,
      targetsBuildingsOnly: !!card.targetsBuildingsOnly,
      flying: !!card.flying,
    });
  }
}

function resolveSpell(world: World, side: Side, card: CardDef, x: number, y: number): void {
  const r = card.splashRadius!;
  const foe: Side = side === 'player' ? 'enemy' : 'player';
  world.units.forEach((u) => {
    if (u.side !== foe) return;
    if (u.flying && !card.airTarget) return;
    if (dist(u.x, u.y, x, y) <= r + (CARDS[u.card].radius ?? 8)) u.hp -= card.damage!;
  });
  world.towers.forEach((t) => {
    if (t.side === foe && dist(t.x, t.y, x, y) <= r + 16) {
      damageTower(t, card.damage! * 0.4); // spells chip towers less
    }
  });
  world.blasts.push({ x, y, r, life: 0.35 });
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function damageTower(t: Tower, dmg: number): void {
  t.hp -= dmg;
  if (t.kind === 'king') t.active = true; // hitting the king wakes it
}

// ─── Main simulation step ───────────────────────────────────────────────────
export function update(world: World, dt: number): void {
  if (world.status !== 'playing') return;

  world.time += dt;
  world.playerElixir = Math.min(ELIXIR_MAX, world.playerElixir + elixirRate(world) * dt);
  world.enemyElixir = Math.min(ELIXIR_MAX, world.enemyElixir + elixirRate(world) * dt);

  // Wake a king tower whose guarding princess has fallen.
  world.towers.forEach((king) => {
    if (king.kind === 'king' && !king.active) {
      const princesses = world.towers.filter((t) => t.side === king.side && t.kind === 'princess');
      if (princesses.length < 2) king.active = true;
    }
  });

  world.units.forEach((u) => stepUnit(world, u, dt));
  world.towers.forEach((t) => stepTower(world, t, dt));

  // Remove the dead.
  world.units = world.units.filter((u) => u.hp > 0);
  const before = world.towers.length;
  world.towers = world.towers.filter((t) => t.hp > 0);
  if (world.towers.length !== before) checkKingDeath(world);

  // Fade spell blasts.
  world.blasts.forEach((b) => (b.life -= dt));
  world.blasts = world.blasts.filter((b) => b.life > 0);

  resolveOutcome(world);
}

interface Target {
  x: number;
  y: number;
  radius: number;
  hurt: (dmg: number) => void;
  alive: () => boolean;
}

function enemyTargets(world: World, u: Unit): Target[] {
  const foe: Side = u.side === 'player' ? 'enemy' : 'player';
  const card = CARDS[u.card];
  const towers: Target[] = world.towers
    .filter((t) => t.side === foe)
    .map((t) => ({
      x: t.x, y: t.y, radius: t.kind === 'king' ? KING.radius : PRINCESS.radius,
      hurt: (d: number) => damageTower(t, d),
      alive: () => t.hp > 0,
    }));
  if (u.targetsBuildingsOnly) return towers;
  const units: Target[] = world.units
    .filter((o) => o.side === foe && !(o.flying && !card.airTarget)) // can't hit air
    .map((o) => ({
      x: o.x, y: o.y, radius: CARDS[o.card].radius ?? 8,
      hurt: (d: number) => (o.hp -= d),
      alive: () => o.hp > 0,
    }));
  return [...units, ...towers];
}

/** Area damage around a point — used by splash troops on each hit. */
function applyAreaDamage(
  world: World, attacker: Side, x: number, y: number, radius: number, dmg: number, air: boolean,
): void {
  const foe: Side = attacker === 'player' ? 'enemy' : 'player';
  world.units.forEach((o) => {
    if (o.side !== foe || (o.flying && !air)) return;
    if (dist(o.x, o.y, x, y) <= radius + (CARDS[o.card].radius ?? 8)) o.hp -= dmg;
  });
  world.towers.forEach((t) => {
    if (t.side === foe && dist(t.x, t.y, x, y) <= radius + PRINCESS.radius) damageTower(t, dmg);
  });
}

const AGGRO = 92; // how far a unit will notice enemy troops

function stepUnit(world: World, u: Unit, dt: number): void {
  const card = CARDS[u.card];
  const targets = enemyTargets(world, u);
  if (targets.length === 0) return;

  // Pick the nearest reachable target. Troops (non-building targets) are only
  // noticed within aggro range; towers are always fair game.
  let best: Target | null = null;
  let bestD = Infinity;
  const towerRadii = new Set([KING.radius, PRINCESS.radius]);
  for (const t of targets) {
    const d = dist(u.x, u.y, t.x, t.y);
    const isTower = towerRadii.has(t.radius);
    if (!isTower && d - t.radius > AGGRO) continue;
    if (d < bestD) { bestD = d; best = t; }
  }
  if (!best) {
    // Nothing in range: march toward the nearest enemy tower.
    best = targets.reduce((a, b) =>
      dist(u.x, u.y, a.x, a.y) < dist(u.x, u.y, b.x, b.y) ? a : b);
    bestD = dist(u.x, u.y, best.x, best.y);
  }

  const edge = bestD - unitRadius(card) - best.radius;
  const reach = card.range! + 2;
  if (edge <= reach) {
    // In range — attack on cadence.
    u.cooldown -= dt;
    if (u.cooldown <= 0) {
      if (card.splashRadius) {
        applyAreaDamage(world, u.side, best.x, best.y, card.splashRadius, card.damage!, !!card.airTarget);
      } else {
        best.hurt(card.damage!);
      }
      u.cooldown = card.attackSpeed!;
    }
  } else {
    moveToward(u, best.x, best.y, card.speed! * dt);
  }
}

function moveToward(u: Unit, tx: number, ty: number, step: number): void {
  // Flying units fly straight over the river; ground units cross at a bridge.
  const crossing = !u.flying && Math.sign(u.y - RIVER_Y) !== Math.sign(ty - RIVER_Y);
  let gx = tx;
  let gy = ty;
  if (crossing && Math.abs(u.y - RIVER_Y) > RIVER_HALF) {
    gx = BRIDGES.reduce((a, b) => (Math.abs(b - u.x) < Math.abs(a - u.x) ? b : a));
    gy = RIVER_Y;
  }
  const d = dist(u.x, u.y, gx, gy);
  if (d < 0.01) return;
  u.x += ((gx - u.x) / d) * step;
  u.y += ((gy - u.y) / d) * step;
}

function stepTower(world: World, t: Tower, dt: number): void {
  if (!t.active && t.kind === 'king') return;
  const cfg = t.kind === 'king' ? KING : PRINCESS;
  const foe: Side = t.side === 'player' ? 'enemy' : 'player';
  let target: Unit | null = null;
  let bestD = Infinity;
  for (const u of world.units) {
    if (u.side !== foe) continue;
    const d = dist(t.x, t.y, u.x, u.y);
    if (d - (CARDS[u.card].radius ?? 8) <= cfg.range && d < bestD) { bestD = d; target = u; }
  }
  if (!target) return;
  t.cooldown -= dt;
  if (t.cooldown <= 0) {
    target.hp -= cfg.damage;
    t.cooldown = cfg.attackSpeed;
  }
}

function checkKingDeath(world: World): void {
  const playerKing = world.towers.some((t) => t.side === 'player' && t.kind === 'king');
  const enemyKing = world.towers.some((t) => t.side === 'enemy' && t.kind === 'king');
  if (!enemyKing) world.status = 'player';
  else if (!playerKing) world.status = 'enemy';
}

function resolveOutcome(world: World): void {
  if (world.status !== 'playing') return;
  const limit = world.overtime ? MATCH_TIME + OVERTIME : MATCH_TIME;
  if (world.time < limit) {
    // During overtime, the first tower to fall ends it (handled by crown check).
    if (world.overtime) {
      const c = towerCrowns(world);
      if (c.player !== c.enemy) world.status = c.player > c.enemy ? 'player' : 'enemy';
    }
    return;
  }
  const c = towerCrowns(world);
  if (c.player > c.enemy) world.status = 'player';
  else if (c.enemy > c.player) world.status = 'enemy';
  else if (!world.overtime) world.overtime = true; // go to sudden death
  else world.status = 'draw';
}
