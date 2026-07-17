"use client";

import { SKINS, Skin, setActiveSkinId } from "@/lib/skins";

interface MarketplaceProps {
	/** Currently equipped skin id. Owned by the page so it stays in sync after a purchase. */
	activeSkinId: string;
	onSkinChange?: (skinId: string) => void;
	onNotify?: (title: string, subtitle: string) => void;
	/** Buy a priced skin on-chain (calls buySkin). Provided by the page. */
	onBuy?: (skin: Skin) => void;
	/** Token ids the connected wallet already owns. */
	ownedTokenIds?: number[];
}

export function Marketplace({ activeSkinId, onSkinChange, onNotify, onBuy, ownedTokenIds = [] }: MarketplaceProps) {
	const activeId = activeSkinId;

	const owns = (skin: Skin) => skin.priceMon === 0 || ownedTokenIds.includes(skin.tokenId);

	const handleSelect = (skin: Skin) => {
		if (!skin.available) {
			onNotify?.("Yakında 🛒", `${skin.name} çok yakında satışta!`);
			return;
		}
		// priceMon === null means "no price set yet". Falling through here would equip it for
		// free, so it has to be rejected explicitly rather than treated as a falsy price.
		if (skin.priceMon === null) {
			onNotify?.("Yakında 🛒", `${skin.name} henüz satışta değil`);
			return;
		}
		// A priced skin must be bought before it can be equipped.
		if (skin.priceMon > 0 && !owns(skin)) {
			onBuy?.(skin);
			return;
		}
		setActiveSkinId(skin.id);
		onSkinChange?.(skin.id);
		onNotify?.("Karakter Seçildi! 🎮", `${skin.name} aktif`);
	};

	return (
		<div className="max-w-5xl mx-auto">
			<div className="bg-gradient-to-r from-violet-500/20 to-purple-600/20 backdrop-blur-xl rounded-3xl p-8 border border-violet-500/30 shadow-2xl">
				<div className="text-center mb-8">
					<h2 className="text-4xl font-black bg-gradient-to-r from-violet-300 via-purple-300 to-pink-300 bg-clip-text text-transparent neon-text">
						🛒 MARKETPLACE
					</h2>
					<p className="text-violet-200/60 font-mono text-sm mt-2">
						Karakterini seç • Yeni skinler MONAD ile satışta
					</p>
				</div>

				<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
					{SKINS.map((skin) => {
						const isActive = skin.id === activeId;
						return (
							<button
								key={skin.id}
								onClick={() => handleSelect(skin)}
								className={`group relative rounded-2xl p-3 border transition-all duration-300 text-center ${
									isActive
										? "bg-gradient-to-br from-violet-500/30 to-purple-600/30 border-violet-400 ring-2 ring-violet-400"
										: skin.available
											? "bg-black/30 border-violet-500/20 hover:border-violet-400/60 hover:scale-105"
											: "bg-black/20 border-gray-600/30 opacity-70 hover:opacity-100"
								}`}
							>
								{/* Sprite */}
								<div className="aspect-square rounded-xl overflow-hidden mb-3 bg-gradient-to-br from-gray-800 to-gray-900 flex items-center justify-center border border-white/5">
									{skin.image ? (
										// eslint-disable-next-line @next/next/no-img-element
										<img
											src={skin.image}
											alt={skin.name}
											className="w-full h-full object-cover"
										/>
									) : (
										<span className="text-4xl opacity-50">❔</span>
									)}
								</div>

								<p className="font-mono text-sm text-white font-bold truncate">
									{skin.name}
								</p>

								{/* Price / status */}
								<div className="mt-2 h-7 flex items-center justify-center">
									{isActive ? (
										<span className="text-xs font-mono text-violet-300 bg-violet-500/20 px-3 py-1 rounded-full border border-violet-500/40">
											SEÇİLİ
										</span>
									) : skin.available ? (
										owns(skin) ? (
											<span className="text-xs font-mono text-green-300">
												{skin.priceMon === 0 ? "Ücretsiz • SEÇ" : "SAHİPSİN • SEÇ"}
											</span>
										) : (
											<span className="text-xs font-mono text-yellow-300">
												SATIN AL • {skin.priceMon} MON
											</span>
										)
									) : (
										<span className="text-xs font-mono text-gray-400">
											Yakında
										</span>
									)}
								</div>
							</button>
						);
					})}
				</div>

				<div className="mt-8 text-center">
					<p className="text-violet-200/40 text-xs font-mono">
						Daha fazla karakter çok yakında — kazandığın MONAD ile satın al!
					</p>
				</div>
			</div>
		</div>
	);
}
