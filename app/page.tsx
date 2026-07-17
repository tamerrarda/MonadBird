"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import {
	ThirdwebProvider,
	ConnectButton,
	useActiveAccount,
	useReadContract,
	useSendTransaction,
} from "thirdweb/react";
import { getContract, prepareContractCall, toWei } from "thirdweb";
import { client } from "@/lib/thirdwebClient";
import { monadTestnet, GAME_CONSTANTS } from "@/lib/monadChain";
import { GAME_TOURNAMENT_ABI } from "@/lib/contractAbi";
import { FlappyBird } from "@/components/FlappyBird";
import { GameEntry } from "@/components/GameEntry";
import { Leaderboard } from "@/components/Leaderboard";
import { RoundTimer } from "@/components/RoundTimer";
import { Marketplace } from "@/components/Marketplace";
import { History } from "@/components/History";
import { ArcadeBackground } from "@/components/ArcadeBackground";
import { PixelEmoji } from "@/components/PixelEmoji";
import {
	GAME_CONTRACT_ADDRESS,
	ATTEMPTS_PER_ROUND,
	DEFAULT_CHARACTER,
	ZERO_ADDRESS,
	TIERS,
	DEFAULT_TIER,
} from "@/lib/appConfig";
import { DEFAULT_SKIN_ID, getActiveSkinId, getSkin, setActiveSkinId, Skin } from "@/lib/skins";

type Tab = "game" | "market" | "history";

const connectBtnStyle = {
	fontFamily: "var(--font-pixel), monospace",
	fontSize: "11px",
	background: "linear-gradient(180deg,#9a6bff,#7c3aed)",
	color: "#ffffff",
	border: "3px solid #1f0a45",
	borderRadius: "6px",
	boxShadow: "0 4px 0 #4c1d95",
	padding: "12px 18px",
};

const bigConnectBtnStyle = {
	...connectBtnStyle,
	fontSize: "16px",
	padding: "20px 28px",
	width: "100%",
	boxShadow: "0 6px 0 #4c1d95",
};

// ---------- small presentational pieces ----------

function StatChip({ icon, label, value, valueClass }: { icon: string; label: string; value: string; valueClass?: string }) {
	return (
		<div className="pixel-chip px-4 py-2 flex items-center gap-3">
			<span className="text-2xl leading-none"><PixelEmoji char={icon} /></span>
			<div>
				<p className="font-pixel text-[8px] text-violet-300/70 tracking-widest">{label}</p>
				<p className={`font-pixel text-sm mt-1 ${valueClass || "text-white"}`}>{value}</p>
			</div>
		</div>
	);
}

function Panel({ title, icon, children, className }: { title?: string; icon?: string; children: React.ReactNode; className?: string }) {
	return (
		<div className={`pixel-panel p-5 ${className || ""}`}>
			{title && (
				<div className="flex items-center gap-2 mb-4">
					{icon && <span className="text-lg leading-none"><PixelEmoji char={icon} /></span>}
					<h3 className="font-pixel text-[11px] text-violet-200 tracking-widest">{title}</h3>
				</div>
			)}
			{children}
		</div>
	);
}

function HowToItem({ icon, title, desc }: { icon: string; title: string; desc: string }) {
	return (
		<div className="flex gap-3">
			<span className="text-2xl leading-none shrink-0"><PixelEmoji char={icon} /></span>
			<div>
				<p className="font-pixel text-[9px] text-violet-300 mb-1 tracking-wide">{title}</p>
				<p className="font-pixelbody text-lg leading-none text-violet-100/70">{desc}</p>
			</div>
		</div>
	);
}

function RewardRow({ place, medal, amount, color }: { place: number; medal: string; amount: string; color: string }) {
	return (
		<div className="flex items-center justify-between bg-black/30 rounded px-3 py-2 border border-violet-500/20">
			<div className="flex items-center gap-3">
				<span className="font-pixel text-[10px] text-violet-300/50">{place}.</span>
				<span className="text-2xl leading-none"><PixelEmoji char={medal} /></span>
			</div>
			<p className={`font-pixel text-sm ${color}`}>{amount} MON</p>
		</div>
	);
}

