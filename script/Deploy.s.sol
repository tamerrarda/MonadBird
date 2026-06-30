// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "forge-std/Script.sol";
import "../contracts/GameTournament.sol";

/**
 * Deploy GameTournament to Monad Testnet.
 *
 * Usage:
 *   export PRIVATE_KEY=0x<deployer-key>
 *   forge script script/Deploy.s.sol \
 *     --rpc-url https://testnet-rpc.monad.xyz --broadcast
 *
 * The deployer becomes the contract `admin` (the wallet that submits scores).
 */
contract Deploy is Script {
    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        vm.startBroadcast(pk);
        GameTournament game = new GameTournament();
        vm.stopBroadcast();
        console2.log("GameTournament deployed at:", address(game));
    }
}
