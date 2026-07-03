/**
 * Signed anti-cheat game sessions (server-side only).
 *
 * The game is non-deterministic on the client, so the server can't re-simulate a run.
 * Instead, every attempt must be backed by a server-issued, HMAC-signed session token.
 * At submit time the server checks the token's signature, single-use, and that the score
 * is consistent with the real elapsed wall-clock time. This blocks the trivial
 * "POST an arbitrary 99999" attack and replay; it is best-effort (a determined cheater
 * who throttles real time can still feed plausible scores — that needs deterministic replay).
 */
import crypto from "crypto";

const SECRET = process.env.GAME_SESSION_SECRET || "";

export interface SessionPayload {
	sid: string; // unique session id (single-use)
	rid: number; // round id
	player: string; // lowercased address
	iat: number; // issued-at (ms)
}

export function sessionConfigured(): boolean {
	return SECRET.length > 0;
}

export function signSession(p: SessionPayload): string {
	const body = Buffer.from(JSON.stringify(p)).toString("base64url");
	const sig = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
	return `${body}.${sig}`;
}

export function verifySession(token: string): SessionPayload | null {
	if (!SECRET || !token || !token.includes(".")) return null;
	const [body, sig] = token.split(".");
	if (!body || !sig) return null;

	const expected = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
	const a = Buffer.from(sig);
	const b = Buffer.from(expected);
	if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

	try {
		const parsed = JSON.parse(Buffer.from(body, "base64url").toString());
		if (typeof parsed.sid !== "string" || typeof parsed.rid !== "number" ||
			typeof parsed.player !== "string" || typeof parsed.iat !== "number") {
			return null;
		}
		return parsed as SessionPayload;
	} catch {
		return null;
	}
}
