import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ARENA_W, ARENA_H, RIVER_Y, RIVER_HALF, BRIDGES,
  CARDS, MATCH_TIME, OVERTIME, ELIXIR_MAX, unitRadius,
  createWorld, update, deployCard, towerCrowns,
  World, Difficulty, Status,
} from './engine';
import { createBot, updateBot } from './ai';

type Screen = 'menu' | 'playing' | 'over';

const COL = {
  bg: '#1f6f3a',
  bgAlt: '#2a844a',
  river: '#2f80d6',
  bridge: '#a9743b',
  player: '#2e78ff',
  playerDark: '#1b4fd0',
  enemy: '#ff4d4d',
  enemyDark: '#c81e1e',
  king: '#f2c14e',
  hpBack: 'rgba(0,0,0,0.45)',
};

const DIFF_INFO: Record<Difficulty, { label: string; blurb: string; emoji: string }> = {
  easy: { label: 'Easy', blurb: 'Hoards elixir, plays slow and random.', emoji: '🙂' },
  medium: { label: 'Medium', blurb: 'Reacts to your pushes and defends lanes.', emoji: '😏' },
  hard: { label: 'Hard', blurb: 'Fast, efficient, counters and punishes.', emoji: '😈' },
};

export default function ClashRoyale() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const worldRef = useRef<World>(createWorld());
  const botRef = useRef(createBot());
  const diffRef = useRef<Difficulty>('medium');
  const rafRef = useRef<number>(0);
  const lastRef = useRef<number>(0);
  const selectedRef = useRef<number | null>(null);

  const [screen, setScreen] = useState<Screen>('menu');
  const [, forceUi] = useState(0);
  const uiThrottle = useRef(0);

  const selectCard = useCallback((slot: number) => {
    selectedRef.current = selectedRef.current === slot ? null : slot;
    forceUi((n) => n + 1);
  }, []);

  const startGame = useCallback((diff: Difficulty) => {
    diffRef.current = diff;
    worldRef.current = createWorld();
    botRef.current = createBot();
    selectedRef.current = null;
    lastRef.current = 0;
    setScreen('playing');
  }, []);

  // ── Main loop ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (screen !== 'playing') return;
    const loop = (t: number) => {
      if (!lastRef.current) lastRef.current = t;
      let dt = (t - lastRef.current) / 1000;
      lastRef.current = t;
      dt = Math.min(dt, 0.05); // clamp big frame gaps (tab switches)

      const world = worldRef.current;
      update(world, dt);
      updateBot(world, botRef.current, diffRef.current, dt);
      draw(canvasRef.current, world, selectedRef.current);

      // Throttle React UI refresh to ~20fps; canvas is drawn every frame.
      uiThrottle.current += dt;
      if (uiThrottle.current > 0.05) {
        uiThrottle.current = 0;
        forceUi((n) => n + 1);
      }

      if (world.status !== 'playing') {
        setScreen('over');
        return;
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [screen]);

  // ── Pointer → deploy ─────────────────────────────────────────────────────
  const onArenaPointer = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (screen !== 'playing') return;
    const slot = selectedRef.current;
    if (slot === null) return;
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * ARENA_W;
    const y = ((e.clientY - rect.top) / rect.height) * ARENA_H;
    const ok = deployCard(worldRef.current, 'player', slot, x, y);
    if (ok) {
      selectedRef.current = null;
      forceUi((n) => n + 1);
    }
  }, [screen]);

  if (screen === 'menu') {
    return <Menu onStart={startGame} />;
  }

  const world = worldRef.current;
  const crowns = towerCrowns(world);
  const remaining = Math.max(
    0,
    Math.ceil((world.overtime ? MATCH_TIME + OVERTIME : MATCH_TIME) - world.time),
  );
  const selected = selectedRef.current;

  return (
    <div style={S.root}>
      <div style={S.frame}>
        {/* Top HUD */}
        <div style={S.hud}>
          <Crowns n={crowns.enemy} color={COL.enemy} />
          <div style={S.timerBox}>
            <div style={S.timer}>{fmtTime(remaining)}</div>
            {(world.overtime || world.time > MATCH_TIME - 60) && (
              <div style={S.double}>{world.overtime ? 'SUDDEN DEATH' : '2× ELIXIR'}</div>
            )}
          </div>
          <Crowns n={crowns.player} color={COL.player} />
        </div>

        {/* Arena */}
        <div style={S.arenaWrap}>
          <canvas
            ref={canvasRef}
            onPointerDown={onArenaPointer}
            style={{
              width: '100%',
              display: 'block',
              aspectRatio: `${ARENA_W} / ${ARENA_H}`,
              cursor: selected !== null ? 'crosshair' : 'default',
              touchAction: 'none',
              borderRadius: 10,
            }}
          />
          {screen === 'over' && (
            <ResultOverlay
              status={world.status}
              onReplay={() => startGame(diffRef.current)}
              onMenu={() => setScreen('menu')}
            />
          )}
        </div>

        {/* Elixir bar */}
        <ElixirBar value={world.playerElixir} />

        {/* Hand */}
        <div style={S.hand}>
          {world.playerHand.slots.map((id, slot) => {
            const card = CARDS[id];
            const affordable = world.playerElixir >= card.cost;
            const isSel = selected === slot;
            return (
              <button
                key={slot}
                onClick={() => selectCard(slot)}
                disabled={!affordable}
                style={{
                  ...S.card,
                  ...(isSel ? S.cardSel : null),
                  opacity: affordable ? 1 : 0.4,
                  cursor: affordable ? 'pointer' : 'not-allowed',
                }}
              >
                <span style={S.cardIcon}>{card.icon}</span>
                <span style={S.cardName}>{card.name}</span>
                <span style={S.cardCost}>{card.cost}</span>
              </button>
            );
          })}
        </div>
        <div style={S.next}>Next: {CARDS[world.playerHand.queue[0]]?.icon}</div>
      </div>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────
function Menu({ onStart }: { onStart: (d: Difficulty) => void }) {
  return (
    <div style={S.root}>
      <div style={{ ...S.frame, textAlign: 'center' }}>
        <h1 style={S.title}>⚔️ Mini Royale</h1>
        <p style={S.subtitle}>Deploy troops, destroy towers, take the crown.</p>
        <div style={S.diffList}>
          {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
            <button key={d} style={S.diffBtn} onClick={() => onStart(d)}>
              <span style={S.diffEmoji}>{DIFF_INFO[d].emoji}</span>
              <span style={S.diffLabel}>{DIFF_INFO[d].label}</span>
              <span style={S.diffBlurb}>{DIFF_INFO[d].blurb}</span>
            </button>
          ))}
        </div>
        <p style={S.hint}>
          Tap a card, then tap your half of the arena to deploy. Destroy the
          enemy King Tower — or hold more crowns when time runs out.
        </p>
      </div>
    </div>
  );
}

