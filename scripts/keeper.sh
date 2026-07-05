#!/bin/bash
#
# Monad Bird keeper — keeps rounds flowing without anyone clicking buttons.
# Across all tiers it:
#   - ends started rounds whose 5-minute clock has expired (distributes / accrues prizes)
#   - cancels + refunds lobbies that never reached MIN_PLAYERS after LOBBY_TIMEOUT
#
# Anyone can run it (endRound/cancelLobby are permissionless). Needs a funded key for gas.
#
# Usage:
#   CONTRACT=0x... KEEPER_PK=0x... ./scripts/keeper.sh
# Optional env: RPC (default Monad testnet), INTERVAL seconds (default 30).
#
set -uo pipefail

RPC="${RPC:-https://testnet-rpc.monad.xyz}"
C="${CONTRACT:?set CONTRACT=0x...}"
PK="${KEEPER_PK:?set KEEPER_PK=0x...}"
INTERVAL="${INTERVAL:-30}"

SIG="getCurrentRound(uint8)(uint256,uint256,uint256,uint256,bool,uint256,uint256,bool,uint256,uint256)"

# field $1 = tier, $2 = 1-based line in the tuple output
field() {
  cast call "$C" "$SIG" "$1" --rpc-url "$RPC" | sed -n "${2}p" | awk '{print $1}'
}

echo "[keeper] watching $C every ${INTERVAL}s"
while true; do
  for tier in 0 1 2; do
    rid=$(field "$tier" 1)
    timeleft=$(field "$tier" 7)
    started=$(field "$tier" 8)
    players=$(field "$tier" 6)

    if [ "$started" = "true" ] && [ "$timeleft" = "0" ]; then
      echo "[keeper] tier $tier: ending round $rid"
      cast send "$C" "endRound(uint256)" "$rid" --private-key "$PK" --rpc-url "$RPC" >/dev/null 2>&1 \
        && echo "  -> ended" || echo "  -> endRound not ready"
    elif [ "$started" = "false" ] && [ "$players" != "0" ]; then
      deadline=$(cast call "$C" "lobbyDeadlineOf(uint256)(uint256)" "$rid" --rpc-url "$RPC" | awk '{print $1}')
      now=$(date +%s)
      if [ "$deadline" != "0" ] && [ "$now" -ge "$deadline" ]; then
        echo "[keeper] tier $tier: cancelling stuck lobby $rid (refunding $players players)"
        cast send "$C" "cancelLobby(uint256)" "$rid" --private-key "$PK" --rpc-url "$RPC" >/dev/null 2>&1 \
          && echo "  -> cancelled + refunded" || echo "  -> cancel not ready"
      fi
    fi
  done
  sleep "$INTERVAL"
done
