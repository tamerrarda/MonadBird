"use client";

import { useState, useEffect } from "react";
import { useActiveAccount, useReadContract } from "thirdweb/react";
import { getContract } from "thirdweb";
import { client } from "@/lib/thirdwebClient";
import { monadTestnet } from "@/lib/monadChain";
import { GAME_TOURNAMENT_ABI } from "@/lib/contractAbi";

interface LeaderboardProps {
    contractAddress: string;
    roundId: number;
}

interface LeaderboardEntry {
    rank: number;
    address: string;
    score: number;
    isCurrentUser: boolean;
}

export function Leaderboard({ contractAddress, roundId }: LeaderboardProps) {
    const account = useActiveAccount();
    const [entries, setEntries] = useState<LeaderboardEntry[]>([]);

    const contract = getContract({
        client,
        chain: monadTestnet,
        address: contractAddress,
        abi: GAME_TOURNAMENT_ABI,
    });

    // Fetch leaderboard for the given round
    const { data: leaderboardData, refetch } = useReadContract({
        contract,
        method: "getLeaderboard",
        params: [BigInt(roundId || 0)],
    });

    // Auto-refresh every 5 seconds
    useEffect(() => {
        const interval = setInterval(() => {
            refetch();
        }, 5000);
        return () => clearInterval(interval);
    }, [refetch]);

    // Process leaderboard data
    useEffect(() => {
        if (leaderboardData) {
            const [players, scores] = leaderboardData as [string[], bigint[]];

            const processed: LeaderboardEntry[] = players.map((player, index) => ({
                rank: index + 1,
                address: player,
                score: Number(scores[index] || 0),
                isCurrentUser: account?.address?.toLowerCase() === player.toLowerCase(),
            }));

            setEntries(processed);
        }
    }, [leaderboardData, account]);

    const getRankEmoji = (rank: number) => {
        switch (rank) {
            case 1: return "🥇";
            case 2: return "🥈";
            case 3: return "🥉";
            default: return `${rank}`;
        }
    };

    const getRankClass = (rank: number) => {
        switch (rank) {
            case 1: return "from-yellow-500/30 to-yellow-600/30 border-yellow-500/50";
            case 2: return "from-gray-400/30 to-gray-500/30 border-gray-400/50";
            case 3: return "from-orange-500/30 to-orange-600/30 border-orange-500/50";
            default: return "from-gray-700/30 to-gray-800/30 border-gray-600/30";
        }
    };

    const formatAddress = (address: string) => {
        return `${address.slice(0, 6)}...${address.slice(-4)}`;
    };

    return (
        <div className="bg-gradient-to-r from-purple-500/20 to-pink-600/20 backdrop-blur-xl rounded-2xl p-6 border border-purple-500/30 shadow-xl">
            <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-purple-300 font-mono">
                    📊 LEADERBOARD
                </h3>
                <div className="flex items-center gap-2">
                    <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></div>
                    <span className="text-green-300 text-xs font-mono">CANLI</span>
                </div>
            </div>

            {entries.length === 0 ? (
                <div className="text-center py-8">
                    <div className="text-4xl mb-3">🎮</div>
                    <p className="text-purple-200/60 text-sm font-mono">
                        Henüz skor yok. İlk siz oynayın!
                    </p>
                </div>
            ) : (
                <div className="space-y-2">
                    {entries.map((entry) => (
                        <div
                            key={entry.address}
                            className={`bg-gradient-to-r ${getRankClass(entry.rank)} rounded-xl p-3 border flex items-center justify-between transition-all duration-300 ${entry.isCurrentUser ? "ring-2 ring-violet-400 scale-105" : ""
                                }`}
                        >
                            <div className="flex items-center gap-3">
                                <span className="text-xl w-8 text-center">
                                    {getRankEmoji(entry.rank)}
                                </span>
                                <div>
                                    <p className={`font-mono text-sm ${entry.isCurrentUser ? "text-violet-300" : "text-white"
                                        }`}>
                                        {formatAddress(entry.address)}
                                        {entry.isCurrentUser && (
                                            <span className="ml-2 text-xs text-violet-400">(SEN)</span>
                                        )}
                                    </p>
                                </div>
                            </div>
                            <div className="text-right">
                                <p className="text-lg font-bold text-white font-mono">
                                    {entry.score.toLocaleString()}
                                </p>
                                <p className="text-xs text-gray-400 font-mono">PUAN</p>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <div className="mt-4 pt-4 border-t border-purple-500/20">
                <p className="text-purple-200/40 text-xs font-mono text-center">
                    Her 5 saniyede güncellenir
                </p>
            </div>
        </div>
    );
}
