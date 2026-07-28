/**
 * 2D sprite layer — hand-drawn vector art on the canvas.
 *
 * No external image assets: every troop, tower and arena tile is drawn with
 * canvas primitives so the whole game stays self-contained. The goal is the
 * chunky, readable, top-down-3/4 look of the original — stone castle towers,
 * standing character figures, and a team-coloured "aura" ring under each troop
 * so you can always tell whose is whose.
 */
import {
  ARENA_W, ARENA_H, RIVER_Y, RIVER_HALF, BRIDGES,
  CARDS, unitRadius, Tower, Unit, World,
} from './engine';

type Ctx = CanvasRenderingContext2D;

const TEAM = {
  player: { ring: '#3da5ff', glow: 'rgba(61,165,255,0.30)', trim: '#1e5fb0', banner: '#2f7fe0' },
  enemy: { ring: '#ff5b5b', glow: 'rgba(255,91,91,0.30)', trim: '#a11f1f', banner: '#d63b3b' },
};

const GRASS_LIGHT = '#5bb14b';
const GRASS_DARK = '#4fa441';
const GRASS_BLADE = 'rgba(38,110,40,0.35)';

// ─── tiny helpers ─────────────────────────────────────────────────────────────
function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function ellipse(ctx: Ctx, cx: number, cy: number, rx: number, ry: number) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
}

function shadow(ctx: Ctx, cx: number, cy: number, rx: number, ry: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.20)';
  ellipse(ctx, cx, cy, rx, ry);
  ctx.fill();
}

// Deterministic decorative grass tufts (computed once, never per-frame random).
function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const TUFTS: { x: number; y: number }[] = (() => {
  const rng = mulberry32(1337);
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < 70; i++) {
    const y = rng() * ARENA_H;
    if (Math.abs(y - RIVER_Y) < RIVER_HALF + 6) continue; // keep off the water
    out.push({ x: rng() * ARENA_W, y });
  }
  return out;
})();

// ─── arena ────────────────────────────────────────────────────────────────────
export function drawArena(ctx: Ctx) {
  const tile = 20;
  for (let ry = 0; ry < ARENA_H; ry += tile) {
    for (let cx = 0; cx < ARENA_W; cx += tile) {
      ctx.fillStyle = (((cx / tile) + (ry / tile)) % 2 === 0) ? GRASS_LIGHT : GRASS_DARK;
      ctx.fillRect(cx, ry, tile, tile);
    }
  }
  // grass blades
  ctx.strokeStyle = GRASS_BLADE;
  ctx.lineWidth = 1;
  for (const t of TUFTS) {
    ctx.beginPath();
    ctx.moveTo(t.x, t.y);
    ctx.lineTo(t.x - 2, t.y - 4);
    ctx.moveTo(t.x, t.y);
    ctx.lineTo(t.x, t.y - 5);
    ctx.moveTo(t.x, t.y);
    ctx.lineTo(t.x + 2, t.y - 4);
    ctx.stroke();
  }
  // inner arena border
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, ARENA_W - 3, ARENA_H - 3);
}

export function drawDeployZone(ctx: Ctx, world: World, now: number) {
  const pulse = 0.06 + 0.05 * (0.5 + 0.5 * Math.sin(now * 0.005));
  ctx.fillStyle = `rgba(61,165,255,${pulse})`;
  ctx.fillRect(0, RIVER_Y + RIVER_HALF, ARENA_W, ARENA_H - (RIVER_Y + RIVER_HALF));
  const leftAlive = world.towers.some((t) => t.side === 'enemy' && t.lane === 'left');
  const rightAlive = world.towers.some((t) => t.side === 'enemy' && t.lane === 'right');
  if (!leftAlive) ctx.fillRect(0, 0, ARENA_W / 2, RIVER_Y - RIVER_HALF);
  if (!rightAlive) ctx.fillRect(ARENA_W / 2, 0, ARENA_W / 2, RIVER_Y - RIVER_HALF);
  // dashed boundary along the river on the player's side
  ctx.save();
  ctx.setLineDash([7, 6]);
  ctx.lineDashOffset = -(now * 0.02) % 13;
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, RIVER_Y + RIVER_HALF + 1);
  ctx.lineTo(ARENA_W, RIVER_Y + RIVER_HALF + 1);
  ctx.stroke();
  ctx.restore();
}

