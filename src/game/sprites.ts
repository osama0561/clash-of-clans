/**
 * 2D sprite layer — hand-drawn vector art on the canvas (no external images).
 *
 * Shaded castle towers, standing character figures with team-coloured aura
 * rings, a textured arena, animated water and planked bridges. Flying troops
 * hover above their shadow.
 */
import {
  ARENA_W, ARENA_H, RIVER_Y, RIVER_HALF, BRIDGES,
  CARDS, unitRadius, Tower, Unit, World,
} from './engine';

type Ctx = CanvasRenderingContext2D;

const TEAM = {
  player: { ring: '#40b0ff', glow: 'rgba(64,176,255,0.32)', trim: '#1c5fb4', banner: '#2f7fe0', bannerHi: '#5aa2ff' },
  enemy: { ring: '#ff5f5f', glow: 'rgba(255,95,95,0.32)', trim: '#a11f1f', banner: '#d63b3b', bannerHi: '#ff7a6b' },
};

const GRASS_LIGHT = '#5cb64c';
const GRASS_DARK = '#4fa542';
const GRASS_BLADE = 'rgba(34,104,36,0.4)';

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

function ell(ctx: Ctx, cx: number, cy: number, rx: number, ry: number) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
}

function vgrad(ctx: Ctx, y0: number, y1: number, c0: string, c1: string) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, c0);
  g.addColorStop(1, c1);
  return g;
}

function shadow(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, a = 0.22) {
  ctx.fillStyle = `rgba(0,0,0,${a})`;
  ell(ctx, cx, cy, rx, ry);
  ctx.fill();
}

// Deterministic decorative grass tufts (computed once).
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
  for (let i = 0; i < 80; i++) {
    const y = rng() * ARENA_H;
    if (Math.abs(y - RIVER_Y) < RIVER_HALF + 6) continue;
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
  ctx.strokeStyle = GRASS_BLADE;
  ctx.lineWidth = 1;
  for (const t of TUFTS) {
    ctx.beginPath();
    ctx.moveTo(t.x, t.y); ctx.lineTo(t.x - 2, t.y - 4);
    ctx.moveTo(t.x, t.y); ctx.lineTo(t.x, t.y - 5);
    ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + 2, t.y - 4);
    ctx.stroke();
  }
  // soft vignette
  const g = ctx.createRadialGradient(ARENA_W / 2, ARENA_H / 2, ARENA_H * 0.35, ARENA_W / 2, ARENA_H / 2, ARENA_H * 0.7);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.14)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);
}

export function drawDeployZone(ctx: Ctx, world: World, now: number) {
  const pulse = 0.06 + 0.05 * (0.5 + 0.5 * Math.sin(now * 0.005));
  ctx.fillStyle = `rgba(64,176,255,${pulse})`;
  ctx.fillRect(0, RIVER_Y + RIVER_HALF, ARENA_W, ARENA_H - (RIVER_Y + RIVER_HALF));
  const leftAlive = world.towers.some((t) => t.side === 'enemy' && t.lane === 'left');
  const rightAlive = world.towers.some((t) => t.side === 'enemy' && t.lane === 'right');
  if (!leftAlive) ctx.fillRect(0, 0, ARENA_W / 2, RIVER_Y - RIVER_HALF);
  if (!rightAlive) ctx.fillRect(ARENA_W / 2, 0, ARENA_W / 2, RIVER_Y - RIVER_HALF);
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
  ctx.fillStyle = vgrad(ctx, top, top + h, '#43a7ea', '#2b7ad2');
  ctx.fillRect(0, top, ARENA_W, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    const yy = top + 6 + i * 8;
    ctx.beginPath();
    for (let x = 0; x <= ARENA_W; x += 8) {
      const wob = Math.sin((x + now * 0.05 + i * 30) * 0.12) * 1.6;
      if (x === 0) ctx.moveTo(x, yy + wob); else ctx.lineTo(x, yy + wob);
    }
    ctx.stroke();
  }
  ctx.fillStyle = '#3f7a2f';
  ctx.fillRect(0, top - 2, ARENA_W, 2);
  ctx.fillRect(0, top + h, ARENA_W, 2);
  for (const bx of BRIDGES) {
    const bw = 42;
    const x0 = bx - bw / 2;
    ctx.fillStyle = vgrad(ctx, top, top + h, '#b07c40', '#8a5a2c');
    ctx.fillRect(x0, top - 2, bw, h + 4);
    ctx.strokeStyle = 'rgba(60,36,12,0.55)';
    ctx.lineWidth = 1;
    for (let py = top; py < top + h; py += 5) {
      ctx.beginPath(); ctx.moveTo(x0, py); ctx.lineTo(x0 + bw, py); ctx.stroke();
    }
    ctx.fillStyle = '#7a4f22';
    ctx.fillRect(x0 - 3, top - 2, 3, h + 4);
    ctx.fillRect(x0 + bw, top - 2, 3, h + 4);
  }
}