function Crowns({ n, color }: { n: number; color: string }) {
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      {[0, 1, 2].map((i) => (
        <span key={i} style={{ fontSize: 18, opacity: i < n ? 1 : 0.25, color }}>
          👑
        </span>
      ))}
    </div>
  );
}

function ElixirBar({ value }: { value: number }) {
  const pct = (value / ELIXIR_MAX) * 100;
  return (
    <div style={S.elixirOuter}>
      <div style={{ ...S.elixirFill, width: `${pct}%` }} />
      <div style={S.elixirTicks}>
        {Array.from({ length: ELIXIR_MAX - 1 }, (_, i) => (
          <div key={i} style={S.elixirTick} />
        ))}
      </div>
      <span style={S.elixirLabel}>💧 {Math.floor(value)}</span>
    </div>
  );
}

function ResultOverlay({
  status, onReplay, onMenu,
}: { status: Status; onReplay: () => void; onMenu: () => void }) {
  const text = status === 'player' ? 'Victory! 🏆' : status === 'enemy' ? 'Defeat 💀' : 'Draw 🤝';
  return (
    <div style={S.overlay}>
      <div style={S.overlayTitle}>{text}</div>
      <div style={{ display: 'flex', gap: 10 }}>
        <button style={S.overlayBtn} onClick={onReplay}>Rematch</button>
        <button style={{ ...S.overlayBtn, ...S.overlayBtnAlt }} onClick={onMenu}>Menu</button>
      </div>
    </div>
  );
}