export function drawRiver(ctx: Ctx, now: number) {
  const top = RIVER_Y - RIVER_HALF;
  const h = RIVER_HALF * 2;
  const grad = ctx.createLinearGradient(0, top, 0, top + h);
  grad.addColorStop(0, '#3aa0e6');
  grad.addColorStop(0.5, '#2b7fd6');
  grad.addColorStop(1, '#3aa0e6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, top, ARENA_W, h);
  // moving highlight ripples
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    const yy = top + 6 + i * 8;
    ctx.beginPath();
    for (let x = 0; x <= ARENA_W; x += 8) {
      const wob = Math.sin((x + now * 0.05 + i * 30) * 0.12) * 1.6;
      if (x === 0) ctx.moveTo(x, yy + wob);
      else ctx.lineTo(x, yy + wob);
    }
    ctx.stroke();
  }
  // banks
  ctx.fillStyle = '#3f7a2f';
  ctx.fillRect(0, top - 2, ARENA_W, 2);
  ctx.fillRect(0, top + h, ARENA_W, 2);

  // wooden bridges
  for (const bx of BRIDGES) {
    const bw = 40;
    const x0 = bx - bw / 2;
    ctx.fillStyle = '#9c6b34';
    ctx.fillRect(x0, top - 2, bw, h + 4);
    // planks
    ctx.strokeStyle = 'rgba(60,36,12,0.55)';
    ctx.lineWidth = 1;
    for (let py = top; py < top + h; py += 5) {
      ctx.beginPath();
      ctx.moveTo(x0, py);
      ctx.lineTo(x0 + bw, py);
      ctx.stroke();
    }
    // side rails
    ctx.fillStyle = '#7a4f22';
    ctx.fillRect(x0 - 3, top - 2, 3, h + 4);
    ctx.fillRect(x0 + bw, top - 2, 3, h + 4);
  }
}

// ─── towers ───────────────────────────────────────────────────────────────────
export function drawTower(ctx: Ctx, t: Tower) {
  const king = t.kind === 'king';
  const w = king ? 54 : 42;
  const h = king ? 50 : 40;
  const team = TEAM[t.side];
  const cx = t.x;
  const cy = t.y;
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;

  shadow(ctx, cx, cy + h * 0.42, w * 0.56, h * 0.2);

  // stone body
  const grad = ctx.createLinearGradient(0, y0, 0, y0 + h);
  grad.addColorStop(0, '#d8d2c4');
  grad.addColorStop(1, '#a49a86');
  ctx.fillStyle = grad;
  rr(ctx, x0, y0, w, h, 6);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = team.trim;
  ctx.stroke();

  // stone brick lines
  ctx.strokeStyle = 'rgba(0,0,0,0.10)';
  ctx.lineWidth = 1;
  for (let by = y0 + h / 3; by < y0 + h - 2; by += h / 3) {
    ctx.beginPath();
    ctx.moveTo(x0 + 2, by);
    ctx.lineTo(x0 + w - 2, by);
    ctx.stroke();
  }

  // battlements (merlons)
  const merlons = king ? 5 : 4;
  const seg = w / (merlons * 2 - 1);
  ctx.fillStyle = '#c8c1b1';
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 1.5;
  for (let i = 0; i < merlons; i++) {
    const mx = x0 + i * 2 * seg;
    rr(ctx, mx, y0 - 6, seg, 8, 1.5);
    ctx.fill();
    ctx.stroke();
  }

  // team banner over the front face
  ctx.fillStyle = team.banner;
  const bw = king ? 16 : 12;
  ctx.fillRect(cx - bw / 2, y0 + 4, bw, h * 0.55);
  ctx.beginPath();
  ctx.moveTo(cx - bw / 2, y0 + 4 + h * 0.55);
  ctx.lineTo(cx, y0 + 4 + h * 0.55 - 5);
  ctx.lineTo(cx + bw / 2, y0 + 4 + h * 0.55);
  ctx.closePath();
  ctx.fill();

  if (king) {
    // golden crown emblem on the banner
    drawCrown(ctx, cx, y0 + 16, 12);
    // gate at the base
    ctx.fillStyle = 'rgba(40,26,12,0.75)';
    rr(ctx, cx - 7, y0 + h - 14, 14, 14, 4);
    ctx.fill();
  } else {
    // arrow slit / cannon port
    ctx.fillStyle = 'rgba(30,30,40,0.7)';
    ctx.fillRect(cx - 2.5, y0 + h * 0.5, 5, h * 0.32);
  }

  if (king && !t.active) {
    // dormant king reads darker
    ctx.fillStyle = 'rgba(20,24,40,0.32)';
    rr(ctx, x0, y0 - 6, w, h + 6, 6);
    ctx.fill();
  }

  drawHpBar(ctx, cx, y0 - 11, w + 4, t.hp / t.maxHp, t.side);
}