// ─── towers ───────────────────────────────────────────────────────────────────
export function drawTower(ctx: Ctx, t: Tower) {
  const king = t.kind === 'king';
  const w = king ? 56 : 44;
  const h = king ? 52 : 42;
  const team = TEAM[t.side];
  const cx = t.x, cy = t.y;
  const x0 = cx - w / 2, y0 = cy - h / 2;

  shadow(ctx, cx, cy + h * 0.44, w * 0.58, h * 0.2, 0.25);

  // body
  ctx.fillStyle = vgrad(ctx, y0, y0 + h, '#e2ddd0', '#a89e88');
  rr(ctx, x0, y0, w, h, 7); ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = team.trim; ctx.stroke();
  // left-side shade for volume
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  rr(ctx, x0, y0, w * 0.3, h, 7); ctx.fill();
  // brick lines
  ctx.strokeStyle = 'rgba(0,0,0,0.1)'; ctx.lineWidth = 1;
  for (let by = y0 + h / 3; by < y0 + h - 2; by += h / 3) {
    ctx.beginPath(); ctx.moveTo(x0 + 2, by); ctx.lineTo(x0 + w - 2, by); ctx.stroke();
  }
  // battlements
  const merlons = king ? 5 : 4;
  const seg = w / (merlons * 2 - 1);
  ctx.fillStyle = '#d3ccbb'; ctx.strokeStyle = team.trim; ctx.lineWidth = 1.5;
  for (let i = 0; i < merlons; i++) {
    const mx = x0 + i * 2 * seg;
    rr(ctx, mx, y0 - 7, seg, 9, 1.5); ctx.fill(); ctx.stroke();
  }
  // banner
  const bw = king ? 17 : 13;
  ctx.fillStyle = vgrad(ctx, y0 + 4, y0 + 4 + h * 0.55, team.bannerHi, team.banner);
  ctx.fillRect(cx - bw / 2, y0 + 4, bw, h * 0.55);
  ctx.beginPath();
  ctx.moveTo(cx - bw / 2, y0 + 4 + h * 0.55);
  ctx.lineTo(cx, y0 + 4 + h * 0.55 - 5);
  ctx.lineTo(cx + bw / 2, y0 + 4 + h * 0.55);
  ctx.closePath(); ctx.fill();

  if (king) {
    drawCrown(ctx, cx, y0 + 17, 13);
    ctx.fillStyle = 'rgba(40,26,12,0.75)';
    rr(ctx, cx - 7, y0 + h - 14, 14, 14, 4); ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(30,30,40,0.7)';
    ctx.fillRect(cx - 2.5, y0 + h * 0.5, 5, h * 0.32);
  }
  if (king && !t.active) {
    ctx.fillStyle = 'rgba(20,24,40,0.34)';
    rr(ctx, x0, y0 - 7, w, h + 7, 7); ctx.fill();
  }
  drawHpBar(ctx, cx, y0 - 12, w + 4, t.hp / t.maxHp, t.side);
}

