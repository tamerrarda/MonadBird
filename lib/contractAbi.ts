/**
 * GameTournament Contract ABI (tiered rooms + pull-payment + lobby + marketplace sink)
 * Deployed on Monad Testnet.
 */
export const GAME_TOURNAMENT_ABI = [
    // ---------- Reads ----------
    {
        name: "tierFee",
        type: "function",
        stateMutability: "pure",
        inputs: [{ name: "tier", type: "uint8" }],
        outputs: [{ name: "", type: "uint256" }],
    },
    {
        name: "currentRoundId",
        type: "function",
        stateMutability: "view",
        inputs: [{ name: "tier", type: "uint8" }],
        outputs: [{ name: "", type: "uint256" }],
    },
    {
        name: "getCurrentRound",
        type: "function",
        stateMutability: "view",
        inputs: [{ name: "tier", type: "uint8" }],
        outputs: [
            { name: "id", type: "uint256" },
            { name: "startTime", type: "uint256" },
            { name: "endTime", type: "uint256" },
            { name: "prizePool", type: "uint256" },
            { name: "ended", type: "bool" },
            { name: "playerCount", type: "uint256" },
            { name: "timeRemaining", type: "uint256" },
            { name: "started", type: "bool" },
            { name: "minPlayers", type: "uint256" },
            { name: "entryFee", type: "uint256" },
        ],
    },
    {
        name: "getLeaderboard",
        type: "function",
        stateMutability: "view",
        inputs: [{ name: "roundId", type: "uint256" }],
        outputs: [
            { name: "players", type: "address[]" },
            { name: "scores", type: "uint256[]" },
        ],
    },
    {
        name: "hasPlayerEntered",
        type: "function",
        stateMutability: "view",
        inputs: [
            { name: "roundId", type: "uint256" },
            { name: "player", type: "address" },
        ],
        outputs: [{ name: "", type: "bool" }],
    },
    {
        name: "getPlayerScore",
        type: "function",
        stateMutability: "view",
        inputs: [
            { name: "roundId", type: "uint256" },
            { name: "player", type: "address" },
        ],
        outputs: [{ name: "", type: "uint256" }],
    },
    {
        name: "hasSubmitted",
        type: "function",
        stateMutability: "view",
        inputs: [
            { name: "roundId", type: "uint256" },
            { name: "player", type: "address" },
        ],
        outputs: [{ name: "", type: "bool" }],
    },
    {
        name: "pendingOf",
        type: "function",
        stateMutability: "view",
        inputs: [{ name: "player", type: "address" }],
        outputs: [{ name: "", type: "uint256" }],
    },
    {
        name: "lobbyDeadlineOf",
        type: "function",
        stateMutability: "view",
        inputs: [{ name: "roundId", type: "uint256" }],
        outputs: [{ name: "", type: "uint256" }],
    },
    {
        name: "ownsSkin",
        type: "function",
        stateMutability: "view",
        inputs: [
            { name: "owner", type: "address" },
            { name: "skinId", type: "uint256" },
        ],
        outputs: [{ name: "", type: "bool" }],
    },
    {
        name: "skinPrice",
        type: "function",
        stateMutability: "view",
        inputs: [{ name: "skinId", type: "uint256" }],
        outputs: [{ name: "", type: "uint256" }],
    },

    // ---------- Writes ----------
    {
        name: "enterRound",
        type: "function",
        stateMutability: "payable",
        inputs: [{ name: "tier", type: "uint8" }],
        outputs: [],
    },
    {
        name: "submitScore",
        type: "function",
        stateMutability: "nonpayable",
        inputs: [
            { name: "roundId", type: "uint256" },
            { name: "player", type: "address" },
            { name: "score", type: "uint256" },
        ],
        outputs: [],
    },
    {
        name: "endRound",
        type: "function",
        stateMutability: "nonpayable",
        inputs: [{ name: "roundId", type: "uint256" }],
        outputs: [],
    },
    {
        name: "cancelLobby",
        type: "function",
        stateMutability: "nonpayable",
        inputs: [{ name: "roundId", type: "uint256" }],
        outputs: [],
    },
    {
        name: "claim",
        type: "function",
        stateMutability: "nonpayable",
        inputs: [],
        outputs: [],
    },
    {
        name: "buySkin",
        type: "function",
        stateMutability: "payable",
        inputs: [{ name: "skinId", type: "uint256" }],
        outputs: [],
    },
    {
        name: "forceStart",
        type: "function",
        stateMutability: "nonpayable",
        inputs: [{ name: "roundId", type: "uint256" }],
        outputs: [],
    },
    {
        name: "setSkinPrice",
        type: "function",
        stateMutability: "nonpayable",
        inputs: [
            { name: "skinId", type: "uint256" },
            { name: "price", type: "uint256" },
        ],
        outputs: [],
    },

    // ---------- Events ----------
    {
        name: "RoundStarted",
        type: "event",
        inputs: [
            { name: "roundId", type: "uint256", indexed: true },
            { name: "startTime", type: "uint256", indexed: false },
            { name: "endTime", type: "uint256", indexed: false },
        ],
    },
    {
        name: "PlayerEntered",
        type: "event",
        inputs: [
            { name: "roundId", type: "uint256", indexed: true },
            { name: "player", type: "address", indexed: true },
            { name: "prizePool", type: "uint256", indexed: false },
        ],
    },
    {
        name: "ScoreSubmitted",
        type: "event",
        inputs: [
            { name: "roundId", type: "uint256", indexed: true },
            { name: "player", type: "address", indexed: true },
            { name: "score", type: "uint256", indexed: false },
        ],
    },
    {
        name: "RoundEnded",
        type: "event",
        inputs: [
            { name: "roundId", type: "uint256", indexed: true },
            { name: "first", type: "address", indexed: false },
            { name: "second", type: "address", indexed: false },
            { name: "third", type: "address", indexed: false },
        ],
    },
    {
        name: "RewardAccrued",
        type: "event",
        inputs: [
            { name: "roundId", type: "uint256", indexed: true },
            { name: "player", type: "address", indexed: true },
            { name: "amount", type: "uint256", indexed: false },
            { name: "place", type: "uint256", indexed: false },
        ],
    },
    {
        name: "RoundRefunded",
        type: "event",
        inputs: [
            { name: "roundId", type: "uint256", indexed: true },
            { name: "playerCount", type: "uint256", indexed: false },
            { name: "amount", type: "uint256", indexed: false },
        ],
    },
    {
        name: "Claimed",
        type: "event",
        inputs: [
            { name: "player", type: "address", indexed: true },
            { name: "amount", type: "uint256", indexed: false },
        ],
    },
    {
        name: "SkinPurchased",
        type: "event",
        inputs: [
            { name: "buyer", type: "address", indexed: true },
            { name: "skinId", type: "uint256", indexed: true },
            { name: "price", type: "uint256", indexed: false },
        ],
    },
] as const;
