import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { signSession, sessionConfigured } from "@/lib/session";

interface StartSessionRequest {
	roundId: number;
	playerAddress: string;
}

/**
 * Issue a signed session token for one game attempt. The client must obtain one of
 * these before playing; submit-score will only accept a score backed by a valid token.
 */
export async function POST(request: NextRequest) {
	try {
		const { roundId, playerAddress }: StartSessionRequest = await request.json();

		if (
			!playerAddress ||
			!/^0x[a-fA-F0-9]{40}$/.test(playerAddress) ||
			typeof roundId !== "number" ||
			!Number.isInteger(roundId) ||
			roundId <= 0
		) {
			return NextResponse.json({ error: "Invalid request data" }, { status: 400 });
		}

		if (!sessionConfigured()) {
			console.error("[start-session] GAME_SESSION_SECRET not set");
			return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
		}

		const token = signSession({
			sid: crypto.randomUUID(),
			rid: roundId,
			player: playerAddress.toLowerCase(),
			iat: Date.now(),
		});

		return NextResponse.json({ token });
	} catch (error: any) {
		console.error("[start-session] error:", error?.message || error);
		return NextResponse.json({ error: "Failed to start session" }, { status: 500 });
	}
}
