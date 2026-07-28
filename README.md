# ⚔️ Mini Royale

A minimal, essential **Clash Royale** replica built with React + TypeScript +
Vite. Play a full 1v1 lane-battle against a bot with three difficulty tiers.

## Play

```bash
npm install
npm run dev
```

Open the local URL, pick a difficulty, and battle.

## How to play

- You start with 5 elixir; it regenerates over time (double in the last
  minute and in overtime).
- **Tap a card**, then **tap your half of the arena** to deploy a troop or cast
  a spell.
- Troops march up the lanes, cross at the bridges, and attack whatever they
  meet — enemy troops or towers.
- **Win** by destroying the enemy **King Tower**, or by holding more crowns
  (destroyed towers) when the 3-minute timer runs out. A crown tie goes to
  sudden death.

## Cards

| Card | Cost | Role |
|------|------|------|
| 👺 Goblins | 2 | Fast, fragile swarm |
| 🛡️ Knight | 3 | Sturdy melee bruiser |
| 🏹 Archers | 3 | Ranged pair |
| 🔫 Musketeer | 4 | Single high-DPS ranged |
| 🔥 Fireball | 4 | Splash spell |
| 🗿 Giant | 5 | Tank — only targets buildings |

## Difficulty tiers

- **🙂 Easy** — hoards elixir, plays slow and random.
- **😏 Medium** — reacts to your pushes and defends the lane under attack.
- **😈 Hard** — fast, efficient cycling, counters your troops and spells swarms.

## Code layout

- `src/game/engine.ts` — framework-agnostic simulation (elixir, troops, towers,
  combat, win conditions).
- `src/game/ai.ts` — the bot opponent and its three difficulty tiers.
- `src/game/ClashRoyale.tsx` — React UI + canvas renderer + game loop.
- `src/game/engine.test.ts` — headless simulation tests (`npm test`).
