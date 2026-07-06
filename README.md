# 🎮 Monad Bird Tournament

A competitive Flappy Bird tournament on the Monad Testnet. Stake MONAD, play for 5 minutes, and win the prize pool!

## 🏆 Game Rules

1. **Stake to Enter**: Pay **5 MONAD** to enter the current round.
2. **Play**: You have **5 minutes** to achieve your highest score.
3. **Win Rewards**: Top 3 players share the prize pool!
   - 🥇 **1st Place**: 50% of pool
   - 🥈 **2nd Place**: 30% of pool
   - 🥉 **3rd Place**: 20% of pool

> If a round has fewer than 3 players, the unfilled shares roll up to the
> remaining winner(s) so the **entire pool is always paid out** — nothing is
> ever locked in the contract.

- **3 attempts per round**: after staking you get **3 tries** — only your
  **highest** score counts.
- **Characters**: pick your character in the in-game **Marketplace**. New skins
  are sold for MONAD.

## 🚀 Getting Started

```bash
npm install
cp env.template .env.local   # fill in the values below
npm run dev                  # http://localhost:3000
```

The app connects a wallet on **Monad Testnet (Chain ID: 10143)** and uses real
on-chain staking. Required environment variables:

```env
NEXT_PUBLIC_THIRDWEB_CLIENT_ID=...      # from thirdweb dashboard
THIRDWEB_SECRET_KEY=...                 # server-side, for submitScore()
NEXT_PUBLIC_GAME_CONTRACT_ADDRESS=0x... # deployed GameTournament address
ADMIN_ADDRESS=0x...                     # admin wallet that signs scores
```

### Deploy the contract

```bash
export PRIVATE_KEY=0x<deployer-key>     # funded Monad Testnet wallet
forge script script/Deploy.s.sol \
  --rpc-url https://testnet-rpc.monad.xyz --broadcast
```

Copy the printed address into `NEXT_PUBLIC_GAME_CONTRACT_ADDRESS`. The deployer
becomes the contract `admin` (the wallet that submits scores) — use the same
address for `ADMIN_ADDRESS`.

## 📜 Smart Contract

The game logic lives in `contracts/GameTournament.sol`:

- `enterRound()` — stake 5 MONAD to join the active round
- `submitScore(roundId, player, score)` — admin-only, anti-cheat score submission.
  Scoped to the round the player actually played (so a late submission can't land on a
  fresh round), and capped at `MAX_ATTEMPTS` (3) scored attempts per wallet per round.
  Only the highest score counts.
- `getPlayerAttempts(player)` — scored attempts used this round (drives the UI cap)
- `endRound()` — ends the round and distributes the full prize pool to the top 3

The 3-attempt limit is enforced **on-chain**, so it can't be bypassed by clearing
browser storage.

### Build & Test (Foundry)

```bash
forge build
forge test
```

Tests in `test/GameTournament.t.sol` cover reward distribution (1, 2 and 3+
players), leaderboard ordering, round rollover, the per-round attempt cap, and
late/expired score submission.

## 🛠️ Technology Stack

- **Network**: Monad Testnet (Chain ID: 10143)
- **Frontend**: Next.js 14, React, TailwindCSS
- **Blockchain Integration**: Thirdweb SDK v5
- **Smart Contract**: Solidity (`GameTournament.sol`), tested with Foundry

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.
