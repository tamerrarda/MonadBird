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
            setError(err.message || "Round sonlandırma başarısız");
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
        <div className="bg-gradient-to-r from-pink-500/20 to-orange-600/20 backdrop-blur-xl rounded-2xl p-6 border border-pink-500/30 shadow-xl">
            <div className="text-center">
                <div className="flex items-center justify-center gap-2 mb-2">
                    <span className="text-pink-200/60 text-sm font-mono">ROUND</span>
                    <span className="text-xl font-bold text-pink-300 font-mono">#{roundId}</span>
                </div>

                {/* Timer / Lobby Display */}
                {!isStarted && !isRoundEnded ? (
                    <div className="mb-4">
                        <div className="text-3xl font-bold font-mono text-green-300 mb-1">🎯 LOBİ</div>
                        <div className="text-sm font-mono text-pink-200/70">
                            {playerCount}/{minPlayers} oyuncu • round dolunca başlar
                        </div>
                    </div>
                ) : (
                    <div className={`text-5xl font-bold font-mono mb-4 ${timeRemaining <= 60
                            ? "text-red-400 animate-pulse"
                            : timeRemaining <= 120
                                ? "text-orange-400"
                                : "text-white"
                        }`}>
                        {hasTimeExpired ? "⏰ SÜRE DOLDU" : formatTime(timeRemaining)}
                    </div>
                )}

                {/* Prize Pool */}
                <div className="bg-black/30 rounded-xl p-3 mb-4">
                    <p className="text-pink-200/60 text-xs font-mono mb-1">TOPLAM ÖDÜL</p>
                    <p className="text-2xl font-bold text-pink-300">{prizePool} MON</p>
                </div>

                {/* Error Message */}
                {error && (
                    <div className="mb-4 p-3 bg-red-500/20 border border-red-500/50 rounded-lg">
                        <p className="text-red-300 text-sm font-mono">❌ {error}</p>
                    </div>
                )}

                {/* End Round Button - Only show when time expired */}
                {hasTimeExpired && !isRoundEnded && (
                    <button
                        onClick={handleEndRound}
                        disabled={isEnding}
                        className={`w-full py-3 px-6 rounded-xl font-bold font-mono transition-all duration-300 ${isEnding
                                ? "bg-gradient-to-r from-yellow-500 to-orange-600 cursor-not-allowed"
                                : "bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 hover:scale-105"
                            } text-white shadow-xl`}
                    >
                        {isEnding ? (
                            <span className="flex items-center justify-center">
                                <span className="animate-spin mr-2">⚡</span>
                                DAĞITILIYOR...
                            </span>
                        ) : (
                            "🏆 ÖDÜLLERİ DAĞIT"
                        )}
                    </button>
                )}

                {isRoundEnded && (
                    <div className="bg-green-500/20 rounded-xl p-3 border border-green-500/30">
                        <p className="text-green-300 font-mono">
                            ✅ Ödüller dağıtıldı! Yeni round başladı.
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
