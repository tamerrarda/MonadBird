/**
 * Server-side game session state: the attempt cap and the replay guard.
 *
 * This is the real enforcement point for both. The client's localStorage counter is only
 * a UX hint — clearing it hands out unlimited attempts, so the cap has to live somewhere
 * the player cannot reach. The contract can't do it either: it only ever sees the single
 * final submitScore(), never the individual attempts.
 *
 * LIMITATION: this state is process-local. On one long-running server (`next start`) it is
 * authoritative. Across multiple serverless instances each keeps its own copy, so a player
 * could get up to MAX_ATTEMPTS per instance. Swap these Maps for Redis / Vercel KV before
 * running more than one instance.
 */

/** How long a round's attempt/session state is kept before it can be swept. */
const TTL_MS = 30 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 1000;

interface AttemptRecord {
	count: number;
	expires: number;
}

const attempts = new Map<string, AttemptRecord>();
const usedSessions = new Map<string, number>(); // sid -> expiry (ms)

let lastSweep = 0;

/**
 * Drop expired entries so the maps can't grow without bound on a long-lived server.
 * forEach rather than for..of: the project targets es5, and deleting during a Map.forEach
 * is well-defined.
 */
function sweep(now: number): void {
	if (now - lastSweep < SWEEP_INTERVAL_MS) return;
	lastSweep = now;
	usedSessions.forEach((expires, sid) => {
		if (expires <= now) usedSessions.delete(sid);
	});
	attempts.forEach((rec, key) => {
		if (rec.expires <= now) attempts.delete(key);
	});
}

/**
 * Consume one attempt for (roundId, player). Returns allowed=false once the player has
 * already taken `max` attempts this round.
 */
export function claimAttempt(
	roundId: number,
	player: string,
	max: number,
): { allowed: boolean; used: number } {
	const now = Date.now();
	sweep(now);

	const key = `${roundId}:${player.toLowerCase()}`;
	const rec = attempts.get(key);

	if (!rec || rec.expires <= now) {
		attempts.set(key, { count: 1, expires: now + TTL_MS });
		return { allowed: true, used: 1 };
	}
	if (rec.count >= max) {
		return { allowed: false, used: rec.count };
	}
	rec.count += 1;
	return { allowed: true, used: rec.count };
}

/** Burn a session id. Returns false if it was already used (replay attempt). */
export function useSessionOnce(sid: string): boolean {
	const now = Date.now();
	sweep(now);
	if (usedSessions.has(sid)) return false;
	usedSessions.set(sid, now + TTL_MS);
	return true;
}