function drawCrown(ctx: Ctx, cx: number, cy: number, w: number) {
  ctx.fillStyle = '#f4c542';
  ctx.strokeStyle = '#b8891f';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, cy + 5);
  ctx.lineTo(cx - w / 2, cy - 2);
  ctx.lineTo(cx - w / 4, cy + 2);
  ctx.lineTo(cx, cy - 5);
  ctx.lineTo(cx + w / 4, cy + 2);
  ctx.lineTo(cx + w / 2, cy - 2);
  ctx.lineTo(cx + w / 2, cy + 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e5443b';
  ellipse(ctx, cx, cy + 2, 1.6, 1.6);
  ctx.fill();
}

// ─── troops ───────────────────────────────────────────────────────────────────
const SKIN = '#e8b98f';

export function drawUnit(ctx: Ctx, u: Unit, now: number) {
  const card = CARDS[u.card];
  const r = unitRadius(card);
  const team = TEAM[u.side];
  const bob = Math.sin(now * 0.008 + (u.x + u.y) * 0.25) * 1.2;

  // team aura ring under the troop
  ctx.fillStyle = team.glow;
  ellipse(ctx, u.x, u.y + r * 0.5, r * 1.05, r * 0.5);
  ctx.fill();
  ctx.strokeStyle = team.ring;
  ctx.lineWidth = 2;
  ellipse(ctx, u.x, u.y + r * 0.5, r * 1.05, r * 0.5);
  ctx.stroke();

  shadow(ctx, u.x, u.y + r * 0.5, r * 0.75, r * 0.3);

  const cy = u.y - r * 0.15 + bob;
  const face = u.side === 'player' ? -1 : 1; // weapons point toward the enemy
  const drawer = CHARS[u.card] ?? CHARS.knight;
  drawer(ctx, u.x, cy, r, face);

  drawHpBar(ctx, u.x, u.y - r - 6, r * 2 + 4, u.hp / u.maxHp, u.side);
}

type CharFn = (ctx: Ctx, x: number, y: number, r: number, face: number) => void;

function limbBody(ctx: Ctx, x: number, y: number, r: number, color: string, outline: string) {
  ctx.fillStyle = color;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.5;
  rr(ctx, x - r * 0.55, y - r * 0.2, r * 1.1, r * 1.1, r * 0.35);
  ctx.fill();
  ctx.stroke();
}

function head(ctx: Ctx, x: number, y: number, r: number, color = SKIN) {
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1;
  ellipse(ctx, x, y, r * 0.42, r * 0.42);
  ctx.fill();
  ctx.stroke();
}

