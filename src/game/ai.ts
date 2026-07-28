/**
 * Bot opponent — three difficulty tiers.
 *
 * The bot always plays the `enemy` side. Each tier differs in three ways:
 *   • how much elixir it hoards before committing,
 *   • how quickly it reacts (think delay), and
 *   • how smart its card + placement choice is (random → counter-play).
 */
import {
  World, Difficulty, CARDS, deployCard, ARENA_W, RIVER_Y, RIVER_HALF, Side,
} from './engine';

interface BotState {
  timer: number; // counts down to the next decision
}

export function createBot(): BotState {
  return { timer: 1.5 };
}

const TIER = {
  easy: { minElixir: 8, think: 2.6, smart: 0 },
  medium: { minElixir: 5, think: 1.5, smart: 0.6 },
  hard: { minElixir: 4, think: 0.9, smart: 1 },
} as const;

const ENEMY: Side = 'enemy';
const LANES = { left: 90, right: 270 };

export function updateBot(world: World, bot: BotState, diff: Difficulty, dt: number): void {
  if (world.status !== 'playing') return;
  const cfg = TIER[diff];
  bot.timer -= dt;
  if (bot.timer > 0) return;
  bot.timer = cfg.think * (0.7 + Math.random() * 0.6);

  if (world.enemyElixir < cfg.minElixir) return;

  const hand = world.enemyHand.slots;
  const affordable = hand
    .map((id, slot) => ({ id, slot, card: CARDS[id] }))
    .filter((c) => c.card.cost <= world.enemyElixir);
  if (affordable.length === 0) return;

  // Where is the player pushing? (their troops on the bot's half, or advancing)
  const threats = world.units.filter((u) => u.side === 'player');
  const threatLane = laneOfThreats(threats);

  // ── Card choice ──────────────────────────────────────────────────────────
  let pick = affordable[Math.floor(Math.random() * affordable.length)];
  if (Math.random() < cfg.smart) {
    pick = chooseSmart(world, affordable, threats) ?? pick;
  }

  // ── Placement ────────────────────────────────────────────────────────────
  const card = pick.card;
  let x: number;
  let y: number;

  if (card.kind === 'spell') {
    const target = biggestCluster(threats);
    if (!target) return; // no reason to waste a spell
    x = target.x;
    y = target.y;
  } else if (cfg.smart > 0 && threatLane !== null) {
    // Defend the lane under attack, dropping just in front of the king.
    x = LANES[threatLane] + (Math.random() * 30 - 15);
    y = RIVER_Y - RIVER_HALF - 40 + Math.random() * 30;
  } else {
    // Push a lane. Smarter bots deploy tanks at the back to build a push.
    const lane = Math.random() < 0.5 ? 'left' : 'right';
    x = LANES[lane] + (Math.random() * 30 - 15);
    y = card.targetsBuildingsOnly ? 90 : 120 + Math.random() * 60;
  }

  x = Math.max(20, Math.min(ARENA_W - 20, x));
  deployCard(world, ENEMY, pick.slot, x, y);
}

function laneOfThreats(threats: { x: number; y: number }[]): 'left' | 'right' | null {
  const advancing = threats.filter((u) => u.y < RIVER_Y + 80);
  if (advancing.length === 0) return null;
  const avgX = advancing.reduce((s, u) => s + u.x, 0) / advancing.length;
  return avgX < ARENA_W / 2 ? 'left' : 'right';
}

function biggestCluster(threats: { x: number; y: number }[]): { x: number; y: number } | null {
  // Only fireball when it would hit several units, and only on the bot's half.
  const eligible = threats.filter((u) => u.y < RIVER_Y + 120);
  if (eligible.length < 2) return null;
  let best: { x: number; y: number } | null = null;
  let bestN = 1;
  for (const a of eligible) {
    const near = eligible.filter((b) => Math.hypot(a.x - b.x, a.y - b.y) <= 42);
    if (near.length > bestN) {
      bestN = near.length;
      const cx = near.reduce((s, u) => s + u.x, 0) / near.length;
      const cy = near.reduce((s, u) => s + u.y, 0) / near.length;
      best = { x: cx, y: cy };
    }
  }
  return bestN >= 2 ? best : null;
}

function chooseSmart(
  world: World,
  affordable: { id: string; slot: number; card: typeof CARDS[string] }[],
  threats: { card: string; hp: number }[],
): { id: string; slot: number; card: typeof CARDS[string] } | null {
  // Under pressure, prefer a defensive answer; otherwise build a push.
  const underPressure = threats.some((u) => CARDS[u.card]?.hp && CARDS[u.card].hp! > 300);
  const airThreat = threats.some((u) => CARDS[u.card]?.flying);
  const has = (id: string) => affordable.find((c) => c.id === id);

  // Air needs an air-targeting answer.
  if (airThreat) {
    const air = has('musketeer') ?? has('archers') ?? has('minions') ?? has('fireball');
    if (air) return air;
  }
  if (threats.length >= 2 && has('fireball')) return has('fireball')!;
  if (underPressure) {
    // Answer a big tank with ranged DPS or a splash unit.
    return has('musketeer') ?? has('valkyrie') ?? has('archers') ?? has('knight') ?? null;
  }
  // No immediate threat: start a push with the tank if we're rich.
  if (world.enemyElixir >= 8 && has('giant')) return has('giant')!;
  return has('knight') ?? has('hogrider') ?? has('musketeer') ?? null;
}
