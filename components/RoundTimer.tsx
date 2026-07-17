"use client";

import { useState, useEffect, useCallback } from "react";
import {
    useReadContract,
    useSendTransaction,
} from "thirdweb/react";
import { getContract, prepareContractCall } from "thirdweb";
import { client } from "@/lib/thirdwebClient";
import { monadTestnet } from "@/lib/monadChain";
import { GAME_TOURNAMENT_ABI } from "@/lib/contractAbi";
import { PixelEmoji } from "./PixelEmoji";

interface RoundTimerProps {
    contractAddress: string;
    tier: number;
    onRoundEnd?: () => void;
}

export function RoundTimer({ contractAddress, tier, onRoundEnd }: RoundTimerProps) {
    const [timeRemaining, setTimeRemaining] = useState<number>(0);
    const [isEnding, setIsEnding] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const contract = getContract({
        client,
        chain: monadTestnet,
        address: contractAddress,
        abi: GAME_TOURNAMENT_ABI,
    });

    // Get current round info for this tier
    const { data: roundInfo, refetch } = useReadContract({
        contract,
        method: "getCurrentRound",
        params: [tier],
    });

    const { mutateAsync: sendTransaction } = useSendTransaction();

    const isStarted = roundInfo ? Boolean(roundInfo[7]) : false;
    const playerCount = roundInfo ? Number(roundInfo[5] || 0) : 0;
    const minPlayers = roundInfo ? Number(roundInfo[8] || 2) : 2;
    /** How many more are needed to start. MIN_PLAYERS is a threshold, not a capacity. */
    const playersNeeded = Math.max(0, minPlayers - playerCount);

    // Update timer (only counts once the round has actually started)
    useEffect(() => {
        if (roundInfo && Boolean(roundInfo[7])) {
            const endTime = Number(roundInfo[2] || 0);
            const now = Math.floor(Date.now() / 1000);
            const remaining = Math.max(0, endTime - now);
            setTimeRemaining(remaining);
        } else {
            setTimeRemaining(0);
        }
    }, [roundInfo]);

    // Countdown
    useEffect(() => {
        const interval = setInterval(() => {
            setTimeRemaining((prev) => Math.max(0, prev - 1));
        }, 1000);
        return () => clearInterval(interval);
    }, []);

    // Refresh round info periodically
    useEffect(() => {
        const interval = setInterval(() => {
            refetch();
        }, 10000);
        return () => clearInterval(interval);
    }, [refetch]);

    const handleEndRound = useCallback(async () => {
        setIsEnding(true);
        setError(null);

        try {
            const rid = roundInfo ? Number(roundInfo[0] || 0) : 0;
            const tx = prepareContractCall({
                contract,
                method: "endRound",
                params: [BigInt(rid)],
            });

            await sendTransaction(tx);
            await refetch();
            onRoundEnd?.();
        } catch (err: any) {
            console.error("End round error:", err);
            setError(err.message || "Failed to end round");
        } finally {
            setIsEnding(false);
        }
    }, [contract, roundInfo, sendTransaction, refetch, onRoundEnd]);

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}:${secs.toString().padStart(2, "0")}`;
    };

    const roundId = roundInfo ? Number(roundInfo[0] || 0) : 0;
    const prizePool = roundInfo ? Number(BigInt(roundInfo[3] || 0) / BigInt(10 ** 18)) : 0;
    const isRoundEnded = roundInfo ? roundInfo[4] : false;
    // The round can only be "expired" (ready to distribute) once it has started.
    const hasTimeExpired = isStarted && timeRemaining === 0;

    return (
        <div className="pixel-panel p-5">
            <div className="text-center">
                <div className="flex items-center justify-center gap-2 mb-4">
                    <span className="font-pixel text-[8px] text-violet-300/60 tracking-widest">ROUND</span>
                    <span className="font-pixel text-[11px] text-pink-300">#{roundId}</span>
                </div>

                {/* Timer / Lobby Display */}
                {!isStarted && !isRoundEnded ? (
                    <div className="mb-4">
                        <div className="font-pixel text-sm text-green-300 mb-3"><PixelEmoji char="🎯" /> LOBBY</div>
                        {/* Headcount only — "1/2" reads as a 2-player cap, but 2 is just the
                            threshold that starts the clock. There is no upper limit. */}
                        <div className="font-pixel text-lg text-green-300">{playerCount}</div>
                        <div className="font-pixel text-[7px] text-violet-300/60 tracking-widest mt-2">
                            {playerCount === 1 ? "PLAYER" : "PLAYERS"}
                        </div>
                        <div className="font-pixelbody text-lg text-violet-100/60 leading-none mt-3">
                            {playersNeeded > 0
                                ? `Needs ${playersNeeded} more to start (min ${minPlayers})`
                                : "Round starting..."}
                        </div>
                    </div>
                ) : (
                    <div className={`font-pixel text-2xl mb-4 ${timeRemaining <= 60
                        ? "text-red-400 animate-pulse"
                        : timeRemaining <= 120
                            ? "text-orange-400"
                            : "text-white"
                        }`}>
                        {hasTimeExpired ? <span className="text-sm">TIME UP</span> : formatTime(timeRemaining)}
                    </div>
                )}

                {/* Prize Pool */}
                <div className="pixel-chip px-4 py-3 mb-4">
                    <p className="font-pixel text-[7px] text-violet-300/60 tracking-widest">PRIZE POOL</p>
                    <p className="font-pixel text-sm text-yellow-300 mt-2">{prizePool} MON</p>
                </div>

                {/* Error Message */}
                {error && (
                    <div className="mb-4 p-3 bg-red-500/20 border-[3px] border-red-500/50">
                        <p className="font-pixelbody text-base text-red-300 leading-none">❌ {error}</p>
                    </div>
                )}

                {/* End Round Button - Only show when time expired */}
                {hasTimeExpired && !isRoundEnded && (
                    <button
                        onClick={handleEndRound}
                        disabled={isEnding}
                        className={`pixel-btn w-full font-pixel text-[9px] py-3 px-4 ${isEnding ? "opacity-60 cursor-not-allowed" : ""}`}
                    >
                        {isEnding ? "DISTRIBUTING..." : <><PixelEmoji char="🏆" /> DISTRIBUTE PRIZES</>}
                    </button>
                )}

                {isRoundEnded && (
                    <div className="pixel-chip px-4 py-3">
                        <p className="font-pixel text-[8px] text-green-300 leading-relaxed">
                            <PixelEmoji char="✅" /> PRIZES DISTRIBUTED
                        </p>
                        <p className="font-pixelbody text-lg text-violet-100/60 leading-none mt-2">
                            A new round has started
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