function drawCrown(ctx: Ctx, cx: number, cy: number, w: number) {
  ctx.fillStyle = '#f7ce4d'; ctx.strokeStyle = '#b8891f'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, cy + 5);
  ctx.lineTo(cx - w / 2, cy - 2);
  ctx.lineTo(cx - w / 4, cy + 2);
  ctx.lineTo(cx, cy - 5);
  ctx.lineTo(cx + w / 4, cy + 2);
  ctx.lineTo(cx + w / 2, cy - 2);
  ctx.lineTo(cx + w / 2, cy + 5);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#e5443b';
  ell(ctx, cx, cy + 2, 1.7, 1.7); ctx.fill();
}

// ─── troops ───────────────────────────────────────────────────────────────────
const SKIN = '#f0c197';

export function drawUnit(ctx: Ctx, u: Unit, now: number) {
  const card = CARDS[u.card];
  const r = unitRadius(card);
  const team = TEAM[u.side];
  const face = u.side === 'player' ? -1 : 1;

  // team aura ring on the ground
  ctx.fillStyle = team.glow;
  ell(ctx, u.x, u.y + r * 0.5, r * 1.1, r * 0.52); ctx.fill();
  ctx.strokeStyle = team.ring; ctx.lineWidth = 2.2;
  ell(ctx, u.x, u.y + r * 0.5, r * 1.1, r * 0.52); ctx.stroke();

  let cy: number;
  if (u.flying) {
    const lift = r * 1.5 + Math.sin(now * 0.006 + u.x) * 2;
    shadow(ctx, u.x, u.y + r * 0.5, r * 0.6, r * 0.24, 0.18);
    cy = u.y + r * 0.5 - lift;
  } else {
    const bob = Math.sin(now * 0.008 + (u.x + u.y) * 0.25) * 1.2;
    shadow(ctx, u.x, u.y + r * 0.5, r * 0.78, r * 0.3);
    cy = u.y - r * 0.15 + bob;
  }

  (CHARS[u.card] ?? CHARS.knight)(ctx, u.x, cy, r, face, now);

  const barY = u.flying ? cy - r * 1.5 : u.y - r - 6;
  drawHpBar(ctx, u.x, barY, r * 2 + 4, u.hp / u.maxHp, u.side);
}

type CharFn = (ctx: Ctx, x: number, y: number, r: number, face: number, now: number) => void;

function body(ctx: Ctx, x: number, y: number, r: number, c0: string, c1: string, outline: string) {
  ctx.fillStyle = vgrad(ctx, y - r * 0.2, y + r * 0.9, c0, c1);
  ctx.strokeStyle = outline; ctx.lineWidth = 1.6;
  rr(ctx, x - r * 0.6, y - r * 0.2, r * 1.2, r * 1.15, r * 0.38);
  ctx.fill(); ctx.stroke();
  // rim highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x - r * 0.4, y - r * 0.1); ctx.lineTo(x - r * 0.4, y + r * 0.5); ctx.stroke();
}

function head(ctx: Ctx, x: number, y: number, r: number, color = SKIN) {
  ctx.fillStyle = color; ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 1;
  ell(ctx, x, y, r * 0.44, r * 0.44); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ell(ctx, x - r * 0.14, y - r * 0.14, r * 0.14, r * 0.14); ctx.fill();
}

function legs(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  rr(ctx, x - r * 0.42, y + r * 0.7, r * 0.3, r * 0.55, 2); ctx.fill();
  rr(ctx, x + r * 0.12, y + r * 0.7, r * 0.3, r * 0.55, 2); ctx.fill();
}

