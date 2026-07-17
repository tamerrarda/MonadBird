"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { AudioManager } from "./AudioManager";
import { DEFAULT_CHARACTER } from "@/lib/appConfig";
import { PixelEmoji } from "./PixelEmoji";

interface FlappyBirdProps {
	onGameComplete: (time: number) => void;
	onTokensEarned: (score: number) => void;
	onCoinsCollected: (coins: number) => void;
	/** Character sprite shown as the player. Defaults to the Monad character. */
	characterSrc?: string;
	/** Remaining play attempts in the current round (best score counts). */
	attemptsLeft?: number;
	/**
	 * Called when a new attempt begins — fetches the signed anti-cheat session.
	 * Resolving false means no session was issued, so the run must not start.
	 */
	onAttemptStart?: () => Promise<boolean>;
}

/**
 * Difficulty curve. Every lever ramps linearly with the player's score, so the run starts
 * gentle and keeps tightening instead of flattening out. Tune the constants here — nothing
 * else in the game reads these numbers directly.
 *
 * Landmarks along the curve: ~3000 plays as "hard", and BRUTAL_SCORE is where every lever
 * reaches its hardest value and stays there.
 */
const BRUTAL_SCORE = 6000;

const PIPE_SPEED_EASY = 2.5;
const PIPE_SPEED_BRUTAL = 8;
/** Vertical opening. Must stay well clear of BIRD_SIZE (50) or the gap is impassable. */
const PIPE_GAP_EASY = 210;
const PIPE_GAP_BRUTAL = 130;
/** Horizontal distance between consecutive pipes. */
const PIPE_SPACING_EASY = 430;
const PIPE_SPACING_BRUTAL = 300;

/** Pipe rim geometry. Must match `.game-pipe__lip` in globals.css — the collision test and
 *  the drawn rim have to agree, or the bird clips a visible edge without crashing. */
const LIP_OVERHANG = 6;
const LIP_HEIGHT = 18;

/** 0 → easiest, 1 → hardest. Linear in score, clamped at BRUTAL_SCORE. */
function difficultyAt(score: number): number {
	return Math.min(1, Math.max(0, score / BRUTAL_SCORE));
}

const lerp = (from: number, to: number, d: number) => from + (to - from) * d;

const pipeSpeedAt = (d: number) => lerp(PIPE_SPEED_EASY, PIPE_SPEED_BRUTAL, d);
const pipeGapAt = (d: number) => lerp(PIPE_GAP_EASY, PIPE_GAP_BRUTAL, d);
const pipeSpacingAt = (d: number) => lerp(PIPE_SPACING_EASY, PIPE_SPACING_BRUTAL, d);

/** Score readout in the game header. Pixel type, square panel — no rounded glass. */
function HeadStat({ label, value, valueClass }: { label: string; value: string; valueClass: string }) {
	return (
		<div className="pixel-chip px-4 py-2 flex-1 text-center">
			<p className="font-pixel text-[7px] text-violet-300/60 tracking-widest">{label}</p>
			<p className={`font-pixel text-sm mt-1 ${valueClass}`}>{value}</p>
		</div>
	);
}

interface Pipe {
	id: number;
	x: number;
	topHeight: number;
	bottomY: number;
	width: number;
	passed: boolean;
}

interface Coin {
	id: number;
	x: number;
	y: number;
	width: number;
	height: number;
	collected: boolean;
}

interface Particle {
	id: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	life: number;
	type: "normal" | "explosion" | "sparkle";
	size: number;
}

