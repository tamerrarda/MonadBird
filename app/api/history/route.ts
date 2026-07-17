import { NextResponse } from "next/server";

/**
 * Recent winners history, built from on-chain RewardAccrued events.
 *
 * The public Monad RPC caps eth_getLogs to a 100-block range, so we scan a bounded
 * recent window in 100-block chunks (parallelised). This is a RECENT window, not an
 * all-time leaderboard — that would need a subgraph / indexer.
 */
export const dynamic = "force-dynamic";

// A scan costs ~60 RPC calls, so serve repeat views from a short-lived cache instead of
// re-scanning per page load. Process-local: fine for a cache, it just degrades to a re-scan.
const CACHE_TTL_MS = 30 * 1000;
let cache: { at: number; payload: any } | null = null;

const RPC = "https://testnet-rpc.monad.xyz";
// keccak256("RewardAccrued(uint256,address,uint256,uint256)")
const REWARD_TOPIC = "0x42ca117d6b0a372d6335a26d93806ff8f127f85b6f07d87c08a85817112c8a39";
const WINDOW_BLOCKS = 6000; // ~recent history
const CHUNK = 100; // RPC limit
const BATCH = 6; // concurrent chunk requests (kept low to avoid rate limits)

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function rpc(method: string, params: any[], retries = 3): Promise<any> {
	for (let attempt = 0; ; attempt++) {
		try {
			const res = await fetch(RPC, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
				cache: "no-store",
			});
			const json = await res.json();
			if (json.error) throw new Error(json.error.message);
			return json.result;
		} catch (e) {
			if (attempt >= retries) throw e;
			await sleep(200 * (attempt + 1)); // backoff on rate limits / transient errors
		}
	}
}

export async function GET() {
	try {
		const contract = process.env.NEXT_PUBLIC_GAME_CONTRACT_ADDRESS;
		if (!contract) {
			return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
		}

		if (cache && Date.now() - cache.at < CACHE_TTL_MS) {
			return NextResponse.json(cache.payload);
		}

		const latestHex = await rpc("eth_blockNumber", []);
		const latest = parseInt(latestHex, 16);
		const start = Math.max(0, latest - WINDOW_BLOCKS);

		// Build the list of [from,to] chunks.
		const chunks: Array<[number, number]> = [];
		for (let from = start; from <= latest; from += CHUNK) {
			chunks.push([from, Math.min(from + CHUNK - 1, latest)]);
		}

		const logs: any[] = [];
		for (let i = 0; i < chunks.length; i += BATCH) {
			const slice = chunks.slice(i, i + BATCH);
			const results = await Promise.all(
				slice.map(([from, to]) =>
					rpc("eth_getLogs", [{
						address: contract,
						fromBlock: "0x" + from.toString(16),
						toBlock: "0x" + to.toString(16),
						topics: [REWARD_TOPIC],
					}]).catch(() => []),
				),
			);
			for (const r of results) if (Array.isArray(r)) logs.push(...r);
			if (i + BATCH < chunks.length) await sleep(120); // pace requests
		}

		// Decode: topics[1]=roundId, topics[2]=player; data = amount(32) + place(32)
		const totals = new Map<string, bigint>();
		const recent: Array<{ roundId: number; player: string; amount: string; place: number; block: number }> = [];

		for (const log of logs) {
			const roundId = parseInt(log.topics[1], 16);
			const player = "0x" + log.topics[2].slice(26);
			const data = log.data.slice(2);
			const amount = BigInt("0x" + data.slice(0, 64));
			const place = parseInt(data.slice(64, 128), 16);
			const block = parseInt(log.blockNumber, 16);

			totals.set(player, (totals.get(player) || BigInt(0)) + amount);
			recent.push({ roundId, player, amount: amount.toString(), place, block });
		}

		const allTime = Array.from(totals.entries())
			.map(([player, total]) => ({ player, totalWei: total.toString() }))
			.sort((a, b) => (BigInt(b.totalWei) > BigInt(a.totalWei) ? 1 : -1))
			.slice(0, 10);

		recent.sort((a, b) => b.block - a.block);

		const payload = { allTime, recent: recent.slice(0, 15), windowBlocks: WINDOW_BLOCKS };
		cache = { at: Date.now(), payload };
		return NextResponse.json(payload);
	} catch (error: any) {
		console.error("[history] error:", error?.message || error);
		return NextResponse.json({ error: "Failed to load history" }, { status: 500 });
	}
}
