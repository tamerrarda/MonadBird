"use client";

import { useState, useCallback } from "react";
import {
    useActiveAccount,
    useSendTransaction,
    useActiveWalletChain,
} from "thirdweb/react";
import { getContract, prepareContractCall, toWei } from "thirdweb";
import { client } from "@/lib/thirdwebClient";
import { monadTestnet, GAME_CONSTANTS } from "@/lib/monadChain";
import { GAME_TOURNAMENT_ABI } from "@/lib/contractAbi";
import { PixelEmoji } from "./PixelEmoji";

interface GameEntryProps {
    contractAddress: string;
    tier: number;
    entryFee: string; // MON
    prizePool: number;
    playerCount: number;
    onEntrySuccess: () => void;
}

export function GameEntry({
    contractAddress,
    tier,
    entryFee,
    prizePool,
    playerCount,
    onEntrySuccess,
}: GameEntryProps) {
    const account = useActiveAccount();
    const chain = useActiveWalletChain();
    const [isEntering, setIsEntering] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const contract = getContract({
        client,
        chain: monadTestnet,
        address: contractAddress,
        abi: GAME_TOURNAMENT_ABI,
    });

    const { mutateAsync: sendTransaction } = useSendTransaction();

    const handleEnterRound = useCallback(async () => {
        if (!account) {
            setError("Please connect your wallet");
            return;
        }
        if (chain?.id !== monadTestnet.id) {
            setError("Please switch to Monad Testnet");
            return;
        }

        setIsEntering(true);
        setError(null);

        try {
            const tx = prepareContractCall({
                contract,
                method: "enterRound",
                params: [tier],
                value: toWei(entryFee),
            });
            await sendTransaction(tx);
            onEntrySuccess();
        } catch (err: any) {
            console.error("Enter round error:", err);
            setError(err.message || "Failed to enter round");
        } finally {
            setIsEntering(false);
        }
    }, [account, chain, contract, tier, entryFee, sendTransaction, onEntrySuccess]);

    return (
        <div className="pixel-panel p-5">
            <div className="text-center mb-4">
                <h3 className="font-pixel text-[11px] text-violet-200 mb-2">JOIN ROUND</h3>
                <p className="font-pixelbody text-lg text-violet-100/70 leading-none">
                    Stake {entryFee} MON to enter the lobby.
                </p>
            </div>

            {/* Pool / players */}
            <div className="grid grid-cols-2 gap-3 mb-4">
                <div className="bg-black/40 rounded-lg p-3 border border-violet-500/20 text-center">
                    <p className="font-pixel text-[7px] text-violet-200/60 mb-1 tracking-widest">POOL</p>
                    <p className="font-pixel text-sm text-violet-300">{prizePool} MON</p>
                </div>
                <div className="bg-black/40 rounded-lg p-3 border border-purple-500/20 text-center">
                    <p className="font-pixel text-[7px] text-purple-200/60 mb-1 tracking-widest">PLAYERS</p>
                    <p className="font-pixel text-sm text-purple-300">{playerCount}</p>
                </div>
            </div>

            {/* Reward split */}
            <div className="bg-black/30 rounded-lg p-3 mb-4 border border-violet-500/10">
                <div className="flex justify-center gap-6">
                    <div className="text-center">
                        <span className="text-xl"><PixelEmoji char="🥇" /></span>
                        <p className="font-pixel text-[9px] text-yellow-300 mt-1">{GAME_CONSTANTS.REWARDS.FIRST}%</p>
                    </div>
                    <div className="text-center">
                        <span className="text-xl"><PixelEmoji char="🥈" /></span>
                        <p className="font-pixel text-[9px] text-gray-300 mt-1">{GAME_CONSTANTS.REWARDS.SECOND}%</p>
                    </div>
                    <div className="text-center">
                        <span className="text-xl"><PixelEmoji char="🥉" /></span>
                        <p className="font-pixel text-[9px] text-orange-300 mt-1">{GAME_CONSTANTS.REWARDS.THIRD}%</p>
                    </div>
                </div>
            </div>

            {error && (
                <div className="mb-3 p-2 bg-red-500/20 border border-red-500/50 rounded">
                    <p className="font-pixelbody text-base text-red-300 text-center leading-none">❌ {error}</p>
                </div>
            )}

            <button
                onClick={handleEnterRound}
                disabled={isEntering || !account}
                className={`pixel-btn w-full py-3 font-pixel text-[10px] ${(isEntering || !account) ? "opacity-60 cursor-not-allowed" : ""}`}
            >
                {isEntering ? "PROCESSING..." : !account ? "CONNECT WALLET" : `STAKE ${entryFee} MON`}
            </button>
        </div>
    );
}
