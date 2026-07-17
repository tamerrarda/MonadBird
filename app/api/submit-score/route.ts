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
import { useSessionOnce } from "@/lib/sessionStore";

interface SubmitScoreRequest {
	token: string;
	score: number;
}

const MAX_REASONABLE_SCORE = 100000;
// Upper bound on points/second. Real play accrues ~60/s from the clock plus pipes (+10)
// and coins (+50); ~150/s is a generous ceiling for a strong run. Keep this tight: it is
// what stops someone requesting a token, idling, and claiming a huge score.
const MAX_RATE_PER_SEC = 150;
const SESSION_MAX_AGE_MS = 15 * 60 * 1000;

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

		// Burn the session up front, as one atomic check-and-set. Claiming it only after the
		// checks below would let two concurrent requests both pass the "already used?" test.
		if (!useSessionOnce(session.sid)) {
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
