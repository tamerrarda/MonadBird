<div align="center">

# 🐦 Monad Bird Tournament

**A competitive, fully on-chain Flappy Bird tournament on Monad Testnet.**

Pick a room, stake MON, fly for 5 minutes — the top 3 split the pool.

[![Live](https://img.shields.io/badge/live-getmonadbird.vercel.app-3fb950?style=flat-square)](https://getmonadbird.vercel.app)
[![Network](https://img.shields.io/badge/Monad-Testnet%2010143-7c3aed?style=flat-square)](https://testnet.monadexplorer.com)
[![Contract](https://img.shields.io/badge/Contract-0x133F3f…c3a3-7c3aed?style=flat-square)](https://testnet.monadexplorer.com/address/0x133F3fcB2f0540e7f5D8fE544549455451f2c3a3)
[![Next.js](https://img.shields.io/badge/Next.js-14-000?style=flat-square)](https://nextjs.org)
[![Foundry](https://img.shields.io/badge/tests-19%20passing-3fb950?style=flat-square)](test/GameTournament.t.sol)

### 🎮 [**Play now → getmonadbird.vercel.app**](https://getmonadbird.vercel.app)

</div>

![Monad Bird landing page](docs/screenshots/landing.png)

---

## Contents

- [How it works](#how-it-works)
- [Gameplay](#gameplay)
- [Marketplace](#marketplace)
- [Winners & payouts](#winners--payouts)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Smart contract](#smart-contract)
- [Anti-cheat — and its limits](#anti-cheat--and-its-limits)
- [Tech stack](#tech-stack)

---

## How it works

| Step | Detail |
|------|--------|
| **1. Pick a room** | Three tiers — **1 / 5 / 25 MON**. Each runs its own independent rounds. |
| **2. Stake** | Pay that tier's fee to join its lobby. |
| **3. Lobby fills** | A round waits for **2 players**, then a **5-minute** clock starts automatically. There is **no player cap** — latecomers can still join while the clock runs, and every entry grows the pool. |
| **4. Play** | You get **3 attempts**. Only your **highest** score is submitted, once. |
| **5. Win** | Top 3 split the pool — 🥇 **50%** / 🥈 **30%** / 🥉 **20%**. |

Prizes use **pull-payment**: winnings accrue to your `pending` balance and you withdraw them
with `claim()`. Nothing is ever pushed, so a winner who rejects transfers cannot brick
distribution for everyone else.

**The pool is always paid out.** Every case is covered:

| Situation | Outcome |
|-----------|---------|
| Fewer than 3 players scored | Unfilled shares (+ rounding dust) roll up to 1st place |
| **Nobody** submitted a score | Every entrant is **refunded** their exact stake |
| Lobby never reached 2 players | Cancellable after **10 min** — everyone refunded |

---

## Gameplay

Classic Flappy: fly through the pipes, grab coins, don't crash. Score comes from survival
time (~60/s), pipes (+10) and coins (+50).

![Gameplay](docs/screenshots/gameplay.png)

**Difficulty ramps linearly with your score** — the run starts gentle and keeps tightening
instead of flattening out. Three levers move together, all tunable at the top of
[`components/FlappyBird.tsx`](components/FlappyBird.tsx):

| Score | Pipe speed | Gap | Spacing |
|-------|-----------|-----|---------|
| 0 | 2.5 | 210px | 430px |
| 3,000 | 5.25 | 170px | 365px |
| 6,000+ | 8.0 | 130px | 300px |

Scoring is **frame-rate independent** — a 144Hz display scores the same as a 60Hz one.

---

## Marketplace

Cosmetic skins, bought with MON. Ownership is recorded on-chain and **the price is enforced
by the contract**, not the client.

![Marketplace](docs/screenshots/marketplace.png)

New skins and repricing need no redeploy — the admin calls `setSkinPrice(skinId, price)`.

---

## Winners & payouts

Recent winners are read straight from on-chain `RewardAccrued` events.

![History](docs/screenshots/history.png)

> The public Monad RPC caps `eth_getLogs` to 100 blocks, so this scans a bounded recent
> window (~6000 blocks) in parallel chunks. A true all-time leaderboard needs a subgraph.

---

## Architecture

```
Browser ──stake/claim──────────────────────► GameTournament.sol (Monad Testnet)
   │                                              ▲
   │  1. POST /api/start-session                  │
   │     → signed, single-use session token       │ submitScore()  (admin only)
   │  2. play (3 attempts, best kept)             │
   │  3. POST /api/submit-score  ──────────► Next.js API ─┘
   │        (token + score)                  verifies signature,
   │                                         burns the token,
   │                                         checks score vs. elapsed time
   │
scripts/keeper.sh ──endRound / cancelLobby──►  (permissionless, keeps rounds flowing)
```

The player never calls `submitScore` directly — it is admin-only, and the server is the
chokepoint that validates a run before it reaches the chain.

---

## Getting started

```bash
npm install
cp env.template .env.local   # fill in every value below
npm run dev                  # http://localhost:3000
```

All four variables are **required**:

```env
NEXT_PUBLIC_THIRDWEB_CLIENT_ID=...      # thirdweb dashboard (public, browser)
NEXT_PUBLIC_GAME_CONTRACT_ADDRESS=0x... # deployed GameTournament address
ADMIN_PRIVATE_KEY=0x...                 # server-side; signs admin-only submitScore()
GAME_SESSION_SECRET=...                 # server-side; signs anti-cheat session tokens
```

> ⚠️ **`GAME_SESSION_SECRET` is not optional.** Without it `/api/start-session` returns 500,
> players never receive a session token, and **no score can ever be submitted**.
> Generate one with `openssl rand -hex 32`.

`THIRDWEB_SECRET_KEY` is optional (better server-side RPC limits).

### Deploy the contract

```bash
export PRIVATE_KEY=0x<deployer-key>     # funded Monad Testnet wallet
forge script script/Deploy.s.sol \
  --rpc-url https://testnet-rpc.monad.xyz --broadcast
```

Copy the printed address into `NEXT_PUBLIC_GAME_CONTRACT_ADDRESS`. The deployer becomes the
contract `admin` — use that same wallet's key for `ADMIN_PRIVATE_KEY`.

### Keep rounds flowing (keeper)

`endRound` and `cancelLobby` are permissionless, but somebody has to call them. Without a
keeper, an expired round blocks new entries to that tier until a player clicks
**DISTRIBUTE PRIZES** in the UI.

```bash
CONTRACT=0x... KEEPER_PK=0x... ./scripts/keeper.sh
```

It ends expired rounds and refunds stalled lobbies across all three tiers.

---

## Smart contract

[`contracts/GameTournament.sol`](contracts/GameTournament.sol):

| Function | Who | Purpose |
|----------|-----|---------|
| `enterRound(tier)` | anyone | Stake `tierFee(tier)`, join that room's lobby |
| `submitScore(roundId, player, score)` | admin | Record a final score. **One per player per round** |
| `endRound(roundId)` | anyone | Settle after the clock expires; accrues prizes (or refunds) |
| `cancelLobby(roundId)` | anyone | Refund a lobby stuck below 2 players for 10 min |
| `claim()` | anyone | Withdraw accrued winnings / refunds |
| `buySkin(skinId)` | anyone | Buy a cosmetic skin; **price enforced on-chain** |
| `setSkinPrice(skinId, price)` | admin | List / reprice / delist a skin |
| `forceStart(roundId)` | admin | Start an under-filled lobby |

### Build & test

```bash
forge build
forge test        # 19 passing
```

[`test/GameTournament.t.sol`](test/GameTournament.t.sol) covers reward distribution
(1 / 2 / 3+ players), the no-submission refund path, leaderboard ordering, lobby auto-start
and round rollover, lobby timeout refunds, tier isolation, pull-payment against a hostile
winner, one-submission-per-round, and marketplace pricing (underpayment, unlisted skins).

---

## Anti-cheat — and its limits

The game is non-deterministic on the client, so the server cannot re-simulate a run.
Instead:

- Every attempt must first obtain a **server-issued, HMAC-signed session token**.
- `/api/submit-score` verifies the signature, **burns the token** (single-use, atomic), and
  rejects scores inconsistent with the **real elapsed wall-clock time**.
- Only the admin wallet can call `submitScore`, and the contract caps it to **one
  submission per player per round**.
- The **3-attempt cap is enforced server-side** ([`lib/sessionStore.ts`](lib/sessionStore.ts)),
  not in the browser — localStorage is only a UX hint and can simply be cleared.

**Known limitations** — this is best-effort, not airtight:

- `lib/sessionStore.ts` keeps attempt/replay state **in process memory**. On a single
  server (`next start`) it is authoritative; across multiple serverless instances each keeps
  its own copy, so a player could get up to 3 attempts *per instance*. Swap the Maps for
  Redis / Vercel KV before scaling out.
- `/api/start-session` does not prove wallet ownership — it will issue a token for any
  address. A cheater who throttles real time can still feed plausible scores. Closing this
  properly needs a signed wallet challenge and deterministic replay.
- The history tab scans a **recent block window only**, not all time.

---

## Tech stack

| Layer | Choice |
|-------|--------|
| **Network** | Monad Testnet (Chain ID `10143`) |
| **Contract** | Solidity `^0.8.19`, tested with Foundry |
| **Frontend** | Next.js 14 (App Router), React 18, TailwindCSS |
| **Wallet / chain** | thirdweb SDK v5 |
| **Art** | Pixel-art sprites, Press Start 2P + VT323, canvas-rasterised pixel emoji |

---

## Contributing

Contributions are welcome — please open a Pull Request.