const CHARS: Record<string, CharFn> = {
  knight: (ctx, x, y, r) => {
    legs(ctx, x, y, r, '#535b67');
    body(ctx, x, y, r, '#eef1f6', '#9aa2b0', '#5a626e'); // armour
    // shield
    ctx.fillStyle = vgrad(ctx, y, y + r * 0.8, '#5a94e0', '#2f66b8');
    ctx.strokeStyle = '#22417a'; ctx.lineWidth = 1.5;
    rr(ctx, x - r * 0.98, y - r * 0.05, r * 0.5, r * 0.78, r * 0.2);
    ctx.fill(); ctx.stroke();
    head(ctx, x, y - r * 0.55, r, '#dfe3ea'); // helmet
    ctx.fillStyle = '#2b3140';
    ctx.fillRect(x - r * 0.3, y - r * 0.6, r * 0.6, r * 0.16); // visor
    // red plume
    ctx.fillStyle = '#e2443b';
    rr(ctx, x - r * 0.1, y - r * 1.05, r * 0.2, r * 0.35, 2); ctx.fill();
  },
  archers: (ctx, x, y, r, face) => {
    legs(ctx, x, y, r, '#3c5a2e');
    body(ctx, x, y, r, '#7fa84e', '#4f7330', '#37501f'); // green tunic
    head(ctx, x, y - r * 0.55, r);
    ctx.fillStyle = '#3c5a2e'; // hood
    ctx.beginPath(); ctx.arc(x, y - r * 0.6, r * 0.48, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#7a4a24'; ctx.lineWidth = 2.2; // bow
    ctx.beginPath(); ctx.arc(x + face * r * 0.75, y + r * 0.05, r * 0.62, -Math.PI / 2.1, Math.PI / 2.1); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x + face * r * 0.75, y + r * 0.05 - r * 0.55);
    ctx.lineTo(x + face * r * 0.75, y + r * 0.05 + r * 0.55); ctx.stroke();
  },
  minions: (ctx, x, y, r, _face, now) => {
    const flap = Math.sin(now * 0.02 + x) * r * 0.35;
    ctx.fillStyle = '#3a47a8'; ctx.strokeStyle = '#242c74'; ctx.lineWidth = 1.2;
    // wings
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + s * r * 1.1, y - r * 0.6 - flap, x + s * r * 1.2, y + r * 0.1 - flap * 0.4);
      ctx.quadraticCurveTo(x + s * r * 0.7, y + r * 0.2, x, y + r * 0.2);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // body
    ctx.fillStyle = vgrad(ctx, y - r * 0.5, y + r * 0.6, '#6b7be0', '#3f4cae');
    ctx.strokeStyle = '#242c74'; ctx.lineWidth = 1.4;
    ell(ctx, x, y, r * 0.6, r * 0.7); ctx.fill(); ctx.stroke();
    // horns
    ctx.fillStyle = '#1b2050';
    ctx.beginPath(); ctx.moveTo(x - r * 0.3, y - r * 0.55); ctx.lineTo(x - r * 0.45, y - r * 0.95); ctx.lineTo(x - r * 0.12, y - r * 0.6); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + r * 0.3, y - r * 0.55); ctx.lineTo(x + r * 0.45, y - r * 0.95); ctx.lineTo(x + r * 0.12, y - r * 0.6); ctx.fill();
    // eyes
    ctx.fillStyle = '#ffd63a';
    ell(ctx, x - r * 0.22, y - r * 0.1, r * 0.15, r * 0.18); ctx.fill();
    ell(ctx, x + r * 0.22, y - r * 0.1, r * 0.15, r * 0.18); ctx.fill();
    ctx.fillStyle = '#111';
    ell(ctx, x - r * 0.22, y - r * 0.08, r * 0.06, r * 0.08); ctx.fill();
    ell(ctx, x + r * 0.22, y - r * 0.08, r * 0.06, r * 0.08); ctx.fill();
  },
  valkyrie: (ctx, x, y, r, face) => {
    // skirt
    ctx.fillStyle = vgrad(ctx, y + r * 0.4, y + r * 1.3, '#8a8f9c', '#565b68');
    ctx.beginPath();
    ctx.moveTo(x - r * 0.45, y + r * 0.4);
    ctx.lineTo(x + r * 0.45, y + r * 0.4);
    ctx.lineTo(x + r * 0.7, y + r * 1.25);
    ctx.lineTo(x - r * 0.7, y + r * 1.25);
    ctx.closePath(); ctx.fill();
    body(ctx, x, y, r, '#b7bcc8', '#7a8090', '#4a4f5c'); // armour top
    head(ctx, x, y - r * 0.55, r);
    // red ponytail
    ctx.fillStyle = '#d1462f';
    ctx.beginPath(); ctx.arc(x, y - r * 0.62, r * 0.46, Math.PI, 0); ctx.fill();
    rr(ctx, x - r * 0.55, y - r * 0.6, r * 0.22, r * 0.7, 3); ctx.fill();
    // axe
    ctx.strokeStyle = '#6b4a24'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x + face * r * 0.5, y + r * 0.5); ctx.lineTo(x + face * r * 1.05, y - r * 0.5); ctx.stroke();
    ctx.fillStyle = '#d7dbe2'; ctx.strokeStyle = '#8b8f98'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(x + face * r * 1.05, y - r * 0.55, r * 0.32, r * 0.42, face * 0.4, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  },
  giant: (ctx, x, y, r) => {
    const tanHi = '#e9b673', tanLo = '#b4803f', tanEdge = '#835326';
    // legs
    ctx.fillStyle = tanLo; ctx.strokeStyle = tanEdge; ctx.lineWidth = 1.4;
    rr(ctx, x - r * 0.7, y + r * 0.75, r * 0.55, r * 0.7, 4); ctx.fill(); ctx.stroke();
    rr(ctx, x + r * 0.15, y + r * 0.75, r * 0.55, r * 0.7, 4); ctx.fill(); ctx.stroke();
    // loincloth
    ctx.fillStyle = '#6e4a28';
    rr(ctx, x - r * 0.75, y + r * 0.55, r * 1.5, r * 0.45, 3); ctx.fill();
    // arms
    ctx.fillStyle = tanHi; ctx.strokeStyle = tanEdge; ctx.lineWidth = 1.4;
    for (const s of [-1, 1]) {
      rr(ctx, x + s * r * 1.05 - r * 0.24, y - r * 0.35, r * 0.48, r * 1.0, r * 0.24); ctx.fill(); ctx.stroke();
      ell(ctx, x + s * r * 1.05, y + r * 0.6, r * 0.34, r * 0.34); ctx.fill(); ctx.stroke(); // fist
    }
    // torso (broad shoulders → waist)
    ctx.fillStyle = vgrad(ctx, y - r * 0.55, y + r * 0.6, tanHi, tanLo);
    ctx.strokeStyle = tanEdge; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.95, y - r * 0.35);
    ctx.quadraticCurveTo(x - r * 1.05, y + r * 0.5, x - r * 0.65, y + r * 0.62);
    ctx.lineTo(x + r * 0.65, y + r * 0.62);
    ctx.quadraticCurveTo(x + r * 1.05, y + r * 0.5, x + r * 0.95, y - r * 0.35);
    ctx.quadraticCurveTo(x, y - r * 0.7, x - r * 0.95, y - r * 0.35);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // head clearly on top
    head(ctx, x, y - r * 1.0, r * 1.15, '#efbc78');
    ctx.fillStyle = '#7a4a24'; // hair
    ctx.beginPath(); ctx.arc(x, y - r * 1.08, r * 0.5, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#7a4a24'; // beard
    ctx.beginPath(); ctx.arc(x, y - r * 0.9, r * 0.4, 0, Math.PI); ctx.fill();
    ctx.strokeStyle = '#5a3418'; ctx.lineWidth = 1.6; // brow
    ctx.beginPath();
    ctx.moveTo(x - r * 0.28, y - r * 1.05); ctx.lineTo(x - r * 0.05, y - r * 0.94);
    ctx.moveTo(x + r * 0.28, y - r * 1.05); ctx.lineTo(x + r * 0.05, y - r * 0.94);
    ctx.stroke();
    ctx.fillStyle = '#2b2b2b'; // eyes
    ell(ctx, x - r * 0.16, y - r * 0.9, r * 0.07, r * 0.09); ctx.fill();
    ell(ctx, x + r * 0.16, y - r * 0.9, r * 0.07, r * 0.09); ctx.fill();
  },
  musketeer: (ctx, x, y, r, face) => {
    legs(ctx, x, y, r, '#233a5e');
    body(ctx, x, y, r, '#4f83c4', '#2b5390', '#1e3c68'); // blue coat
    ctx.fillStyle = '#d9b24a'; // buttons
    ell(ctx, x, y + r * 0.1, r * 0.08, r * 0.08); ctx.fill();
    ell(ctx, x, y + r * 0.4, r * 0.08, r * 0.08); ctx.fill();
    // musket
    ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(x - face * r * 0.35, y + r * 0.25); ctx.lineTo(x + face * r * 1.15, y - r * 0.4); ctx.stroke();
    ctx.fillStyle = '#888'; ell(ctx, x + face * r * 1.15, y - r * 0.4, r * 0.12, r * 0.12); ctx.fill();
    head(ctx, x, y - r * 0.55, r);
    // wide-brim hat
    ctx.fillStyle = '#2a3550';
    ell(ctx, x, y - r * 0.72, r * 0.62, r * 0.17); ctx.fill();
    rr(ctx, x - r * 0.3, y - r * 1.02, r * 0.6, r * 0.36, 2); ctx.fill();
  },
  hogrider: (ctx, x, y, r, face) => {
    // hog
    ctx.fillStyle = vgrad(ctx, y + r * 0.1, y + r * 0.9, '#8f7361', '#5f4a3c');
    ctx.strokeStyle = '#43332a'; ctx.lineWidth = 1.4;
    ell(ctx, x, y + r * 0.55, r * 1.0, r * 0.55); ctx.fill(); ctx.stroke();
    // legs
    ctx.fillStyle = '#4a3a30';
    for (const dx of [-0.6, -0.2, 0.2, 0.6]) ctx.fillRect(x + dx * r, y + r * 0.9, r * 0.16, r * 0.4);
    // snout + tusk
    ctx.fillStyle = '#5f4a3c';
    ell(ctx, x + face * r * 0.95, y + r * 0.45, r * 0.28, r * 0.24); ctx.fill();
    ctx.strokeStyle = '#e8e2d0'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + face * r * 1.05, y + r * 0.5); ctx.lineTo(x + face * r * 1.2, y + r * 0.3); ctx.stroke();
    // rider
    body(ctx, x - face * r * 0.15, y - r * 0.35, r * 0.8, '#7a5a3a', '#4f3a24', '#3a2a18');
    head(ctx, x - face * r * 0.15, y - r * 0.85, r * 0.85, '#c8895a');
    ctx.fillStyle = '#2b2b2b'; // topknot
    ell(ctx, x - face * r * 0.15, y - r * 1.05, r * 0.22, r * 0.16); ctx.fill();
    // hammer
    ctx.strokeStyle = '#6b4a24'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(x - face * r * 0.15, y - r * 0.5); ctx.lineTo(x + face * r * 0.7, y - r * 1.1); ctx.stroke();
    ctx.fillStyle = '#9aa0aa';
    rr(ctx, x + face * r * 0.55, y - r * 1.35, r * 0.5, r * 0.4, 3); ctx.fill();
  },
};

// ─── spell blast + hp bar ─────────────────────────────────────────────────────
export function drawBlast(ctx: Ctx, b: { x: number; y: number; r: number; life: number }) {
  const grow = 1 + (0.35 - b.life);
  const a = Math.max(0, b.life / 0.35);
  const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * grow);
  g.addColorStop(0, `rgba(255,244,150,${a})`);
  g.addColorStop(0.5, `rgba(255,140,20,${a * 0.9})`);
  g.addColorStop(1, 'rgba(200,40,10,0)');
  ctx.fillStyle = g;
  ell(ctx, b.x, b.y, b.r * grow, b.r * grow); ctx.fill();
}

function drawHpBar(ctx: Ctx, cx: number, cy: number, w: number, frac: number, side: 'player' | 'enemy') {
  if (frac >= 1) return;
  const bw = Math.max(w, 16);
  const bh = 4;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  rr(ctx, cx - bw / 2 - 1, cy - 1, bw + 2, bh + 2, 2); ctx.fill();
  ctx.fillStyle = side === 'player' ? '#46d85e' : '#ff4d4d';
  rr(ctx, cx - bw / 2, cy, bw * Math.max(0, frac), bh, 1.5); ctx.fill();
}
