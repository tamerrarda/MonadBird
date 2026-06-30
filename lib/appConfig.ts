/**
 * Central app configuration for the on-chain Monad Testnet flow.
 */

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export const GAME_CONTRACT_ADDRESS =
	process.env.NEXT_PUBLIC_GAME_CONTRACT_ADDRESS || ZERO_ADDRESS;

export const THIRDWEB_CLIENT_ID =
	process.env.NEXT_PUBLIC_THIRDWEB_CLIENT_ID || "";

/** Number of play attempts each wallet gets per round (best score counts). */
export const ATTEMPTS_PER_ROUND = 3;

/** Entry stake per round, in MONAD (default tier). */
export const ENTRY_FEE = "5";

/** Tiered rooms — players pick a stake size. Must match the contract's tierFee(). */
export interface Tier {
	id: number;
	fee: string; // MON
	label: string;
}
export const TIERS: Tier[] = [
	{ id: 0, fee: "1", label: "1 MON" },
	{ id: 1, fee: "5", label: "5 MON" },
	{ id: 2, fee: "25", label: "25 MON" },
];
export const DEFAULT_TIER = 1;

/** Default in-game character sprite. Marketplace skins can override this. */
export const DEFAULT_CHARACTER = "/images/character.png";
