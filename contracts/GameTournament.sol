// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title GameTournament
 * @dev Monad Flappy Bird Tournament.
 *
 *  - Tiered rooms: players pick a 1 / 5 / 25 MON stake room.
 *  - Lobby model: a room waits until MIN_PLAYERS join, then a 5-minute clock starts.
 *  - One scored submission per player per round (the client keeps the best of its 3 attempts).
 *  - Pull-payment: winnings & refunds accrue to `pending[...]`; users withdraw with claim().
 *  - Stuck lobbies (never reach MIN_PLAYERS) can be cancelled + refunded after LOBBY_TIMEOUT.
 *  - Marketplace MON sink: buySkin() spends MON and records on-chain ownership.
 */
contract GameTournament {

    // ============ Constants ============
    uint256 public constant ROUND_DURATION = 5 minutes;
    uint256 public constant LOBBY_TIMEOUT = 10 minutes; // unfilled lobby refundable after this
    uint256 public constant MIN_PLAYERS = 2;

    uint256 public constant FIRST_PLACE_PERCENT = 50;
    uint256 public constant SECOND_PLACE_PERCENT = 30;
    uint256 public constant THIRD_PLACE_PERCENT = 20;

    uint8 public constant TIER_COUNT = 3;

    /// @dev Stake for each room tier.
    function tierFee(uint8 tier) public pure returns (uint256) {
        if (tier == 0) return 1 ether;
        if (tier == 1) return 5 ether;
        if (tier == 2) return 25 ether;
        revert("Bad tier");
    }

    // ============ State ============
    address public admin;

    struct Round {
        uint256 id;
        uint8 tier;
        uint256 entryFee;
        uint256 startTime;
        uint256 endTime;
        uint256 lobbyDeadline; // when an unfilled lobby may be cancelled + refunded
        uint256 prizePool;
        bool started;
        bool ended;
        address[] players;
    }

    struct PlayerScore {
        uint256 score;
        bool hasPlayed;
        bool submitted; // final score already recorded (one submission per round)
    }

    uint256 public nextRoundId = 1;
    mapping(uint8 => uint256) public currentRoundId; // tier => active round id
    mapping(uint256 => Round) public rounds;
    mapping(uint256 => mapping(address => PlayerScore)) public playerScores;
    mapping(uint256 => address[]) public leaderboard;

    // Pull-payment balances (winnings + refunds + treasury).
    mapping(address => uint256) public pending;

    // Marketplace skin ownership.
    mapping(address => mapping(uint256 => bool)) public ownsSkin;

    // Marketplace pricing, in wei. 0 = not for sale. Admin-settable, so new skins and
    // repricing need no redeploy — but the price is enforced here, not by the client.
    mapping(uint256 => uint256) public skinPrice;

    // ============ Events ============
    event RoundCreated(uint256 indexed roundId, uint8 indexed tier, uint256 entryFee);
    event RoundStarted(uint256 indexed roundId, uint256 startTime, uint256 endTime);
    event PlayerEntered(uint256 indexed roundId, address indexed player, uint256 prizePool);
    event ScoreSubmitted(uint256 indexed roundId, address indexed player, uint256 score);
    event RoundEnded(uint256 indexed roundId, address first, address second, address third);
    event RewardAccrued(uint256 indexed roundId, address indexed player, uint256 amount, uint256 place);
    event LobbyCancelled(uint256 indexed roundId);
    event RoundRefunded(uint256 indexed roundId, uint256 playerCount, uint256 amount);
    event Claimed(address indexed player, uint256 amount);
    event SkinPurchased(address indexed buyer, uint256 indexed skinId, uint256 price);
    event SkinPriceSet(uint256 indexed skinId, uint256 price);

    // ============ Modifiers ============
    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin");
        _;
    }

    // ============ Constructor ============
    constructor() {
        admin = msg.sender;
        for (uint8 t = 0; t < TIER_COUNT; t++) {
            _openLobby(t);
        }
        // Launch marketplace, mirroring lib/skins.ts. Skin 0 (Monad OG) stays free and
        // unlisted. Reprice or add skins later with setSkinPrice() — no redeploy needed.
        skinPrice[1] = 3000 ether; // cowboy
        skinPrice[2] = 5000 ether; // backpack
        skinPrice[3] = 10000 ether; // fedora
    }

    // ============ Entry ============

    /**
     * @dev Join a room's lobby by staking that tier's fee. The clock auto-starts at MIN_PLAYERS;
     * entries stay open during the live window so latecomers can still join.
     */
    function enterRound(uint8 tier) external payable {
        require(tier < TIER_COUNT, "Bad tier");
        uint256 rid = currentRoundId[tier];
        Round storage round = rounds[rid];
        require(!round.ended, "Round ended");
        if (round.started) {
            require(block.timestamp < round.endTime, "Entries closed");
        }
        require(msg.value == round.entryFee, "Wrong stake");
        require(!playerScores[rid][msg.sender].hasPlayed, "Already entered");

        round.prizePool += msg.value;
        round.players.push(msg.sender);
        playerScores[rid][msg.sender] = PlayerScore({ score: 0, hasPlayed: true, submitted: false });

        // The first joiner arms the lobby timeout.
        if (round.players.length == 1) {
            round.lobbyDeadline = block.timestamp + LOBBY_TIMEOUT;
        }

        emit PlayerEntered(rid, msg.sender, round.prizePool);

        // Start the clock the moment the lobby reaches the minimum head-count.
        if (!round.started && round.players.length >= MIN_PLAYERS) {
            round.started = true;
            round.startTime = block.timestamp;
            round.endTime = block.timestamp + ROUND_DURATION;
            emit RoundStarted(rid, round.startTime, round.endTime);
        }
    }

    // ============ Scoring ============

    /**
     * @dev Record a player's final score for a round (admin/server only, validated off-chain).
     * Exactly one submission per player per round — the client submits the best of its 3 attempts.
     */
    function submitScore(uint256 roundId, address player, uint256 score) external onlyAdmin {
        Round storage round = rounds[roundId];
        require(round.started, "Round not started");
        require(!round.ended, "Round ended");
        PlayerScore storage ps = playerScores[roundId][player];
        require(ps.hasPlayed, "Player not entered");
        require(!ps.submitted, "Already submitted");

        ps.submitted = true;
        ps.score = score;
        _insertLeaderboard(roundId, player, score);

        emit ScoreSubmitted(roundId, player, score);
    }

    // ============ Settlement (pull-payment) ============

    /**
     * @dev End a started round and accrue the top-3 rewards to their pending balances.
     * Funds are never pushed, so a hostile winner cannot brick distribution.
     * If nobody scored, the pool is refunded to the entrants rather than stranded.
     */
    function endRound(uint256 roundId) external {
        Round storage round = rounds[roundId];
        require(round.started, "Round not started");
        require(!round.ended, "Already ended");
        require(block.timestamp >= round.endTime, "Not finished");

        round.ended = true;

        address[] storage lb = leaderboard[roundId];
        uint256 pool = round.prizePool;

        address first = lb.length > 0 ? lb[0] : address(0);
        address second = lb.length > 1 ? lb[1] : address(0);
        address third = lb.length > 2 ? lb[2] : address(0);

        if (first != address(0) && pool > 0) {
            uint256 secondPrize = second != address(0) ? (pool * SECOND_PLACE_PERCENT) / 100 : 0;
            uint256 thirdPrize = third != address(0) ? (pool * THIRD_PLACE_PERCENT) / 100 : 0;
            // First place absorbs any unfilled share + integer-division dust → whole pool paid out.
            uint256 firstPrize = pool - secondPrize - thirdPrize;

            pending[first] += firstPrize;
            emit RewardAccrued(roundId, first, firstPrize, 1);
            if (secondPrize > 0) {
                pending[second] += secondPrize;
                emit RewardAccrued(roundId, second, secondPrize, 2);
            }
            if (thirdPrize > 0) {
                pending[third] += thirdPrize;
                emit RewardAccrued(roundId, third, thirdPrize, 3);
            }
        } else if (pool > 0) {
            // Nobody submitted a score, so there is no winner to pay. Refund every entrant
            // their exact stake instead of leaving the pool stranded in the contract.
            uint256 fee = round.entryFee;
            for (uint256 i = 0; i < round.players.length; i++) {
                pending[round.players[i]] += fee;
            }
            emit RoundRefunded(roundId, round.players.length, pool);
        }

        emit RoundEnded(roundId, first, second, third);
        _openLobby(round.tier);
    }

    /**
     * @dev Cancel an unfilled lobby after LOBBY_TIMEOUT and refund every entrant (to pending).
     * Callable by anyone (keeper-friendly) so stakes never get stuck in a stalled lobby.
     */
    function cancelLobby(uint256 roundId) external {
        Round storage round = rounds[roundId];
        require(!round.started, "Already started");
        require(!round.ended, "Already ended");
        require(round.players.length > 0, "Empty lobby");
        require(block.timestamp >= round.lobbyDeadline, "Lobby still open");

        round.ended = true;
        uint256 fee = round.entryFee;
        for (uint256 i = 0; i < round.players.length; i++) {
            pending[round.players[i]] += fee;
        }

        emit LobbyCancelled(roundId);
        _openLobby(round.tier);
    }

    /**
     * @dev Withdraw accrued winnings / refunds / treasury balance.
     */
    function claim() external {
        uint256 amt = pending[msg.sender];
        require(amt > 0, "Nothing to claim");
        pending[msg.sender] = 0;
        (bool ok, ) = msg.sender.call{value: amt}("");
        require(ok, "Transfer failed");
        emit Claimed(msg.sender, amt);
    }

    // ============ Marketplace (MON sink) ============

    /**
     * @dev Buy a cosmetic skin with MON. Payment accrues to the admin/treasury (claimable),
     * ownership is recorded on-chain. The price is enforced here — trusting the client would
     * let anyone call this directly and take any skin for 1 wei.
     */
    function buySkin(uint256 skinId) external payable {
        uint256 price = skinPrice[skinId];
        require(price > 0, "Not for sale");
        require(msg.value == price, "Wrong price");
        require(!ownsSkin[msg.sender][skinId], "Already owned");
        ownsSkin[msg.sender][skinId] = true;
        pending[admin] += price;
        emit SkinPurchased(msg.sender, skinId, price);
    }

    /**
     * @dev List a skin for sale / reprice / delist (price 0). Keeps the marketplace
     * extensible without a redeploy.
     */
    function setSkinPrice(uint256 skinId, uint256 price) external onlyAdmin {
        skinPrice[skinId] = price;
        emit SkinPriceSet(skinId, price);
    }

    // ============ Admin ============

    /**
     * @dev Hand over admin. NOTE: skin sales accrue to `pending[admin]` at purchase time, so
     * any unclaimed treasury balance stays with the OLD admin — it is not swept here, because
     * that same balance may also hold prizes the old admin won as a player. Call claim()
     * before handing over.
     */
    function setAdmin(address newAdmin) external onlyAdmin {
        require(newAdmin != address(0), "Invalid address");
        admin = newAdmin;
    }

    /**
     * @dev Force-start an under-filled lobby (e.g. a lone player who wants to play solo).
     */
    function forceStart(uint256 roundId) external onlyAdmin {
        Round storage round = rounds[roundId];
        require(!round.started, "Already started");
        require(!round.ended, "Round ended");
        require(round.players.length > 0, "No players");

        round.started = true;
        round.startTime = block.timestamp;
        round.endTime = block.timestamp + ROUND_DURATION;
        emit RoundStarted(roundId, round.startTime, round.endTime);
    }

    // ============ Views ============

    function getCurrentRound(uint8 tier) external view returns (
        uint256 id,
        uint256 startTime,
        uint256 endTime,
        uint256 prizePool,
        bool ended,
        uint256 playerCount,
        uint256 timeRemaining,
        bool started,
        uint256 minPlayers,
        uint256 entryFee
    ) {
        Round storage round = rounds[currentRoundId[tier]];
        uint256 remaining = 0;
        if (round.started && block.timestamp < round.endTime) {
            remaining = round.endTime - block.timestamp;
        }
        return (
            round.id,
            round.startTime,
            round.endTime,
            round.prizePool,
            round.ended,
            round.players.length,
            remaining,
            round.started,
            MIN_PLAYERS,
            round.entryFee
        );
    }

    function getLeaderboard(uint256 roundId) external view returns (
        address[] memory players,
        uint256[] memory scores
    ) {
        address[] storage lb = leaderboard[roundId];
        uint256 count = lb.length > 10 ? 10 : lb.length;
        players = new address[](count);
        scores = new uint256[](count);
        for (uint256 i = 0; i < count; i++) {
            players[i] = lb[i];
            scores[i] = playerScores[roundId][lb[i]].score;
        }
        return (players, scores);
    }

    function hasPlayerEntered(uint256 roundId, address player) external view returns (bool) {
        return playerScores[roundId][player].hasPlayed;
    }

    function getPlayerScore(uint256 roundId, address player) external view returns (uint256) {
        return playerScores[roundId][player].score;
    }

    function hasSubmitted(uint256 roundId, address player) external view returns (bool) {
        return playerScores[roundId][player].submitted;
    }

    function pendingOf(address player) external view returns (uint256) {
        return pending[player];
    }

    function lobbyDeadlineOf(uint256 roundId) external view returns (uint256) {
        return rounds[roundId].lobbyDeadline;
    }

    // ============ Internal ============

    function _openLobby(uint8 tier) internal {
        uint256 rid = nextRoundId++;
        currentRoundId[tier] = rid;

        Round storage r = rounds[rid];
        r.id = rid;
        r.tier = tier;
        r.entryFee = tierFee(tier);
        // startTime/endTime/lobbyDeadline/prizePool default 0; started/ended default false.

        emit RoundCreated(rid, tier, r.entryFee);
    }

    function _insertLeaderboard(uint256 roundId, address player, uint256 score) internal {
        address[] storage lb = leaderboard[roundId];

        // Remove any existing entry for this player.
        for (uint256 i = 0; i < lb.length; i++) {
            if (lb[i] == player) {
                for (uint256 j = i; j < lb.length - 1; j++) {
                    lb[j] = lb[j + 1];
                }
                lb.pop();
                break;
            }
        }

        // Find the insert position (descending by score).
        uint256 insertIndex = lb.length;
        for (uint256 i = 0; i < lb.length; i++) {
            if (score > playerScores[roundId][lb[i]].score) {
                insertIndex = i;
                break;
            }
        }

        lb.push(address(0));
        for (uint256 i = lb.length - 1; i > insertIndex; i--) {
            lb[i] = lb[i - 1];
        }
        lb[insertIndex] = player;

        while (lb.length > 10) {
            lb.pop();
        }
    }

    receive() external payable {}
}
