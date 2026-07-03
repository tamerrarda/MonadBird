import { NextRequest, NextResponse } from "next/server";
import {
	createThirdwebClient,
	getContract,
	prepareContractCall,
	sendTransaction,
} from "thirdweb";
import { privateKeyToAccount } from "thirdweb/wallets";
import { monadTestnet } from "@/lib/monadChain";
import { GAME_TOURNAMENT_ABI } from "@/lib/contractAbi";
import { verifySession } from "@/lib/session";

interface SubmitScoreRequest {
	token: string;
	score: number;
}

const MAX_REASONABLE_SCORE = 100000;
// Generous upper bound on points/second (time ticks + frequent pipes/coins), well above
// real play rates but low enough to reject absurd claims.
const MAX_RATE_PER_SEC = 600;
const SESSION_MAX_AGE_MS = 15 * 60 * 1000;

// Single-use guard (per server instance). The contract also enforces one submission per
// round, so this is defence-in-depth against reusing a token within a round.
const usedSessions = new Set<string>();

export async function POST(request: NextRequest) {
	try {
		const { token, score }: SubmitScoreRequest = await request.json();

		if (!token || typeof score !== "number" || score < 0) {
			return NextResponse.json({ error: "Invalid request data" }, { status: 400 });
		}

		// --- Verify the signed session ---
		const session = verifySession(token);
		if (!session) {
			return NextResponse.json({ error: "Invalid or unsigned session" }, { status: 401 });
		}
		if (usedSessions.has(session.sid)) {
			return NextResponse.json({ error: "Session already used" }, { status: 409 });
		}

		// --- Plausibility: score must fit the real elapsed time ---
		const elapsedMs = Date.now() - session.iat;
		if (elapsedMs < 250) {
			return NextResponse.json({ error: "Submitted too fast" }, { status: 400 });
		}
		if (elapsedMs > SESSION_MAX_AGE_MS) {
			return NextResponse.json({ error: "Session expired" }, { status: 400 });
		}
		const maxPlausible = Math.ceil((elapsedMs / 1000) * MAX_RATE_PER_SEC) + 200;
		if (score > maxPlausible || score > MAX_REASONABLE_SCORE) {
			return NextResponse.json({ error: "Implausible score" }, { status: 400 });
		}

		const roundId = session.rid;
		const playerAddress = session.player;

		// --- Config ---
		const contractAddress = process.env.NEXT_PUBLIC_GAME_CONTRACT_ADDRESS;
		const adminPrivateKey = process.env.ADMIN_PRIVATE_KEY;
		const clientId = process.env.NEXT_PUBLIC_THIRDWEB_CLIENT_ID;
		const secretKey = process.env.THIRDWEB_SECRET_KEY;

		if (!contractAddress || !adminPrivateKey || (!clientId && !secretKey)) {
			console.error("[submit-score] Missing config (contract / admin key / thirdweb id)");
			return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
		}

		// Burn the session before sending the tx so a slow/failed tx can't be retried to cheat.
		usedSessions.add(session.sid);

		// --- Sign & send the admin-only submitScore() transaction ---
		const client = createThirdwebClient(
			secretKey ? { secretKey } : { clientId: clientId as string },
		);
		const adminAccount = privateKeyToAccount({ client, privateKey: adminPrivateKey });
		const contract = getContract({
			client,
			chain: monadTestnet,
			address: contractAddress,
			abi: GAME_TOURNAMENT_ABI,
		});

		const transaction = prepareContractCall({
			contract,
			method: "submitScore",
			params: [BigInt(roundId), playerAddress, BigInt(Math.floor(score))],
		});

		const { transactionHash } = await sendTransaction({ account: adminAccount, transaction });

		return NextResponse.json({
			success: true,
			message: "Score submitted",
			score,
			playerAddress,
			transactionHash,
		});
	} catch (error: any) {
		console.error("[submit-score] error:", error?.message || error);
		return NextResponse.json({ error: "Failed to submit score to blockchain" }, { status: 500 });
	}
}
