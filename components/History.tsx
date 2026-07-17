"use client";

import { useEffect, useState } from "react";

interface AllTime {
	player: string;
	totalWei: string;
}
interface RecentPayout {
	roundId: number;
	player: string;
	amount: string;
	place: number;
}

const medal = (p: number) => (p === 1 ? "🥇" : p === 2 ? "🥈" : p === 3 ? "🥉" : `${p}.`);
const short = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;
const mon = (wei: string) => (Number(BigInt(wei)) / 1e18).toFixed(2);

export function History() {
	const [allTime, setAllTime] = useState<AllTime[]>([]);
	const [recent, setRecent] = useState<RecentPayout[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let alive = true;
		(async () => {
			try {
				const res = await fetch("/api/history");
				const data = await res.json();
				if (!alive) return;
				if (res.ok) {
					setAllTime(data.allTime || []);
					setRecent(data.recent || []);
				} else {
					setError(data.error || "Yüklenemedi");
				}
			} catch {
				if (alive) setError("Geçmiş yüklenemedi");
			} finally {
				if (alive) setLoading(false);
			}
		})();
		return () => {
			alive = false;
		};
	}, []);

	return (
		<div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
			{/* All-time winners */}
			<div className="pixel-panel p-5">
				<div className="flex items-center gap-2 mb-4">
					<span className="text-lg">👑</span>
					{/* Not "all time": this is only the recent block window scanned below. */}
					<h3 className="font-pixel text-[11px] text-violet-200 tracking-widest">SON TURLARIN LİDERLERİ</h3>
				</div>
				{loading ? (
					<p className="font-pixelbody text-lg text-violet-200/60">Yükleniyor…</p>
				) : error ? (
					<p className="font-pixelbody text-lg text-red-300/80">{error}</p>
				) : allTime.length === 0 ? (
					<p className="font-pixelbody text-lg text-violet-200/60">Henüz ödül dağıtılmadı.</p>
				) : (
					<div className="space-y-2">
						{allTime.map((w, i) => (
							<div key={w.player} className="flex items-center justify-between bg-black/30 rounded px-3 py-2 border border-violet-500/20">
								<div className="flex items-center gap-3">
									<span className="font-pixel text-[10px] text-violet-300/60 w-6">{medal(i + 1)}</span>
									<span className="font-pixelbody text-lg text-white">{short(w.player)}</span>
								</div>
								<span className="font-pixel text-sm text-yellow-300">{mon(w.totalWei)} MON</span>
							</div>
						))}
					</div>
				)}
			</div>

			{/* Recent payouts */}
			<div className="pixel-panel p-5">
				<div className="flex items-center gap-2 mb-4">
					<span className="text-lg">🧾</span>
					<h3 className="font-pixel text-[11px] text-violet-200 tracking-widest">SON ÖDÜLLER</h3>
				</div>
				{loading ? (
					<p className="font-pixelbody text-lg text-violet-200/60">Yükleniyor…</p>
				) : recent.length === 0 ? (
					<p className="font-pixelbody text-lg text-violet-200/60">Henüz kayıt yok.</p>
				) : (
					<div className="space-y-2">
						{recent.map((r, i) => (
							<div key={`${r.roundId}-${r.player}-${i}`} className="flex items-center justify-between bg-black/30 rounded px-3 py-2 border border-violet-500/20">
								<div className="flex items-center gap-3">
									<span className="text-lg">{medal(r.place)}</span>
									<div>
										<p className="font-pixelbody text-lg text-white leading-none">{short(r.player)}</p>
										<p className="font-pixel text-[7px] text-violet-300/50 mt-1">ROUND #{r.roundId}</p>
									</div>
								</div>
								<span className="font-pixel text-sm text-green-300">{mon(r.amount)} MON</span>
							</div>
						))}
					</div>
				)}
			</div>

			<p className="md:col-span-2 text-center font-pixel text-[7px] text-violet-300/40 tracking-widest">
				YALNIZCA SON ~6000 BLOK • TÜM ZAMANLAR İÇİN SUBGRAPH GEREKİR
			</p>
		</div>
	);
}