// ─── Canvas drawing ───────────────────────────────────────────────────────────
function draw(canvas: HTMLCanvasElement | null, world: World, selected: number | null) {
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = canvas.clientWidth || ARENA_W;
  const cssH = cssW * (ARENA_H / ARENA_W);
  if (canvas.width !== Math.round(cssW * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  const ctx = canvas.getContext('2d')!;
  const sx = canvas.width / ARENA_W;
  const sy = canvas.height / ARENA_H;
  ctx.save();
  ctx.scale(sx, sy);

  // Field stripes
  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = i % 2 === 0 ? COL.bg : COL.bgAlt;
    ctx.fillRect(0, (i * ARENA_H) / 20, ARENA_W, ARENA_H / 20);
  }

  // Deploy zone highlight when a card is selected
  if (selected !== null) {
    ctx.fillStyle = 'rgba(46,120,255,0.10)';
    ctx.fillRect(0, RIVER_Y + RIVER_HALF, ARENA_W, ARENA_H - (RIVER_Y + RIVER_HALF));
    // unlocked forward lanes
    const enemyLeft = world.towers.some((t) => t.side === 'enemy' && t.lane === 'left');
    const enemyRight = world.towers.some((t) => t.side === 'enemy' && t.lane === 'right');
    if (!enemyLeft) ctx.fillRect(0, 0, ARENA_W / 2, RIVER_Y - RIVER_HALF);
    if (!enemyRight) ctx.fillRect(ARENA_W / 2, 0, ARENA_W / 2, RIVER_Y - RIVER_HALF);
  }

  // River + bridges
  ctx.fillStyle = COL.river;
  ctx.fillRect(0, RIVER_Y - RIVER_HALF, ARENA_W, RIVER_HALF * 2);
  ctx.fillStyle = COL.bridge;
  for (const bx of BRIDGES) {
    ctx.fillRect(bx - 18, RIVER_Y - RIVER_HALF, 36, RIVER_HALF * 2);
  }

  // Towers
  for (const t of world.towers) {
    const size = t.kind === 'king' ? 40 : 32;
    const base = t.side === 'player' ? COL.player : COL.enemy;
    const dark = t.side === 'player' ? COL.playerDark : COL.enemyDark;
    ctx.fillStyle = dark;
    ctx.fillRect(t.x - size / 2 - 2, t.y - size / 2 - 2, size + 4, size + 4);
    ctx.fillStyle = t.kind === 'king' ? COL.king : base;
    ctx.fillRect(t.x - size / 2, t.y - size / 2, size, size);
    if (t.kind === 'king' && !t.active) {
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(t.x - size / 2, t.y - size / 2, size, size);
    }
    drawHp(ctx, t.x, t.y - size / 2 - 6, size, t.hp / t.maxHp, base);
  }

  // Units
  for (const u of world.units) {
    const card = CARDS[u.card];
    const r = unitRadius(card);
    const base = u.side === 'player' ? COL.player : COL.enemy;
    const dark = u.side === 'player' ? COL.playerDark : COL.enemyDark;
    ctx.beginPath();
    ctx.arc(u.x, u.y, r, 0, Math.PI * 2);
    ctx.fillStyle = base;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = dark;
    ctx.stroke();
    ctx.font = `${r + 3}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.icon, u.x, u.y + 1);
    drawHp(ctx, u.x, u.y - r - 5, r * 2 + 4, u.hp / u.maxHp, base);
  }

  // Spell blasts
  for (const b of world.blasts) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * (1 + (0.35 - b.life)), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,140,0,${Math.max(0, b.life)})`;
    ctx.fill();
  }

  ctx.restore();
}

function drawHp(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, frac: number, color: string) {
  if (frac >= 1) return;
  const bw = Math.max(w, 14);
  ctx.fillStyle = COL.hpBack;
  ctx.fillRect(cx - bw / 2, cy, bw, 3);
  ctx.fillStyle = color;
  ctx.fillRect(cx - bw / 2, cy, bw * Math.max(0, frac), 3);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const ss = s % 60;
  return `${m}:${ss.toString().padStart(2, '0')}`;
}

// ─── Inline styles (self-contained; no dependency on the landing theme) ───────
const S: Record<string, React.CSSProperties> = {
  root: {
    minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'radial-gradient(circle at 50% 0%, #10233d, #06101f 70%)',
    padding: 12, boxSizing: 'border-box', fontFamily: 'system-ui, sans-serif', color: '#eaf1ff',
    direction: 'ltr',
  },
  frame: { width: '100%', maxWidth: 430, display: 'flex', flexDirection: 'column', gap: 8 },
  hud: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '4px 8px',
  },
  timerBox: { textAlign: 'center' },
  timer: { fontSize: 22, fontWeight: 700, fontVariantNumeric: 'tabular-nums' },
  double: { fontSize: 10, fontWeight: 700, color: '#ff8adf', letterSpacing: 1 },
  arenaWrap: {
    position: 'relative', borderRadius: 12, overflow: 'hidden',
    boxShadow: '0 8px 30px rgba(0,0,0,0.5)', border: '2px solid rgba(255,255,255,0.08)',
  },
  elixirOuter: {
    position: 'relative', height: 22, background: '#2a1140', borderRadius: 11,
    overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)',
  },
  elixirFill: {
    position: 'absolute', left: 0, top: 0, bottom: 0,
    background: 'linear-gradient(90deg,#c032ff,#ff5ce0)', transition: 'width 0.1s linear',
  },
  elixirTicks: { position: 'absolute', inset: 0, display: 'flex' },
  elixirTick: { flex: 1, borderRight: '1px solid rgba(0,0,0,0.3)' },
  elixirLabel: {
    position: 'absolute', right: 8, top: 0, bottom: 0, display: 'flex', alignItems: 'center',
    fontSize: 12, fontWeight: 700, textShadow: '0 1px 2px rgba(0,0,0,0.6)',
  },
  hand: { display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 6 },
  card: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
    padding: '8px 2px 6px', borderRadius: 10,
    borderWidth: 2, borderStyle: 'solid', borderColor: 'rgba(255,255,255,0.12)',
    background: 'linear-gradient(180deg,#1c3a63,#132844)', color: '#eaf1ff',
    position: 'relative',
  },
  cardSel: { borderColor: '#ffd93b', boxShadow: '0 0 0 2px rgba(255,217,59,0.5)', transform: 'translateY(-2px)' },
  cardIcon: { fontSize: 24, lineHeight: 1 },
  cardName: { fontSize: 10, fontWeight: 600 },
  cardCost: {
    position: 'absolute', top: -6, right: -4, background: '#c032ff', color: '#fff',
    borderRadius: '50%', width: 18, height: 18, fontSize: 11, fontWeight: 700,
    display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #fff',
  },
  next: { fontSize: 12, opacity: 0.7, textAlign: 'center' },
  overlay: {
    position: 'absolute', inset: 0, background: 'rgba(4,10,20,0.82)',
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18,
  },
  overlayTitle: { fontSize: 34, fontWeight: 800 },
  overlayBtn: {
    padding: '10px 22px', borderRadius: 10, border: 'none', fontSize: 15, fontWeight: 700,
    background: 'linear-gradient(180deg,#37b24d,#248838)', color: '#fff', cursor: 'pointer',
  },
  overlayBtnAlt: { background: 'linear-gradient(180deg,#4a6fa5,#324e78)' },
  title: { fontSize: 34, fontWeight: 800, margin: '10px 0 4px' },
  subtitle: { opacity: 0.8, marginBottom: 20 },
  diffList: { display: 'flex', flexDirection: 'column', gap: 12 },
  diffBtn: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '14px 12px',
    borderRadius: 14, border: '2px solid rgba(255,255,255,0.12)', cursor: 'pointer',
    background: 'linear-gradient(180deg,#1c3a63,#132844)', color: '#eaf1ff',
  },
  diffEmoji: { fontSize: 26 },
  diffLabel: { fontSize: 18, fontWeight: 700 },
  diffBlurb: { fontSize: 12, opacity: 0.7 },
  hint: { fontSize: 12, opacity: 0.6, marginTop: 22, lineHeight: 1.5 },
};
