// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "forge-std/Test.sol";
import "../contracts/GameTournament.sol";

contract GameTournamentTest is Test {
    GameTournament game;
    address admin = address(this);
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address carol = address(0xCA501);
    address dave = address(0xDA1E);

    uint8 constant T1 = 1; // 5 MON tier

    function setUp() public {
        game = new GameTournament();
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
        vm.deal(carol, 100 ether);
        vm.deal(dave, 100 ether);
    }

    // --- helpers ---

    function _enter(uint8 tier, address who) internal {
        uint256 fee = game.tierFee(tier); // resolve before prank so it isn't consumed by this call
        vm.prank(who);
        game.enterRound{value: fee}(tier);
    }

    function _rid(uint8 tier) internal view returns (uint256) {
        return game.currentRoundId(tier);
    }

    function _score(uint8 tier, address who, uint256 score) internal {
        game.submitScore(_rid(tier), who, score);
    }

    function _claim(address who) internal returns (uint256 gained) {
        uint256 before = who.balance;
        vm.prank(who);
        game.claim();
        gained = who.balance - before;
    }

    // ---- Distribution (pull-payment) ----

    function test_SinglePlayer_GetsFullPool() public {
        _enter(T1, alice);
        game.forceStart(_rid(T1));
        _score(T1, alice, 100);

        uint256 rid = _rid(T1);
        vm.warp(block.timestamp + 6 minutes);
        game.endRound(rid);

        assertEq(game.pending(alice), 5 ether, "winner accrues the whole pool");
        assertEq(_claim(alice), 5 ether, "winner can withdraw it");
        assertEq(address(game).balance, 0, "nothing stuck");
    }

    function test_TwoPlayers_FullPoolDistributed() public {
        _enter(T1, alice);
        _enter(T1, bob); // 2nd player auto-starts
        _score(T1, alice, 200);
        _score(T1, bob, 100);

        uint256 rid = _rid(T1);
        vm.warp(block.timestamp + 6 minutes);
        game.endRound(rid);

        assertEq(game.pending(alice) + game.pending(bob), 10 ether, "full pool accrued");
        _claim(alice);
        _claim(bob);
        assertEq(address(game).balance, 0, "nothing stuck");
    }

    function test_ThreePlayers_50_30_20() public {
        _enter(T1, alice);
        _enter(T1, bob);
        _enter(T1, carol);
        _enter(T1, dave);
        _score(T1, alice, 400);
        _score(T1, bob, 300);
        _score(T1, carol, 200);
        _score(T1, dave, 100);

        uint256 pool = 20 ether;
        uint256 rid = _rid(T1);
        vm.warp(block.timestamp + 6 minutes);
        game.endRound(rid);

        assertEq(game.pending(alice), (pool * 50) / 100, "1st 50%");
        assertEq(game.pending(bob), (pool * 30) / 100, "2nd 30%");
        assertEq(game.pending(carol), (pool * 20) / 100, "3rd 20%");
        assertEq(game.pending(dave), 0, "4th gets nothing");
    }

    // ---- No-score rounds must never strand the pool ----

    function test_NoSubmissions_PoolRefundedNotLocked() public {
        _enter(T1, alice);
        _enter(T1, bob); // auto-starts

        uint256 rid = _rid(T1);
        vm.warp(block.timestamp + 6 minutes);
        game.endRound(rid); // nobody ever submitted a score

        assertEq(game.pending(alice), 5 ether, "alice refunded");
        assertEq(game.pending(bob), 5 ether, "bob refunded");
        _claim(alice);
        _claim(bob);
        assertEq(address(game).balance, 0, "nothing stuck in the contract");
    }

    /// A single 0-score submission is still a winner: normal distribution, no refund path.
    function test_SingleZeroScore_StillWinsWholePool() public {
        _enter(T1, alice);
        _enter(T1, bob);
        _score(T1, alice, 0); // alice is the only submitter, with 0 points

        uint256 rid = _rid(T1);
        vm.warp(block.timestamp + 6 minutes);
        game.endRound(rid);

        assertEq(game.pending(alice), 10 ether, "sole submitter takes the pool");
        assertEq(game.pending(bob), 0, "non-submitter gets nothing");
        assertEq(address(game).balance, 10 ether, "pool still fully accounted for");
        _claim(alice);
        assertEq(address(game).balance, 0, "nothing stuck");
    }

    // ---- Pull-payment robustness ----

    function test_HostileWinnerCannotBrickDistribution() public {
        RejectEther hostile = new RejectEther();
        vm.deal(address(hostile), 100 ether);

        hostile.enter(game, T1);
        _enter(T1, bob);
        _score(T1, address(hostile), 500); // hostile is 1st
        _score(T1, bob, 100);

        uint256 rid = _rid(T1);
        vm.warp(block.timestamp + 6 minutes);
        game.endRound(rid); // must NOT revert even though winner rejects ETH

        assertEq(game.pending(address(hostile)), 7 ether, "hostile winner still accrues");
        assertEq(_claim(bob), 3 ether, "bob can withdraw regardless");
    }

    // ---- One submission per round ----

    function test_OneSubmissionPerRound() public {
        _enter(T1, alice);
        _enter(T1, bob);
        _score(T1, alice, 300);

        uint256 rid = _rid(T1);
        vm.expectRevert(bytes("Already submitted"));
        game.submitScore(rid, alice, 999);

        assertEq(game.getPlayerScore(rid, alice), 300, "final score is immutable");
        assertEq(game.hasSubmitted(rid, alice), true, "submitted flag set");
    }

    function test_Leaderboard_Ordering() public {
        _enter(T1, alice);
        _enter(T1, bob);
        _enter(T1, carol);
        _score(T1, alice, 100);
        _score(T1, bob, 300);
        _score(T1, carol, 200);

        (address[] memory players, uint256[] memory scores) = game.getLeaderboard(_rid(T1));
        assertEq(players[0], bob);
        assertEq(players[1], carol);
        assertEq(players[2], alice);
        assertEq(scores[0], 300);
    }

    // ---- Lobby ----

    function test_LobbyDoesNotStartBelowMin() public {
        _enter(T1, alice);
        ( , , uint256 endTime, , , uint256 count, uint256 remaining, bool started, uint256 minPlayers, )
            = game.getCurrentRound(T1);
        assertEq(started, false);
        assertEq(endTime, 0);
        assertEq(remaining, 0);
        assertEq(count, 1);
        assertEq(minPlayers, 2);

        uint256 rid = _rid(T1);
        vm.expectRevert(bytes("Round not started"));
        game.submitScore(rid, alice, 100);
        vm.expectRevert(bytes("Round not started"));
        game.endRound(rid);
    }

    function test_RoundAutoStartsAtMinPlayers() public {
        _enter(T1, alice);
        ( , , , , , , , bool s1, , ) = game.getCurrentRound(T1);
        assertEq(s1, false);

        _enter(T1, bob);
        ( , , uint256 endTime, , , , uint256 remaining, bool s2, , ) = game.getCurrentRound(T1);
        assertEq(s2, true);
        assertGt(endTime, 0);
        assertGt(remaining, 0);
    }

    function test_NewLobbyAfterEnd() public {
        _enter(T1, alice);
        _enter(T1, bob);
        uint256 rid = _rid(T1);
        vm.warp(block.timestamp + 6 minutes);
        game.endRound(rid);

        uint256 newRid = _rid(T1);
        assertGt(newRid, rid, "a fresh lobby opens for the tier");
        ( , , , , , uint256 count, , bool started, , ) = game.getCurrentRound(T1);
        assertEq(started, false, "new lobby waits");
        assertEq(count, 0, "new lobby empty");
    }

    // ---- Lobby timeout + refund ----

    function test_CancelLobby_RefundsAfterTimeout() public {
        _enter(T1, alice);
        uint256 rid = _rid(T1);

        vm.expectRevert(bytes("Lobby still open"));
        game.cancelLobby(rid);

        vm.warp(block.timestamp + 11 minutes);
        game.cancelLobby(rid);

        assertEq(game.pending(alice), 5 ether, "stake refunded to pending");
        assertEq(_claim(alice), 5 ether, "refund withdrawable");
        assertGt(_rid(T1), rid, "fresh lobby opened");
    }

    // ---- Tiers ----

    function test_TiersAreSeparate() public {
        _enter(0, alice); // 1 MON room
        _enter(T1, bob);   // 5 MON room

        ( , , , uint256 pool0, , uint256 c0, , , , uint256 fee0) = game.getCurrentRound(0);
        ( , , , uint256 pool1, , uint256 c1, , , , uint256 fee1) = game.getCurrentRound(T1);
        assertEq(fee0, 1 ether);
        assertEq(fee1, 5 ether);
        assertEq(pool0, 1 ether);
        assertEq(pool1, 5 ether);
        assertEq(c0, 1);
        assertEq(c1, 1);
    }

    function test_WrongStakeReverts() public {
        vm.prank(alice);
        vm.expectRevert(bytes("Wrong stake"));
        game.enterRound{value: 3 ether}(T1); // tier 1 needs exactly 5
    }

    // ---- Marketplace sink ----

    function test_BuySkin_AccruesToTreasury() public {
        game.setSkinPrice(7, 2 ether);

        vm.prank(alice);
        game.buySkin{value: 2 ether}(7);

        assertEq(game.ownsSkin(alice, 7), true, "ownership recorded");
        assertEq(game.pending(admin), 2 ether, "payment to treasury");

        vm.prank(alice);
        vm.expectRevert(bytes("Already owned"));
        game.buySkin{value: 2 ether}(7);
    }

    /// The whole point of on-chain pricing: you cannot underpay by calling the contract direct.
    function test_BuySkin_RejectsUnderpayment() public {
        game.setSkinPrice(7, 2 ether);

        vm.prank(alice);
        vm.expectRevert(bytes("Wrong price"));
        game.buySkin{value: 1 wei}(7); // the old contract happily accepted this

        assertEq(game.ownsSkin(alice, 7), false, "no ownership on a failed buy");
    }

    function test_BuySkin_RejectsUnlistedSkin() public {
        vm.prank(alice);
        vm.expectRevert(bytes("Not for sale"));
        game.buySkin{value: 5 ether}(999);
    }

    function test_SeededSkinPricesMatchFrontend() public view {
        assertEq(game.skinPrice(0), 0, "Monad OG is free / unlisted");
        assertEq(game.skinPrice(1), 3000 ether, "cowboy");
        assertEq(game.skinPrice(2), 5000 ether, "backpack");
        assertEq(game.skinPrice(3), 10000 ether, "fedora");
    }

    function test_SetSkinPrice_OnlyAdmin() public {
        vm.prank(alice);
        vm.expectRevert(bytes("Only admin"));
        game.setSkinPrice(7, 1 ether);
    }
}

// Helper: a contract that refuses incoming ETH, to prove pull-payment can't be bricked.
contract RejectEther {
    function enter(GameTournament game, uint8 tier) external {
        game.enterRound{value: game.tierFee(tier)}(tier);
    }
    // no receive/fallback that accepts value
    receive() external payable {
        revert("no ether");
    }
}