const CHARS: Record<string, CharFn> = {
  knight: (ctx, x, y, r) => {
    // legs
    ctx.fillStyle = '#5a626e';
    ctx.fillRect(x - r * 0.4, y + r * 0.7, r * 0.3, r * 0.5);
    ctx.fillRect(x + r * 0.1, y + r * 0.7, r * 0.3, r * 0.5);
    limbBody(ctx, x, y, r, '#c8ccd4', '#6b7280'); // armour
    // shield
    ctx.fillStyle = '#4a86d8';
    ctx.strokeStyle = '#274c86';
    ctx.lineWidth = 1.5;
    rr(ctx, x - r * 0.9, y, r * 0.5, r * 0.7, r * 0.2);
    ctx.fill(); ctx.stroke();
    // helmet
    head(ctx, x, y - r * 0.5, r, '#d0d4dc');
    ctx.fillStyle = '#2b3140';
    ctx.fillRect(x - r * 0.28, y - r * 0.55, r * 0.56, r * 0.14); // visor
  },
  archers: (ctx, x, y, r, face) => {
    ctx.fillStyle = '#4b3a6b';
    ctx.fillRect(x - r * 0.35, y + r * 0.7, r * 0.25, r * 0.5);
    ctx.fillRect(x + r * 0.1, y + r * 0.7, r * 0.25, r * 0.5);
    limbBody(ctx, x, y, r, '#7a5bb0', '#4b3a6b'); // purple tunic
    head(ctx, x, y - r * 0.5, r);
    ctx.fillStyle = '#4b3a6b'; // hood
    ctx.beginPath();
    ctx.arc(x, y - r * 0.55, r * 0.45, Math.PI, 0);
    ctx.fill();
    // bow
    ctx.strokeStyle = '#8a5a24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x + face * r * 0.7, y + r * 0.1, r * 0.6, -Math.PI / 2.2, Math.PI / 2.2);
    ctx.stroke();
  },
  goblins: (ctx, x, y, r) => {
    limbBody(ctx, x, y, r * 0.85, '#6fbf4a', '#3f7a28'); // green body
    // ears
    ctx.fillStyle = '#6fbf4a';
    ctx.strokeStyle = '#3f7a28';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.5, y - r * 0.35);
    ctx.lineTo(x - r * 0.95, y - r * 0.55);
    ctx.lineTo(x - r * 0.4, y - r * 0.05);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + r * 0.5, y - r * 0.35);
    ctx.lineTo(x + r * 0.95, y - r * 0.55);
    ctx.lineTo(x + r * 0.4, y - r * 0.05);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    head(ctx, x, y - r * 0.35, r * 0.95, '#7ccb54');
    // eyes
    ctx.fillStyle = '#fff';
    ellipse(ctx, x - r * 0.18, y - r * 0.38, r * 0.12, r * 0.12); ctx.fill();
    ellipse(ctx, x + r * 0.18, y - r * 0.38, r * 0.12, r * 0.12); ctx.fill();
    ctx.fillStyle = '#111';
    ellipse(ctx, x - r * 0.18, y - r * 0.38, r * 0.05, r * 0.05); ctx.fill();
    ellipse(ctx, x + r * 0.18, y - r * 0.38, r * 0.05, r * 0.05); ctx.fill();
  },
  giant: (ctx, x, y, r) => {
    ctx.fillStyle = '#8a5a2a';
    ctx.fillRect(x - r * 0.5, y + r * 0.8, r * 0.4, r * 0.5);
    ctx.fillRect(x + r * 0.1, y + r * 0.8, r * 0.4, r * 0.5);
    limbBody(ctx, x, y, r * 1.35, '#d9a15b', '#9c6b32'); // big body
    // fists
    ctx.fillStyle = '#d9a15b';
    ctx.strokeStyle = '#9c6b32';
    ellipse(ctx, x - r * 0.95, y + r * 0.3, r * 0.3, r * 0.3); ctx.fill(); ctx.stroke();
    ellipse(ctx, x + r * 0.95, y + r * 0.3, r * 0.3, r * 0.3); ctx.fill(); ctx.stroke();
    head(ctx, x, y - r * 0.7, r * 1.2, '#e2ac66');
    ctx.fillStyle = '#7a4a24'; // hair
    ctx.beginPath();
    ctx.arc(x, y - r * 0.78, r * 0.5, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = '#5a3418'; // angry brow
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.28, y - r * 0.72);
    ctx.lineTo(x - r * 0.05, y - r * 0.62);
    ctx.moveTo(x + r * 0.28, y - r * 0.72);
    ctx.lineTo(x + r * 0.05, y - r * 0.62);
    ctx.stroke();
  },
  musketeer: (ctx, x, y, r, face) => {
    ctx.fillStyle = '#26406b';
    ctx.fillRect(x - r * 0.35, y + r * 0.7, r * 0.25, r * 0.5);
    ctx.fillRect(x + r * 0.1, y + r * 0.7, r * 0.25, r * 0.5);
    limbBody(ctx, x, y, r, '#3f6fb0', '#26406b'); // blue coat
    // musket
    ctx.strokeStyle = '#3a2a1a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x - face * r * 0.3, y + r * 0.2);
    ctx.lineTo(x + face * r * 1.1, y - r * 0.35);
    ctx.stroke();
    head(ctx, x, y - r * 0.5, r);
    // wide-brim hat
    ctx.fillStyle = '#2a3550';
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.7, r * 0.6, r * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    rr(ctx, x - r * 0.28, y - r * 1.0, r * 0.56, r * 0.35, 2);
    ctx.fill();
  },
};

// ─── spell blast + hp bar ─────────────────────────────────────────────────────
export function drawBlast(ctx: Ctx, b: { x: number; y: number; r: number; life: number }) {
  const grow = 1 + (0.35 - b.life);
  const a = Math.max(0, b.life / 0.35);
  const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * grow);
  grad.addColorStop(0, `rgba(255,240,140,${a})`);
  grad.addColorStop(0.5, `rgba(255,140,20,${a * 0.9})`);
  grad.addColorStop(1, `rgba(200,40,10,0)`);
  ctx.fillStyle = grad;
  ellipse(ctx, b.x, b.y, b.r * grow, b.r * grow);
  ctx.fill();
}

function drawHpBar(ctx: Ctx, cx: number, cy: number, w: number, frac: number, side: 'player' | 'enemy') {
  if (frac >= 1) return;
  const bw = Math.max(w, 16);
  const bh = 4;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  rr(ctx, cx - bw / 2 - 1, cy - 1, bw + 2, bh + 2, 2);
  ctx.fill();
  ctx.fillStyle = side === 'player' ? '#43d15a' : '#ff4d4d';
  rr(ctx, cx - bw / 2, cy, bw * Math.max(0, frac), bh, 1.5);
  ctx.fill();
}
