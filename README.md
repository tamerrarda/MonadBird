# 🎮 Monad Bird Tournament

A competitive Flappy Bird tournament on the Monad Testnet. Pick a room, stake MON,
play for 5 minutes, and win the prize pool.

## 🏆 Game Rules

1. **Pick a room**: three tiers — **1 / 5 / 25 MON**. Each tier runs its own rounds.
2. **Stake to enter**: pay that tier's fee to join its lobby.
3. **Lobby fills**: a round waits for **2 players**, then a **5-minute** clock starts
   automatically. Latecomers can still join while the clock runs.
4. **Play**: you get **3 attempts** — only your **highest** score is submitted, once.
5. **Win**: the top 3 share the pool — 🥇 **50%** / 🥈 **30%** / 🥉 **20%**.

Prizes are **pull-payment**: winnings accrue to your `pending` balance and you withdraw
them with `claim()`. Nothing is ever pushed, so a winner who rejects transfers cannot
brick distribution for everyone else.

**The pool is always paid out.** Three cases are covered:

| Situation | What happens |
|---|---|
| Fewer than 3 players scored | Unfilled shares (+ rounding dust) roll up to 1st place |
| **Nobody** submitted a score | Every entrant is **refunded** their exact stake |
| Lobby never reached 2 players | Cancellable after **10 min**, everyone refunded |

## 🚀 Getting Started

```bash
npm install
cp env.template .env.local   # fill in every value below
npm run dev                  # http://localhost:3000
```

The app connects a wallet on **Monad Testnet (Chain ID: 10143)** and uses real on-chain
staking. All four variables are **required** — the app is not fully functional without them:

```env
NEXT_PUBLIC_THIRDWEB_CLIENT_ID=...      # from thirdweb dashboard (public, browser)
NEXT_PUBLIC_GAME_CONTRACT_ADDRESS=0x... # deployed GameTournament address
ADMIN_PRIVATE_KEY=0x...                 # server-side; signs admin-only submitScore()
GAME_SESSION_SECRET=...                 # server-side; signs anti-cheat session tokens
```

> ⚠️ `GAME_SESSION_SECRET` is not optional. Without it `/api/start-session` returns 500,
> players never receive a session token, and **no score can ever be submitted**.
> Generate one with `openssl rand -hex 32`.

`THIRDWEB_SECRET_KEY` is optional (better server-side RPC limits).

### Deploy the contract

```bash
export PRIVATE_KEY=0x<deployer-key>     # funded Monad Testnet wallet
forge script script/Deploy.s.sol \
  --rpc-url https://testnet-rpc.monad.xyz --broadcast
```

Copy the printed address into `NEXT_PUBLIC_GAME_CONTRACT_ADDRESS`. The deployer becomes
the contract `admin` — use that same wallet's key for `ADMIN_PRIVATE_KEY`.

### Keep rounds flowing (keeper)

`endRound` and `cancelLobby` are permissionless, but somebody has to call them. Without a
keeper, an expired round blocks new entries to that tier until a player clicks
"ÖDÜLLERİ DAĞIT" in the UI.

```bash
CONTRACT=0x... KEEPER_PK=0x... ./scripts/keeper.sh
```

It ends expired rounds and refunds stalled lobbies across all three tiers.

## 📜 Smart Contract

The game logic lives in `contracts/GameTournament.sol`:

| Function | Who | Purpose |
|---|---|---|
| `enterRound(tier)` | anyone | Stake `tierFee(tier)` and join that room's lobby |
| `submitScore(roundId, player, score)` | admin | Record a final score. **One per player per round** |
| `endRound(roundId)` | anyone | Settle after the clock expires; accrues prizes (or refunds) |
| `cancelLobby(roundId)` | anyone | Refund a lobby stuck below 2 players for 10 min |
| `claim()` | anyone | Withdraw accrued winnings / refunds |
| `buySkin(skinId)` | anyone | Buy a cosmetic skin; **price enforced on-chain** |
| `setSkinPrice(skinId, price)` | admin | List / reprice / delist a skin (no redeploy needed) |
| `forceStart(roundId)` | admin | Start an under-filled lobby |

### Build & Test (Foundry)

```bash
forge build
forge test
```

`test/GameTournament.t.sol` covers reward distribution (1 / 2 / 3+ players), the
no-submission refund path, leaderboard ordering, lobby auto-start and round rollover,
lobby timeout refunds, tier isolation, pull-payment against a hostile winner, one
submission per round, and marketplace pricing (underpayment and unlisted skins).

## 🛡️ Anti-cheat — and its limits

The game is non-deterministic on the client, so the server cannot re-simulate a run.
Instead:

- Every attempt must first get a **server-issued, HMAC-signed session token**
  (`/api/start-session`).
- `/api/submit-score` verifies the signature, burns the token (**single-use**), and
  rejects scores inconsistent with the **real elapsed wall-clock time**.
- Only the admin wallet can call `submitScore`, and the contract caps it to **one
  submission per player per round**.
- The **3-attempt cap is enforced server-side** (`lib/sessionStore.ts`), not in the
  browser — localStorage is only a UX hint and can simply be cleared.

**Known limitations** (this is best-effort, not airtight):

- `lib/sessionStore.ts` keeps attempt/replay state **in process memory**. On a single
  server (`next start`) it is authoritative; across multiple serverless instances each
  keeps its own copy, so a player could get up to 3 attempts *per instance*. Swap the Maps
  for Redis / Vercel KV before scaling out.
- `/api/start-session` does not prove wallet ownership — it will issue a token for any
  address. A cheater who throttles real time can still feed plausible scores. Closing this
  properly needs a signed wallet challenge and deterministic replay.
- The history tab scans a **recent block window only** (~6000 blocks), not all time. A full
  leaderboard needs a subgraph / indexer.

## 🛠️ Technology Stack

- **Network**: Monad Testnet (Chain ID: 10143)
- **Frontend**: Next.js 14, React, TailwindCSS
- **Blockchain Integration**: Thirdweb SDK v5
- **Smart Contract**: Solidity (`GameTournament.sol`), tested with Foundry

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.