export function FlappyBird({
	onGameComplete,
	onTokensEarned,
	onCoinsCollected,
	characterSrc = DEFAULT_CHARACTER,
	attemptsLeft,
	onAttemptStart,
}: FlappyBirdProps) {
	const [gameState, setGameState] = useState<
		"waiting" | "playing" | "finished" | "crashed"
	>("waiting");
	const [birdY, setBirdY] = useState(300);
	const [birdVelocity, setBirdVelocity] = useState(0);
	const [pipes, setPipes] = useState<Pipe[]>([]);
	const [coins, setCoins] = useState<Coin[]>([]);
	const [particles, setParticles] = useState<Particle[]>([]);
	const [score, setScore] = useState(0);
	const [time, setTime] = useState(0);
	const [pipeSpeed, setPipeSpeed] = useState(PIPE_SPEED_EASY);
	const [pipeId, setPipeId] = useState(0);
	const [coinId, setCoinId] = useState(0);
	const [particleId, setParticleId] = useState(0);
	const [coinsCollected, setCoinsCollected] = useState(0);
	const [rewardsDistributed, setRewardsDistributed] = useState(false);

	const gameLoopRef = useRef<number>();
	const startingRef = useRef<boolean>(false);
	const lastTimeRef = useRef<number>(0);
	const rewardsDistributedRef = useRef<boolean>(false);
	const birdYRef = useRef<number>(300);
	const birdVelocityRef = useRef<number>(0);
	const pipesRef = useRef<Pipe[]>([]);
	const coinsRef = useRef<Coin[]>([]);
	const pipeSpeedRef = useRef<number>(PIPE_SPEED_EASY);
	const scoreRef = useRef<number>(0);
	// Fractional score accumulator. Points must accrue as a real number: flooring the
	// per-frame delta instead would award 0 on any display faster than ~60Hz.
	const scoreAccRef = useRef<number>(0);
	const timeRef = useRef<number>(0);
	const pipeIdRef = useRef<number>(0);
	const coinIdRef = useRef<number>(0);
	const coinsCollectedRef = useRef<number>(0);

	const GAME_WIDTH = 800;
	const GAME_HEIGHT = 600;
	const BIRD_SIZE = 50;
	const PIPE_WIDTH = 60;
	const COIN_SIZE = 25;

	const GRAVITY = 0.4;
	const JUMP_FORCE = -7;
	const GROUND_Y = GAME_HEIGHT - 50;

	const startGame = useCallback(async () => {
		// Guard against double-start (space mashing / double tap): each start consumes one of
		// the player's three server-side attempts, so firing twice would burn an extra one.
		if (startingRef.current) return;
		startingRef.current = true;
		try {
			// Wait for the anti-cheat session before playing — a run without one can never be
			// submitted, so starting anyway would waste the attempt.
			if (onAttemptStart) {
				const ok = await onAttemptStart();
				if (!ok) return;
			}
		} finally {
			startingRef.current = false;
		}

		setGameState("playing");
		setScore(0);
		setTime(0);
		setBirdY(GAME_HEIGHT / 2);
		setBirdVelocity(0);
		setPipes([]);
		setCoins([]);
		setParticles([]);
		setPipeSpeed(PIPE_SPEED_EASY);
		setPipeId(0);
		setCoinId(0);
		setParticleId(0);
		setCoinsCollected(0);
		setRewardsDistributed(false);
		rewardsDistributedRef.current = false;
		// 0 = "no previous frame yet"; the first game loop tick seeds it from the
		// requestAnimationFrame clock (which is not the same timebase as Date.now()).
		lastTimeRef.current = 0;

		birdYRef.current = GAME_HEIGHT / 2;
		birdVelocityRef.current = 0;
		pipesRef.current = [];
		coinsRef.current = [];
		pipeSpeedRef.current = PIPE_SPEED_EASY;
		scoreRef.current = 0;
		scoreAccRef.current = 0;
		timeRef.current = 0;
		pipeIdRef.current = 0;
		coinIdRef.current = 0;
		coinsCollectedRef.current = 0;
	}, [onAttemptStart]);

	const jump = useCallback(() => {
		if (gameState !== "playing") return;
		setBirdVelocity(JUMP_FORCE);
		birdVelocityRef.current = JUMP_FORCE;

		if (window.audioOnJump) {
			window.audioOnJump();
		}
	}, [gameState]);

	const createParticles = useCallback(
		(
			x: number,
			y: number,
			count: number = 5,
			type: "normal" | "explosion" | "sparkle" = "normal",
		) => {
			const newParticles: Particle[] = [];
			for (let i = 0; i < count; i++) {
				const isExplosion = type === "explosion";
				const isEnergyTrail = type === "sparkle";

				newParticles.push({
					id: particleId + i,
					x: x + Math.random() * 20 - 10,
					y: y + Math.random() * 20 - 10,
					vx: isEnergyTrail
						? -(Math.random() * 4 + 2)
						: (Math.random() - 0.5) * (isExplosion ? 8 : 6),
					vy: (Math.random() - 0.5) * (isExplosion ? 8 : isEnergyTrail ? 3 : 6),
					life: isExplosion ? 45 : isEnergyTrail ? 25 : 40,
					type: type,
					size: isExplosion
						? Math.random() * 8 + 4
						: isEnergyTrail
							? Math.random() * 4 + 2
							: Math.random() * 6 + 3,
				});
			}
			setParticles((prev) => [...prev, ...newParticles]);
			setParticleId((prev) => prev + count);
		},
		[particleId],
	);

	const triggerCrashState = useCallback(() => {
		console.log("💥 Game crashed, triggering score submission...");
		setGameState("crashed");

		if (!rewardsDistributedRef.current) {
			const finalScore = scoreRef.current;
			console.log("🎮 Submitting score:", finalScore);

			onGameComplete(timeRef.current);
			onCoinsCollected(coinsCollectedRef.current);
			onTokensEarned(finalScore);
			setRewardsDistributed(true);
			rewardsDistributedRef.current = true;
		}
	}, [onGameComplete, onCoinsCollected, onTokensEarned]);

	const checkCollision = useCallback(
		(birdX: number, birdY: number, birdSize: number, pipe: Pipe) => {
			const birdLeft = birdX;
			const birdRight = birdX + birdSize;
			const birdTop = birdY;
			const birdBottom = birdY + birdSize;

			const hits = (l: number, t: number, r: number, b: number) =>
				birdRight > l && birdLeft < r && birdBottom > t && birdTop < b;

			// The rims stick out past the tube, so they need their own wider test — testing the
			// tube alone would let the bird visibly clip a rim and fly on.
			const lipLeft = pipe.x - LIP_OVERHANG;
			const lipRight = pipe.x + pipe.width + LIP_OVERHANG;

			return (
				hits(pipe.x, 0, pipe.x + pipe.width, pipe.topHeight) ||
				hits(pipe.x, pipe.bottomY, pipe.x + pipe.width, GAME_HEIGHT) ||
				hits(lipLeft, pipe.topHeight - LIP_HEIGHT, lipRight, pipe.topHeight) ||
				hits(lipLeft, pipe.bottomY, lipRight, pipe.bottomY + LIP_HEIGHT)
			);
		},
		[],
	);

	const checkCoinCollision = useCallback(
		(birdX: number, birdY: number, birdSize: number, coin: Coin) => {
			const birdLeft = birdX;
			const birdRight = birdX + birdSize;
			const birdTop = birdY;
			const birdBottom = birdY + birdSize;

			const coinLeft = coin.x;
			const coinRight = coin.x + coin.width;
			const coinTop = coin.y;
			const coinBottom = coin.y + coin.height;

			return !(
				birdLeft > coinRight ||
				birdRight < coinLeft ||
				birdTop > coinBottom ||
				birdBottom < coinTop
			);
		},
		[],
	);

	const checkPipeOverlap = useCallback(
		(newPipe: Pipe, existingPipes: Pipe[], minSpacing: number) => {
			return existingPipes.some((pipe) => {
				if (Math.abs(newPipe.x - pipe.x) < minSpacing) return true;
				return false;
			});
		},
		[],
	);

	const isPipePositionSafe = useCallback((pipe: Pipe) => {
		const gapSize = pipe.bottomY - pipe.topHeight;
		// Absolute floor only — the gap itself is set by the difficulty curve. A fixed
		// threshold here (e.g. 180) would silently reject every pipe once the curve tightened
		// past it, and a board with no pipes is easier, not harder.
		if (gapSize < BIRD_SIZE * 2) return false;
		if (pipe.topHeight < 60 || pipe.bottomY > GAME_HEIGHT - 80) return false;
		return true;
	}, []);

	const gameLoop = useCallback(
		(currentTime: number) => {
			if (gameState !== "playing") return;

			if (lastTimeRef.current === 0) {
				lastTimeRef.current = currentTime;
				gameLoopRef.current = requestAnimationFrame(gameLoop);
				return;
			}

			const deltaTime = Math.max(0, currentTime - lastTimeRef.current);
			lastTimeRef.current = currentTime;
			const clampedDeltaTime = Math.min(deltaTime, 100);

			timeRef.current = Math.max(0, timeRef.current + clampedDeltaTime);
			scoreAccRef.current = Math.max(0, scoreAccRef.current + clampedDeltaTime / 16);
			scoreRef.current = Math.floor(scoreAccRef.current);
			setTime(timeRef.current);
			setScore(scoreRef.current);

			// Difficulty is derived from the score every frame rather than nudged by a counter:
			// monotonic, frame-rate independent, and it never plateaus mid-run. Computed before
			// the pipes move so speed and spawn geometry agree on the same value.
			const difficulty = difficultyAt(scoreRef.current);
			pipeSpeedRef.current = pipeSpeedAt(difficulty);
			setPipeSpeed(pipeSpeedRef.current);

			const newVelocity = birdVelocityRef.current + (GRAVITY * clampedDeltaTime / 16);
			birdVelocityRef.current = newVelocity;
			setBirdVelocity(newVelocity);

			const newY = birdYRef.current + (newVelocity * clampedDeltaTime / 16);
			birdYRef.current = newY;
			setBirdY(newY);

			if (newY + BIRD_SIZE > GROUND_Y) {
				triggerCrashState();
				return;
			}

			if (newY < 0) {
				birdVelocityRef.current = 0;
				setBirdVelocity(0);
				birdYRef.current = 0;
				setBirdY(0);
			}

			setParticles((prev) => {
				const updated = prev
					.map((particle) => ({
						...particle,
						x: particle.x + particle.vx,
						y: particle.y + particle.vy,
						life: particle.life - 1,
					}))
					.filter((particle) => particle.life > 0 && particle.y < GAME_HEIGHT);
				return updated.slice(0, 50);
			});

			pipesRef.current = pipesRef.current
				.map((pipe) => ({
					...pipe,
					x: pipe.x - (pipeSpeedRef.current * clampedDeltaTime / 16),
				}))
				.filter((pipe) => pipe.x + pipe.width > -50);

			pipesRef.current.forEach((pipe) => {
				if (!pipe.passed && pipe.x + pipe.width < 100) {
					pipe.passed = true;
					scoreAccRef.current += 10;
					scoreRef.current = Math.floor(scoreAccRef.current);
					setScore(scoreRef.current);
				}
			});

			pipesRef.current = pipesRef.current.slice(0, 6);
			setPipes([...pipesRef.current]);

			coinsRef.current = coinsRef.current
				.map((coin) => ({
					...coin,
					x: coin.x - (pipeSpeedRef.current * clampedDeltaTime / 16),
				}))
				.filter((coin) => coin.x + coin.width > -50);
			setCoins([...coinsRef.current]);

			// Spawn chance is scaled by the frame delta so pipe density doesn't double on a
			// 120Hz display. Real spacing is governed by minSpacing below, not by this roll.
			if (Math.random() < 0.018 * (clampedDeltaTime / 16) && pipesRef.current.length < 4) {
				const gap = pipeGapAt(difficulty);
				const minSpacing = pipeSpacingAt(difficulty);
				const pipeX = GAME_WIDTH + 50;
				const minTopHeight = 80;
				const maxTopHeight = GAME_HEIGHT - gap - 120;
				const topHeight = Math.random() * (maxTopHeight - minTopHeight) + minTopHeight;
				const bottomY = topHeight + gap;

				const newPipe: Pipe = {
					id: pipeIdRef.current,
					x: pipeX,
					topHeight,
					bottomY,
					width: PIPE_WIDTH,
					passed: false,
				};

				if (!checkPipeOverlap(newPipe, pipesRef.current, minSpacing) && isPipePositionSafe(newPipe)) {
					pipesRef.current.push(newPipe);
					pipeIdRef.current += 1;
					setPipes([...pipesRef.current]);
					setPipeId(pipeIdRef.current);

					if (Math.random() < 0.95) {
						const coinY = topHeight + gap / 2 - COIN_SIZE / 2;
						const newCoin: Coin = {
							id: coinIdRef.current,
							x: pipeX + PIPE_WIDTH / 2 - COIN_SIZE / 2,
							y: coinY,
							width: COIN_SIZE,
							height: COIN_SIZE,
							collected: false,
						};
						coinsRef.current.push(newCoin);
						coinIdRef.current += 1;
						setCoins([...coinsRef.current]);
						setCoinId(coinIdRef.current);
					}
				}
			}

			const birdX = 150;
			pipesRef.current.forEach((pipe) => {
				if (checkCollision(birdX, birdYRef.current, BIRD_SIZE, pipe)) {
					console.log("Collision detected!");
					createParticles(
						birdX + BIRD_SIZE / 2,
						birdYRef.current + BIRD_SIZE / 2,
						20,
						"explosion",
					);

					if (window.audioOnCrash) {
						window.audioOnCrash();
					}

					triggerCrashState();
					return;
				}
			});

			coinsRef.current = coinsRef.current.map((coin) => {
				if (
					!coin.collected &&
					checkCoinCollision(150, birdYRef.current, BIRD_SIZE, coin)
				) {
					coinsCollectedRef.current += 1;
					scoreAccRef.current += 50;
					scoreRef.current = Math.floor(scoreAccRef.current);
					setCoinsCollected(coinsCollectedRef.current);
					setScore(scoreRef.current);
					createParticles(
						coin.x + coin.width / 2,
						coin.y + coin.height / 2,
						8,
						"sparkle",
					);

					if (window.audioOnCoinCollect) {
						window.audioOnCoinCollect();
					}

					return { ...coin, collected: true };
				}
				return coin;
			});
			setCoins([...coinsRef.current]);


			gameLoopRef.current = requestAnimationFrame(gameLoop);
		},
		[gameState, checkCollision, createParticles, triggerCrashState, checkPipeOverlap, isPipePositionSafe, checkCoinCollision],
	);

	useEffect(() => {
		if (gameState === "playing") {
			gameLoopRef.current = requestAnimationFrame(gameLoop);
		}

		return () => {
			if (gameLoopRef.current) {
				cancelAnimationFrame(gameLoopRef.current);
			}
		};
	}, [gameState, gameLoop]);

	useEffect(() => {
		const handleKeyPress = (e: KeyboardEvent) => {
			if (e.key === " ") {
				e.preventDefault();
				if (gameState === "waiting") {
					startGame();
				} else if (gameState === "playing") {
					jump();
				}
			}
		};

		window.addEventListener("keydown", handleKeyPress);
		return () => window.removeEventListener("keydown", handleKeyPress);
	}, [startGame, jump, gameState]);

	// Responsive board: scale the fixed 800×600 playfield down to fit narrow / mobile screens.
	const boardWrapRef = useRef<HTMLDivElement>(null);
	const [boardScale, setBoardScale] = useState(1);
	useEffect(() => {
		const el = boardWrapRef.current;
		if (!el) return;
		const update = () => setBoardScale(Math.min(1, el.clientWidth / GAME_WIDTH));
		update();
		let ro: ResizeObserver | undefined;
		if (typeof ResizeObserver !== "undefined") {
			ro = new ResizeObserver(update);
			ro.observe(el);
		}
		window.addEventListener("resize", update);
		return () => {
			ro?.disconnect();
			window.removeEventListener("resize", update);
		};
	}, []);

	const handleTap = useCallback(() => {
		if (gameState === "waiting") startGame();
		else if (gameState === "playing") jump();
	}, [gameState, startGame, jump]);

	const formatTime = (ms: number) => {
		const seconds = Math.floor(ms / 1000);
		const minutes = Math.floor(seconds / 60);
		const remainingSeconds = seconds % 60;
		return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
	};

	return (
		<div className="pixel-panel p-5 relative overflow-hidden">
			<AudioManager
				isGamePlaying={gameState === "playing"}
				onCoinCollect={() => { }}
				onCrash={() => { }}
				onJump={() => { }}
			/>

			{/* Game Header */}
			<div className="flex justify-between items-center gap-3 mb-4">
				<HeadStat label="SCORE" value={String(score)} valueClass="text-violet-300" />
				<HeadStat label="TIME" value={formatTime(time)} valueClass="text-purple-300" />
				<HeadStat label="COIN" value={String(coinsCollected)} valueClass="text-pink-300" />
			</div>

			{/* Game Area (responsive: the 800×600 board scales to fit the column width) */}
			<div ref={boardWrapRef} style={{ width: "100%", height: GAME_HEIGHT * boardScale }}>
			<div
				className="relative bg-gradient-to-b from-gray-800 to-gray-900 overflow-hidden border-[3px] border-violet-500/30"
				style={{
					width: GAME_WIDTH,
					height: GAME_HEIGHT,
					transform: `scale(${boardScale})`,
					transformOrigin: "top left",
					touchAction: "manipulation",
				}}
				onClick={handleTap}
				onTouchStart={(e) => {
					e.preventDefault();
					handleTap();
				}}
			>
				{/* Background Grid */}
				<div className="absolute inset-0 grid-overlay opacity-10"></div>

				{/* Pipes — .game-pipe / .game-pipe__lip reuse the backdrop pipes' skin (globals.css) */}
				{pipes.map((pipe) => (
					<div key={pipe.id}>
						{/* Top Pipe */}
						<div className="game-pipe" style={{ left: pipe.x, top: 0, width: pipe.width, height: pipe.topHeight }}>
							<div className="game-pipe__lip" style={{ bottom: -3 }} />
						</div>
						{/* Bottom Pipe */}
						<div
							className="game-pipe"
							style={{ left: pipe.x, top: pipe.bottomY, width: pipe.width, height: GAME_HEIGHT - pipe.bottomY }}
						>
							<div className="game-pipe__lip" style={{ top: -3 }} />
						</div>
					</div>
				))}

				{/* Coins */}
				{coins.filter(c => !c.collected).map((coin) => (
					<div
						key={coin.id}
						className="absolute animate-pulse"
						style={{
							left: coin.x,
							top: coin.y,
							width: coin.width,
							height: coin.height,
						}}
					>
						<div className="w-full h-full bg-gradient-to-br from-yellow-400 to-orange-500 rounded-full border-2 border-yellow-300 shadow-lg shadow-yellow-500/50 flex items-center justify-center text-xs">
							<PixelEmoji char="💰" />
						</div>
					</div>
				))}

				{/* Particles */}
				{particles.map((particle) => (
					<div
						key={particle.id}
						className={`absolute rounded-full ${particle.type === "explosion"
								? "bg-gradient-to-br from-orange-400 to-red-600"
								: particle.type === "sparkle"
									? "bg-gradient-to-br from-violet-400 to-purple-500"
									: "bg-gradient-to-br from-violet-400 to-violet-600"
							}`}
						style={{
							left: particle.x,
							top: particle.y,
							width: particle.size,
							height: particle.size,
							opacity: particle.life / 45,
						}}
					/>
				))}

				{/* Bird */}
				<div
					className="absolute transition-transform"
					style={{
						left: 150,
						top: birdY,
						width: BIRD_SIZE,
						height: BIRD_SIZE,
						transform: `rotate(${Math.min(birdVelocity * 3, 45)}deg)`,
					}}
				>
					{/* eslint-disable-next-line @next/next/no-img-element */}
					<img
						src={characterSrc}
						alt="character"
						className="pixel-sprite w-full h-full"
						draggable={false}
					/>
				</div>

				{/* Ground */}
				<div
					className="absolute bottom-0 w-full bg-gradient-to-t from-purple-900 to-purple-800 border-t-2 border-purple-500/50"
					style={{ height: GAME_HEIGHT - GROUND_Y }}
				>
					<div className="absolute top-0 w-full h-2 bg-purple-500/50"></div>
				</div>

				{/* Game State Overlays */}
				{gameState === "waiting" && (
					<div className="absolute inset-0 flex items-center justify-center bg-black/70">
						<div className="text-center">
							{/* eslint-disable-next-line @next/next/no-img-element */}
							<img
								src={characterSrc}
								alt="character"
								className="pixel-sprite w-24 h-24 mx-auto mb-5 animate-bounce"
								draggable={false}
							/>
							<h2 className="pixel-title text-2xl sm:text-3xl mb-4">MONAD BIRD</h2>
							<p className="font-pixelbody text-xl text-violet-100/70 leading-none mb-6">
								Click or press SPACE to start
							</p>
							<div className="pixel-chip px-5 py-3 inline-block">
								<p className="font-pixel text-[9px] text-violet-200">SPACE = JUMP</p>
							</div>
							{typeof attemptsLeft === "number" && (
								<p className="font-pixel text-[8px] text-violet-300/60 tracking-widest mt-5">
									ATTEMPTS LEFT: <span className="text-violet-300 text-[10px]">{attemptsLeft}</span>
								</p>
							)}
						</div>
					</div>
				)}

				{(gameState === "crashed" || gameState === "finished") && (
					<div className="absolute inset-0 flex items-center justify-center bg-black/75">
						<div className="text-center">
							<div className="text-6xl mb-4">
								<PixelEmoji char={gameState === "crashed" ? "💥" : "🏆"} />
							</div>
							<h2 className="pixel-title text-2xl sm:text-3xl mb-4">
								{gameState === "crashed" ? "GAME OVER!" : "CONGRATS!"}
							</h2>
							<div className="pixel-chip px-5 py-3 mb-6 inline-block">
								<p className="font-pixel text-[9px] text-violet-300/70 tracking-widest">FINAL SCORE</p>
								<p className="font-pixel text-lg text-violet-300 mt-2">{score.toLocaleString()}</p>
								<p className="font-pixel text-[8px] text-pink-300/70 tracking-widest mt-2">
									COIN: <span className="text-pink-300">{coinsCollected}</span>
								</p>
							</div>
							{attemptsLeft === undefined || attemptsLeft > 0 ? (
								<>
									<div>
										<button onClick={startGame} className="pixel-btn font-pixel text-[10px] px-7 py-3">
											PLAY AGAIN
										</button>
									</div>
									{typeof attemptsLeft === "number" && (
										<p className="font-pixel text-[8px] text-violet-300/60 tracking-widest mt-5">
											ATTEMPTS LEFT: <span className="text-violet-300 text-[10px]">{attemptsLeft}</span>
										</p>
									)}
								</>
							) : (
								<div className="pixel-panel px-5 py-4">
									<p className="font-pixel text-[9px] text-violet-200 leading-relaxed">
										NO ATTEMPTS LEFT
									</p>
									<p className="font-pixelbody text-lg text-violet-100/60 leading-none mt-2">
										Your best score is competing on the leaderboard
									</p>
								</div>
							)}
						</div>
					</div>
				)}
			</div>
			</div>
		</div>
	);
}
