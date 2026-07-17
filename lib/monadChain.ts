import { defineChain } from "thirdweb";

/**
 * Monad Testnet Chain Configuration
 */
export const monadTestnet = defineChain({
  id: 10143,
  name: "Monad Testnet",
  rpc: "https://testnet-rpc.monad.xyz",
  nativeCurrency: {
    name: "Monad",
    symbol: "MON",
    decimals: 18,
  },
  blockExplorers: [
    {
      name: "Monad Explorer",
      url: "https://testnet.monadexplorer.com",
    },
  ],
  testnet: true,
});

/**
 * Game Constants. These mirror the contract — keep them in sync with
 * ROUND_DURATION and the *_PLACE_PERCENT values in GameTournament.sol.
 * (Entry stakes are per-tier; see TIERS in lib/appConfig.ts.)
 */
export const GAME_CONSTANTS = {
  ROUND_DURATION: 5 * 60, // 5 minutes in seconds
  REWARDS: {
    FIRST: 50,
    SECOND: 30,
    THIRD: 20,
  },
};
