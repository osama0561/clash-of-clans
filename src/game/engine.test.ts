import { describe, it, expect } from 'vitest';
import {
  createWorld, update, deployCard, towerCrowns, canDeploy,
  ARENA_H, RIVER_Y, MATCH_TIME, OVERTIME,
} from './engine';
import { createBot, updateBot } from './ai';

describe('deploy rules', () => {
  it('lets the player deploy on their own half but not the enemy half', () => {
    const w = createWorld();
    w.playerElixir = 10;
    expect(canDeploy(w, 'player', 180, ARENA_H - 60)).toBe(true); // own half
    expect(canDeploy(w, 'player', 180, 60)).toBe(false); // enemy half locked
  });

  it('spends elixir and cycles the hand on a successful deploy', () => {
    const w = createWorld();
    w.playerElixir = 10;
    const first = w.playerHand.slots[0];
    const ok = deployCard(w, 'player', 0, 180, ARENA_H - 80);
    expect(ok).toBe(true);
    expect(w.playerElixir).toBeLessThan(10);
    expect(w.playerHand.slots[0]).not.toBe(first); // slot refilled from queue
    expect(w.units.length).toBeGreaterThan(0);
  });

  it('rejects a deploy the player cannot afford', () => {
    const w = createWorld();
    w.playerElixir = 0;
    expect(deployCard(w, 'player', 0, 180, ARENA_H - 80)).toBe(false);
  });
});

describe('combat', () => {
  it('lets troops damage and eventually fell an enemy tower', () => {
    const w = createWorld();
    // Stack knights right in front of the enemy right princess tower.
    for (let i = 0; i < 8; i++) {
      w.enemyElixir = 10;
      w.playerElixir = 10;
    }
    const tower = w.towers.find((t) => t.side === 'enemy' && t.lane === 'right')!;
    // Spawn attackers manually near the tower (bypass deploy zone for the test).
    for (let i = 0; i < 6; i++) {
      w.units.push({
        id: w.nextId++, side: 'player', card: 'knight',
        x: tower.x + (i - 3) * 6, y: tower.y + 30,
        hp: 660, maxHp: 660, cooldown: 0, targetsBuildingsOnly: false, flying: false,
      });
    }
    const startHp = tower.hp;
    for (let i = 0; i < 60 * 8; i++) update(w, 1 / 60); // ~8s
    const stillThere = w.towers.find((t) => t.id === tower.id);
    expect(!stillThere || stillThere.hp < startHp).toBe(true);
  });
});

describe('bot match resolves', () => {
  it('reaches a decisive or draw outcome within the time limit', () => {
    const w = createWorld();
    const botA = createBot();
    const botB = createBot();
    let guard = 0;
    const maxSteps = (MATCH_TIME + OVERTIME + 5) * 60;
    while (w.status === 'playing' && guard < maxSteps) {
      update(w, 1 / 60);
      updateBot(w, botA, 'hard', 1 / 60);
      // Drive the "player" side with a second bot by temporarily aliasing.
      simulatePlayerBot(w, botB, 1 / 60);
      guard++;
    }
    expect(['player', 'enemy', 'draw']).toContain(w.status);
    const c = towerCrowns(w);
    expect(c.player).toBeGreaterThanOrEqual(0);
    expect(c.enemy).toBeLessThanOrEqual(3);
  });
});

// Minimal mirror of the bot for the player side, so a full match can auto-play.
function simulatePlayerBot(w: ReturnType<typeof createWorld>, bot: { timer: number }, dt: number) {
  bot.timer -= dt;
  if (bot.timer > 0) return;
  bot.timer = 1.2;
  if (w.playerElixir < 5) return;
  const slot = Math.floor(Math.random() * 4);
  const x = Math.random() < 0.5 ? 90 : 270;
  const y = RIVER_Y + 60 + Math.random() * 200;
  deployCard(w, 'player', slot, x, Math.min(y, ARENA_H - 40));
}