function MiniStat({ icon, value, label, valueClass }: { icon: string; value: string; label: string; valueClass?: string }) {
	return (
		<div className="flex items-center gap-3">
			<span className="text-2xl leading-none"><PixelEmoji char={icon} /></span>
			<div>
				<p className={`font-pixel text-sm ${valueClass || "text-white"}`}>{value}</p>
				<p className="font-pixel text-[8px] text-violet-300/60 tracking-widest mt-1">{label}</p>
			</div>
		</div>
	);
}

// ---------- main ----------

function GameContent() {
	const account = useActiveAccount();
	const [tab, setTab] = useState<Tab>("game");
	const [tier, setTier] = useState<number>(DEFAULT_TIER);
	const [showToast, setShowToast] = useState(false);
	const [toastMessage, setToastMessage] = useState({ title: "", subtitle: "" });
	const [character, setCharacter] = useState<string>(DEFAULT_CHARACTER);
	const [activeSkinId, setActiveSkin] = useState<string>(DEFAULT_SKIN_ID);
	const [attemptsUsed, setAttemptsUsed] = useState(0);
	const [bestScore, setBestScore] = useState(0);
	const [submittedLocal, setSubmittedLocal] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [submitError, setSubmitError] = useState<string | null>(null);
	const [secondsLeft, setSecondsLeft] = useState(0);
	const [claiming, setClaiming] = useState(false);

	const attemptsRef = useRef(0);
	const bestRef = useRef(0);
	const submittedRef = useRef(false);
	const sessionTokenRef = useRef<string | null>(null); // current attempt's signed session
	const bestTokenRef = useRef<string | null>(null); // session that produced the best score

	const contract = getContract({
		client,
		chain: monadTestnet,
		address: GAME_CONTRACT_ADDRESS,
		abi: GAME_TOURNAMENT_ABI,
	});

	const { mutateAsync: sendTx } = useSendTransaction();

	// Current round info for the selected tier
	const { data: roundInfo, refetch: refetchRound } = useReadContract({
		contract,
		method: "getCurrentRound",
		params: [tier],
	});

	const roundId = roundInfo ? Number(roundInfo[0] || 0) : 0;
	const prizePool = roundInfo ? Number(BigInt(roundInfo[3] || 0) / BigInt(10 ** 18)) : 0;
	const playerCount = roundInfo ? Number(roundInfo[5] || 0) : 0;
	const endTime = roundInfo ? Number(roundInfo[2] || 0) : 0;
	const started = roundInfo ? Boolean(roundInfo[7]) : false;
	const minPlayers = roundInfo ? Number(roundInfo[8] || 2) : 2;
	const entryFee = TIERS[tier]?.fee || "5";
	const playersNeeded = Math.max(0, minPlayers - playerCount);

	const ridParam = BigInt(roundId || 0);
	const addrParam = account?.address || ZERO_ADDRESS;

	// Per-round player reads
	const { data: hasEntered, refetch: refetchEntry } = useReadContract({
		contract,
		method: "hasPlayerEntered",
		params: [ridParam, addrParam],
	});
	const { data: playerScore, refetch: refetchScore } = useReadContract({
		contract,
		method: "getPlayerScore",
		params: [ridParam, addrParam],
	});
	const { data: submittedOnChain, refetch: refetchSubmitted } = useReadContract({
		contract,
		method: "hasSubmitted",
		params: [ridParam, addrParam],
	});
	const { data: pendingWei, refetch: refetchPending } = useReadContract({
		contract,
		method: "pendingOf",
		params: [addrParam],
	});

	// On-chain skin ownership (paid skins: cowboy=1, backpack=2, fedora=3).
	const { data: ownsCowboy, refetch: rOwn1 } = useReadContract({ contract, method: "ownsSkin", params: [addrParam, BigInt(1)] });
	const { data: ownsBackpack, refetch: rOwn2 } = useReadContract({ contract, method: "ownsSkin", params: [addrParam, BigInt(2)] });
	const { data: ownsFedora, refetch: rOwn3 } = useReadContract({ contract, method: "ownsSkin", params: [addrParam, BigInt(3)] });
	const ownedTokenIds = [
		...(ownsCowboy ? [1] : []),
		...(ownsBackpack ? [2] : []),
		...(ownsFedora ? [3] : []),
	];
	const refetchOwned = useCallback(() => {
		rOwn1();
		rOwn2();
		rOwn3();
	}, [rOwn1, rOwn2, rOwn3]);
	const { data: leaderboardData } = useReadContract({
		contract,
		method: "getLeaderboard",
		params: [ridParam],
	});

	const pendingMon = pendingWei ? Number(pendingWei) / 1e18 : 0;
	const topScore =
		leaderboardData && (leaderboardData[1] as readonly bigint[])?.length
			? Number((leaderboardData[1] as readonly bigint[])[0])
			: 0;
	const submitted = submittedLocal || Boolean(submittedOnChain);

	const attemptsKey =
		account && roundId
			? `monadbird_attempts_${roundId}_${account.address.toLowerCase()}`
			: null;
	const attemptsLeft = submitted ? 0 : Math.max(0, ATTEMPTS_PER_ROUND - attemptsUsed);
	// Clock has run out but the round isn't settled yet: no new attempt can be submitted.
	const roundOver = started && secondsLeft === 0;

	const rewardOf = (pct: number) => {
		const v = prizePool * pct;
		return Number.isInteger(v) ? String(v) : v.toFixed(1);
	};
	const fmtClock = (s: number) =>
		`${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
	const progress = Math.min(100, Math.max(0, (secondsLeft / GAME_CONSTANTS.ROUND_DURATION) * 100));

	// Load active character skin (client-only).
	useEffect(() => {
		const id = getActiveSkinId();
		setActiveSkin(id);
		setCharacter(getSkin(id).image || DEFAULT_CHARACTER);
	}, []);

	// Reset attempt/best/submit tracking whenever the (tier, round, wallet) context changes.
	useEffect(() => {
		const used = attemptsKey ? Number(window.localStorage.getItem(attemptsKey) || "0") : 0;
		attemptsRef.current = used;
		bestRef.current = 0;
		submittedRef.current = false;
		sessionTokenRef.current = null;
		bestTokenRef.current = null;
		setAttemptsUsed(used);
		setBestScore(0);
		setSubmittedLocal(false);
	}, [attemptsKey]);

	// Seed + tick the round countdown.
	useEffect(() => {
		if (endTime) setSecondsLeft(Math.max(0, endTime - Math.floor(Date.now() / 1000)));
		else setSecondsLeft(0);
	}, [endTime]);
	useEffect(() => {
		const i = setInterval(() => setSecondsLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
		return () => clearInterval(i);
	}, []);

	// Poll round info so lobby fills / clock starts live for everyone.
	useEffect(() => {
		const i = setInterval(() => {
			refetchRound();
			refetchPending();
		}, 6000);
		return () => clearInterval(i);
	}, [refetchRound, refetchPending]);

	const showNotification = useCallback((title: string, subtitle: string) => {
		setToastMessage({ title, subtitle });
		setShowToast(true);
		setTimeout(() => setShowToast(false), 4000);
	}, []);

	// Request a fresh signed anti-cheat session at the start of each attempt. Returns false
	// when no session was issued (attempt cap reached, server down) — the caller must then
	// not start the run, since its score could never be submitted.
	const startAttempt = useCallback(async (): Promise<boolean> => {
		if (!account || !roundId) return false;
		try {
			const res = await fetch("/api/start-session", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ roundId, playerAddress: account.address }),
			});
			if (res.ok) {
				const d = await res.json();
				sessionTokenRef.current = d.token || null;
				return Boolean(d.token);
			}
			sessionTokenRef.current = null;
			const e = await res.json().catch(() => ({}));
			showNotification("Could not start", e.error || "No session issued");
			return false;
		} catch {
			sessionTokenRef.current = null;
			showNotification("Could not start", "Server unreachable");
			return false;
		}
	}, [account, roundId, showNotification]);

	// Submit the player's BEST score once for the round (single on-chain tx via admin),
	// backed by the signed session that actually produced that score.
	const submitFinal = useCallback(async (score: number) => {
		if (!account || submittedRef.current || submitting || score <= 0 || !roundId) return;
		const token = bestTokenRef.current;
		if (!token) {
			setSubmitError("No valid game session");
			showNotification("Error", "No valid game session");
			return;
		}
		submittedRef.current = true;
		setSubmittedLocal(true);
		setSubmitting(true);
		setSubmitError(null);
		try {
			const res = await fetch("/api/submit-score", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ token, score }),
			});
			if (res.ok) {
				showNotification("Score submitted!", `${score} pts (your best) written on-chain`);
				await refetchScore();
				await refetchSubmitted();
			} else {
				// Roll the guard back so the player can retry — the panel below offers a button.
				submittedRef.current = false;
				setSubmittedLocal(false);
				const e = await res.json().catch(() => ({}));
				setSubmitError(e.error || "Could not save score");
				showNotification("Error", e.error || "Could not save score");
			}
		} catch (e) {
			submittedRef.current = false;
			setSubmittedLocal(false);
			setSubmitError("Score submission failed");
			showNotification("Error", "Score submission failed");
		} finally {
			setSubmitting(false);
		}
	}, [account, roundId, submitting, showNotification, refetchScore, refetchSubmitted]);

	// Each finished attempt updates the best (and remembers the session that produced it);
	// the 3rd attempt auto-submits.
	const handleAttemptEnd = useCallback((score: number) => {
		if (!attemptsKey) return;
		attemptsRef.current = Math.min(ATTEMPTS_PER_ROUND, attemptsRef.current + 1);
		const s = Math.floor(score);
		if (s > bestRef.current) {
			bestRef.current = s;
			bestTokenRef.current = sessionTokenRef.current;
		}
		setAttemptsUsed(attemptsRef.current);
		setBestScore(bestRef.current);
		window.localStorage.setItem(attemptsKey, String(attemptsRef.current));
		if (attemptsRef.current >= ATTEMPTS_PER_ROUND) {
			submitFinal(bestRef.current);
		}
	}, [attemptsKey, submitFinal]);

	// The round clock is authoritative: once it runs out no further score can land on-chain
	// (submitScore reverts after endRound). Push the best score up before that happens rather
	// than letting the player's stake go to waste.
	useEffect(() => {
		if (started && secondsLeft === 0 && bestRef.current > 0 && !submittedRef.current) {
			submitFinal(bestRef.current);
		}
	}, [started, secondsLeft, submitFinal]);

	const handleEntrySuccess = useCallback(() => {
		showNotification("Joined the lobby!", `${ATTEMPTS_PER_ROUND} attempts - your best score counts`);
		refetchEntry();
		refetchRound();
	}, [showNotification, refetchEntry, refetchRound]);

	const handleClaim = useCallback(async () => {
		if (!account || pendingMon <= 0) return;
		setClaiming(true);
		try {
			const tx = prepareContractCall({ contract, method: "claim", params: [] });
			await sendTx(tx);
			showNotification("Prize claimed!", `${pendingMon.toFixed(2)} MON sent to your wallet`);
			await refetchPending();
		} catch (e: any) {
			showNotification("Error", e?.message || "Claim failed");
		} finally {
			setClaiming(false);
		}
	}, [account, pendingMon, contract, sendTx, showNotification, refetchPending]);

	const handleSkinChange = useCallback((skinId: string) => {
		setActiveSkin(skinId);
		setCharacter(getSkin(skinId).image || DEFAULT_CHARACTER);
	}, []);

	// Buy a priced skin on-chain (MON sink → treasury), then equip it.
	const handleBuySkin = useCallback(async (skin: Skin) => {
		if (!account) {
			showNotification("Error", "Connect your wallet first");
			return;
		}
		if (!skin.priceMon || skin.priceMon <= 0) return;
		try {
			const tx = prepareContractCall({
				contract,
				method: "buySkin",
				params: [BigInt(skin.tokenId)],
				value: toWei(String(skin.priceMon)),
			});
			await sendTx(tx);
			setActiveSkinId(skin.id);
			setActiveSkin(skin.id);
			setCharacter(skin.image || DEFAULT_CHARACTER);
			showNotification("Purchased!", `${skin.name} is yours now`);
			refetchOwned();
		} catch (e: any) {
			showNotification("Error", e?.message || "Purchase failed");
		}
	}, [account, contract, sendTx, showNotification, refetchOwned]);

	return (
		<main className="arcade-bg min-h-screen relative">
			<ArcadeBackground />

			{/* Toast */}
			{showToast && (
				<div className="fixed top-6 right-6 z-50 animate-slide-in">
					<div className="pixel-panel px-6 py-4 flex items-center max-w-sm">
						<span className="text-2xl"><PixelEmoji char="🎮" /></span>
						<div className="ml-3">
							<p className="font-pixel text-[10px] text-violet-100 leading-relaxed">{toastMessage.title}</p>
							<p className="font-pixelbody text-lg text-violet-200/80 leading-none mt-1">{toastMessage.subtitle}</p>
						</div>
						<button onClick={() => setShowToast(false)} className="font-pixel text-[10px] text-white/70 hover:text-white ml-5 p-1 hover:bg-white/10">X</button>
					</div>
				</div>
			)}

			<div className="container mx-auto px-6 py-6 relative z-10 max-w-7xl">
				{/* ===== Top stat bar ===== */}
				<div className="flex flex-wrap items-center justify-between gap-3 mb-8">
					<div className="flex flex-wrap items-center gap-3">
						<StatChip icon="🪙" label="PRIZE POOL" value={`${prizePool} MON`} valueClass="text-yellow-300" />
						<StatChip icon="👥" label="PLAYERS" value={String(playerCount)} valueClass="text-sky-300" />
					</div>
					<div className="flex items-center gap-3">
						<StatChip
							icon={started ? "⏱️" : "🎯"}
							label={started ? "ROUND ENDS" : "LOBBY"}
							value={started ? fmtClock(secondsLeft) : playersNeeded > 0 ? `NEED ${playersNeeded}` : "STARTING"}
							valueClass={started ? "text-orange-300" : "text-green-300"}
						/>
						<ConnectButton client={client} chain={monadTestnet} connectButton={{ label: "Connect Wallet", style: connectBtnStyle }} />
					</div>
				</div>

				{/* ===== Title ===== */}
				<div className="text-center mb-5">
					<h1 className="pixel-title text-4xl sm:text-6xl md:text-7xl mb-4">MONAD BIRD</h1>
					<p className="font-pixel text-[9px] sm:text-[11px] text-violet-300/70 tracking-wide">
						{entryFee} MON Stake <span className="text-violet-500">•</span> 5 Minute Round{" "}
						<span className="text-violet-500">•</span> {ATTEMPTS_PER_ROUND} Attempts{" "}
						<span className="text-violet-500">•</span> Top 3 Win
					</p>
				</div>

				{/* ===== Tabs ===== */}
				<div className="flex justify-center gap-3 mb-6 flex-wrap">
					{(["game", "market", "history"] as Tab[]).map((t) => (
						<button key={t} onClick={() => setTab(t)} className={`pixel-btn font-pixel text-[10px] px-5 py-3 ${tab === t ? "" : "pixel-btn--ghost"}`}>
							{t === "game" ? "GAME" : t === "market" ? "MARKET" : "HISTORY"}
						</button>
					))}
				</div>

				{/* ===== Room (tier) selector ===== */}
				{tab === "game" && (
					<div className="flex justify-center items-center gap-3 mb-6">
						<span className="font-pixel text-[8px] text-violet-300/60 tracking-widest mr-1">ROOM:</span>
						{TIERS.map((tr) => (
							<button
								key={tr.id}
								onClick={() => setTier(tr.id)}
								className={`pixel-btn font-pixel text-[9px] px-4 py-2 ${tier === tr.id ? "" : "pixel-btn--ghost"}`}
							>
								{tr.label}
							</button>
						))}
					</div>
				)}

				{/* ===== Claim banner ===== */}
				{account && pendingMon > 0 && (
					<div className="mb-6 flex justify-center">
						<div className="pixel-panel px-5 py-3 flex items-center gap-4">
							<span className="font-pixel text-[10px] text-green-300">CLAIMABLE: {pendingMon.toFixed(2)} MON</span>
							<button onClick={handleClaim} disabled={claiming} className={`pixel-btn font-pixel text-[9px] px-4 py-2 ${claiming ? "opacity-60" : ""}`}>
								{claiming ? "CLAIMING..." : "CLAIM PRIZE"}
							</button>
						</div>
					</div>
				)}

				{/* ===== MARKET ===== */}
				{tab === "market" && <Marketplace activeSkinId={activeSkinId} onSkinChange={handleSkinChange} onNotify={showNotification} onBuy={handleBuySkin} ownedTokenIds={ownedTokenIds} />}

				{/* ===== HISTORY ===== */}
				{tab === "history" && <History />}

				{/* ===== GAME ===== */}
				{tab === "game" && (
					<div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
						{/* LEFT */}
						<div className="lg:col-span-3 space-y-6">
							{account ? (
								<>
									<RoundTimer
										contractAddress={GAME_CONTRACT_ADDRESS}
										tier={tier}
										onRoundEnd={() => {
											showNotification("Round over!", "Prizes distributed - you can claim now");
											refetchEntry();
											refetchScore();
											refetchRound();
											refetchPending();
										}}
									/>
									{!hasEntered && (
										<GameEntry
											contractAddress={GAME_CONTRACT_ADDRESS}
											tier={tier}
											entryFee={entryFee}
											prizePool={prizePool}
											playerCount={playerCount}
											onEntrySuccess={handleEntrySuccess}
										/>
									)}
								</>
							) : (
								<Panel title="HOW TO PLAY" icon="🎮">
									<div className="space-y-5">
										<HowToItem icon="🐦" title="FLAPPY STYLE" desc="Fly through the pipes and survive!" />
										<HowToItem icon="⚡" title="5 MINUTE ROUND" desc="Starts at 2 players. No limit - more can join while it runs." />
										<HowToItem icon="💎" title="PICK A ROOM" desc="Join the 1 / 5 / 25 MON rooms." />
										<HowToItem icon="🏆" title="WIN PRIZES" desc="Top 3 players claim the prize pool!" />
									</div>
								</Panel>
							)}
						</div>

						{/* CENTER */}
						<div className="lg:col-span-6">
							<div className="relative flex justify-center mb-2">
								<div className="mascot-halo absolute w-56 h-56 rounded-full" />
								{/* eslint-disable-next-line @next/next/no-img-element */}
								<img src={character} alt="Monad Bird" className="mascot-pixel relative w-44 h-44 object-contain" draggable={false} />
							</div>

							{!account ? (
								<Panel className="text-center">
									<div className="text-5xl mb-3"><PixelEmoji char="🔗" /></div>
									<h2 className="pixel-title text-xl sm:text-2xl mb-3">CONNECT WALLET</h2>
									<p className="font-pixelbody text-xl text-violet-100/70 leading-none mb-6">
										Connect to Monad Testnet, join the game and win prizes!
									</p>
									<ConnectButton client={client} chain={monadTestnet} connectButton={{ label: "CONNECT WALLET", style: bigConnectBtnStyle }} />
									<div className="mt-6 flex items-center justify-center gap-2">
										<span className="w-2.5 h-2.5 bg-green-400 rounded-full animate-pulse" />
										<span className="font-pixel text-[9px] text-green-300">
											{started
												? `${playerCount} PLAYERS IN GAME`
												: `${playerCount} ${playerCount === 1 ? "PLAYER" : "PLAYERS"} IN LOBBY`}
										</span>
									</div>
									<div className="mt-3 flex gap-1">
										{Array.from({ length: 12 }).map((_, i) => {
											const filled = started
												? i < Math.round((progress / 100) * 12)
												: i < Math.round((Math.min(playerCount, minPlayers) / minPlayers) * 12);
											return <div key={i} className={`h-3 flex-1 rounded-sm ${filled ? "bg-violet-400" : "bg-violet-900/60"}`} />;
										})}
									</div>
									<p className="font-pixel text-[8px] text-violet-300/60 mt-3 tracking-widest">
										{started ? (
											<>ROUND ENDS IN <span className="text-orange-300 text-[10px]">{fmtClock(secondsLeft)}</span></>
										) : playersNeeded > 0 ? (
											<>NEED <span className="text-green-300 text-[10px]">{playersNeeded}</span> MORE TO START</>
										) : "ROUND STARTING..."}
									</p>
								</Panel>
							) : !hasEntered ? (
								<Panel className="text-center min-h-[320px] flex flex-col items-center justify-center">
									<div className="text-6xl mb-4"><PixelEmoji char="🔒" /></div>
									<h3 className="font-pixel text-[12px] text-violet-200 mb-3">GAME LOCKED</h3>
									<p className="font-pixelbody text-xl text-violet-100/60 leading-none">
										Stake {entryFee} MON on the left to play.
									</p>
								</Panel>
							) : !started ? (
								<Panel className="text-center min-h-[320px] flex flex-col items-center justify-center">
									<div className="flex items-center justify-center gap-2 mb-4">
										<span className="w-3 h-3 bg-green-400 rounded-full animate-pulse" />
										<span className="font-pixel text-[11px] text-green-300">IN LOBBY</span>
									</div>
									<h3 className="font-pixel text-[12px] text-violet-200 mb-4">WAITING FOR PLAYERS</h3>
									{/* Show the headcount on its own: "1/2" reads as a 2-player cap, but 2 is only
									    the threshold to start — a round takes any number of players. */}
									<p className="font-pixel text-3xl text-green-300">{playerCount}</p>
									<p className="font-pixel text-[8px] text-violet-300/60 tracking-widest mt-2">
										{playerCount === 1 ? "PLAYER IN LOBBY" : "PLAYERS IN LOBBY"}
									</p>
									<p className="font-pixelbody text-xl text-violet-100/70 leading-none mt-4">
										{playersNeeded > 0
											? `Needs ${playersNeeded} more to start (min ${minPlayers})`
											: "Round starting..."}
									</p>
									<p className="font-pixelbody text-lg text-violet-100/40 leading-none mt-2">
										No player limit - the more join, the bigger the pool.
									</p>
								</Panel>
							) : submitted ? (
								<Panel className="text-center min-h-[320px] flex flex-col items-center justify-center">
									<div className="text-6xl mb-4"><PixelEmoji char="✅" /></div>
									<h3 className="font-pixel text-[12px] text-violet-200 mb-3">SCORE SUBMITTED</h3>
									<p className="font-pixel text-3xl text-violet-300 mt-2">{Number(playerScore || bestScore || 0).toLocaleString()}</p>
									<p className="font-pixelbody text-lg text-violet-100/60 mt-3 leading-none">
										You are on the leaderboard - claim your prize when the round ends.
									</p>
								</Panel>
							) : roundOver ? (
								<Panel className="text-center min-h-[320px] flex flex-col items-center justify-center">
									<div className="text-6xl mb-4"><PixelEmoji char="⏰" /></div>
									<h3 className="font-pixel text-[12px] text-violet-200 mb-3">ROUND TIME IS UP</h3>
									<p className="font-pixelbody text-xl text-violet-100/70 leading-none">
										No time left for another attempt. Join a new lobby once prizes are distributed.
									</p>
									{bestScore > 0 && (
										<p className="font-pixel text-2xl text-violet-300 mt-4">BEST: {bestScore.toLocaleString()}</p>
									)}
								</Panel>
							) : attemptsLeft > 0 ? (
								<div>
									<FlappyBird
										onGameComplete={() => {}}
										onTokensEarned={handleAttemptEnd}
										onCoinsCollected={() => {}}
										onAttemptStart={startAttempt}
										characterSrc={character}
										attemptsLeft={attemptsLeft}
									/>
									{bestScore > 0 && (
										<div className="mt-3 pixel-panel px-4 py-3 flex items-center justify-between">
											<span className="font-pixel text-[9px] text-violet-200">BEST: <span className="text-violet-300">{bestScore.toLocaleString()}</span> • ATTEMPT {attemptsUsed}/{ATTEMPTS_PER_ROUND}</span>
											<button onClick={() => submitFinal(bestRef.current)} className="pixel-btn font-pixel text-[9px] px-4 py-2">FINISH &amp; SUBMIT</button>
										</div>
									)}
								</div>
							) : (
								<Panel className="text-center min-h-[320px] flex flex-col items-center justify-center">
									<div className="text-6xl mb-4"><PixelEmoji char={submitError ? "⚠️" : "⏳"} /></div>
									<h3 className="font-pixel text-[12px] text-violet-200 mb-3">
										{submitError ? "SUBMISSION FAILED" : "SUBMITTING SCORE..."}
									</h3>
									<p className="font-pixel text-2xl text-violet-300 mt-2">{bestScore.toLocaleString()}</p>
									{submitError && (
										<>
											<p className="font-pixelbody text-lg text-red-300/80 mt-3 leading-none">{submitError}</p>
											<button
												onClick={() => submitFinal(bestRef.current)}
												disabled={submitting}
												className={`pixel-btn font-pixel text-[9px] px-5 py-3 mt-4 ${submitting ? "opacity-60" : ""}`}
											>
												{submitting ? "SUBMITTING..." : "TRY AGAIN"}
											</button>
										</>
									)}
								</Panel>
							)}
						</div>

						{/* RIGHT */}
						<div className="lg:col-span-3 space-y-6">
							<Panel title="TOP 3 PRIZES" icon="🏆">
								<div className="space-y-2">
									<RewardRow place={1} medal="🥇" amount={rewardOf(0.5)} color="text-yellow-300" />
									<RewardRow place={2} medal="🥈" amount={rewardOf(0.3)} color="text-gray-200" />
									<RewardRow place={3} medal="🥉" amount={rewardOf(0.2)} color="text-orange-300" />
								</div>
							</Panel>

							<Panel>
								<div className="space-y-4">
									<MiniStat icon="🟢" value={String(playerCount)} label="PLAYERS" valueClass="text-green-300" />
									<MiniStat icon="🔥" value={`#${roundId}`} label="ROUND" valueClass="text-pink-300" />
									<MiniStat icon="📈" value={topScore.toLocaleString()} label="TOP SCORE" valueClass="text-violet-300" />
								</div>
							</Panel>

							{account && <Leaderboard contractAddress={GAME_CONTRACT_ADDRESS} roundId={roundId} />}
						</div>
					</div>
				)}
			</div>
		</main>
	);
}

export default function Home() {
	return (
		<ThirdwebProvider>
			<GameContent />
		</ThirdwebProvider>
	);
}
