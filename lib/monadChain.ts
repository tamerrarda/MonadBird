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
 * Game Constants
 */
export const GAME_CONSTANTS = {
  ENTRY_FEE: "5", // 5 MONAD
  ROUND_DURATION: 5 * 60, // 5 minutes in seconds
  REWARDS: {
    FIRST: 50,
    SECOND: 30,
    THIRD: 20,
  },
};
