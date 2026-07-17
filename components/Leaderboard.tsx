"use client";

import { useState, useEffect } from "react";
import { useActiveAccount, useReadContract } from "thirdweb/react";
import { getContract } from "thirdweb";
import { client } from "@/lib/thirdwebClient";
import { monadTestnet } from "@/lib/monadChain";
import { GAME_TOURNAMENT_ABI } from "@/lib/contractAbi";
import { PixelEmoji } from "./PixelEmoji";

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
            case 1: return "bg-yellow-500/15 border-yellow-500/50";
            case 2: return "bg-gray-400/15 border-gray-400/50";
            case 3: return "bg-orange-500/15 border-orange-500/50";
            default: return "bg-black/30 border-violet-500/20";
        }
    };

    const formatAddress = (address: string) => {
        return `${address.slice(0, 6)}...${address.slice(-4)}`;
    };

    return (
        <div className="pixel-panel p-5">
            <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                    <span className="text-lg leading-none"><PixelEmoji char="📊" /></span>
                    <h3 className="font-pixel text-[11px] text-violet-200 tracking-widest">LEADERBOARD</h3>
                </div>
                <div className="flex items-center gap-2">
                    <span className="w-2 h-2 bg-green-400 animate-pulse" />
                    <span className="font-pixel text-[7px] text-green-300 tracking-widest">LIVE</span>
                </div>
            </div>

            {entries.length === 0 ? (
                <div className="text-center py-8">
                    <p className="font-pixelbody text-lg text-violet-100/60 leading-none">
                        No scores yet. Be the first!
                    </p>
                </div>
            ) : (
                <div className="space-y-2">
                    {entries.map((entry) => (
                        <div
                            key={entry.address}
                            className={`${getRankClass(entry.rank)} px-3 py-2 border-2 flex items-center justify-between ${entry.isCurrentUser ? "ring-2 ring-violet-400" : ""
                                }`}
                        >
                            <div className="flex items-center gap-3">
                                <span className="text-lg w-7 text-center leading-none">
                                    <PixelEmoji char={getRankEmoji(entry.rank)} />
                                </span>
                                <p className={`font-pixelbody text-lg leading-none ${entry.isCurrentUser ? "text-violet-300" : "text-white"
                                    }`}>
                                    {formatAddress(entry.address)}
                                    {entry.isCurrentUser && (
                                        <span className="ml-2 font-pixel text-[7px] text-violet-400">(YOU)</span>
                                    )}
                                </p>
                            </div>
                            <div className="text-right">
                                <p className="font-pixel text-[11px] text-white">
                                    {entry.score.toLocaleString()}
                                </p>
                                <p className="font-pixel text-[6px] text-violet-300/50 tracking-widest mt-1">PTS</p>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <div className="mt-4 pt-3 border-t-2 border-violet-500/20">
                <p className="font-pixel text-[7px] text-violet-300/40 tracking-widest text-center">
                    UPDATES EVERY 5 SECONDS
                </p>
            </div>
        </div>
    );
}
