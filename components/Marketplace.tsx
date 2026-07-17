"use client";

import { SKINS, Skin, setActiveSkinId } from "@/lib/skins";
import { PixelEmoji } from "./PixelEmoji";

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
			onNotify?.("Coming soon", `${skin.name} will be on sale soon!`);
			return;
		}
		// priceMon === null means "no price set yet". Falling through here would equip it for
		// free, so it has to be rejected explicitly rather than treated as a falsy price.
		if (skin.priceMon === null) {
			onNotify?.("Coming soon", `${skin.name} is not for sale yet`);
			return;
		}
		// A priced skin must be bought before it can be equipped.
		if (skin.priceMon > 0 && !owns(skin)) {
			onBuy?.(skin);
			return;
		}
		setActiveSkinId(skin.id);
		onSkinChange?.(skin.id);
		onNotify?.("Character selected", `${skin.name} is now active`);
	};

	return (
		<div className="max-w-5xl mx-auto">
			<div className="pixel-panel p-6 sm:p-8">
				<div className="text-center mb-8">
					<h2 className="pixel-title text-2xl sm:text-3xl"><PixelEmoji char="🛒" /> MARKETPLACE</h2>
					<p className="font-pixelbody text-xl text-violet-100/60 leading-none mt-3">
						Pick your character • New skins on sale for MON
					</p>
				</div>

				<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
					{SKINS.map((skin) => {
						const isActive = skin.id === activeId;
						return (
							<button
								key={skin.id}
								onClick={() => handleSelect(skin)}
								className={`group relative p-3 border-[3px] text-center transition-transform ${
									isActive
										? "bg-violet-500/20 border-violet-400 ring-2 ring-violet-400"
										: skin.available
											? "bg-black/30 border-violet-500/25 hover:border-violet-400/70 hover:-translate-y-0.5"
											: "bg-black/20 border-gray-600/30 opacity-70 hover:opacity-100"
								}`}
							>
								{/* Sprite */}
								<div className="aspect-square overflow-hidden mb-3 bg-black/40 flex items-center justify-center border-2 border-violet-500/10">
									{skin.image ? (
										// eslint-disable-next-line @next/next/no-img-element
										<img
											src={skin.image}
											alt={skin.name}
											className="pixel-sprite w-full h-full"
											draggable={false}
										/>
									) : (
										<span className="text-4xl opacity-50"><PixelEmoji char="❔" /></span>
									)}
								</div>

								<p className="font-pixel text-[8px] text-white truncate leading-relaxed">
									{skin.name}
								</p>

								{/* Price / status */}
								<div className="mt-3 h-8 flex items-center justify-center">
									{isActive ? (
										<span className="font-pixel text-[7px] text-violet-300 bg-violet-500/20 px-3 py-2 border-2 border-violet-500/40 tracking-widest">
											EQUIPPED
										</span>
									) : skin.available ? (
										owns(skin) ? (
											<span className="font-pixel text-[7px] text-green-300 tracking-widest">
												{skin.priceMon === 0 ? "FREE - EQUIP" : "OWNED - EQUIP"}
											</span>
										) : (
											<span className="font-pixel text-[7px] text-yellow-300 tracking-widest leading-relaxed">
												{skin.priceMon} MON
											</span>
										)
									) : (
										<span className="font-pixel text-[7px] text-gray-400 tracking-widest">
											SOON
										</span>
									)}
								</div>
							</button>
						);
					})}
				</div>

				<div className="mt-8 text-center">
					<p className="font-pixel text-[7px] text-violet-300/40 tracking-widest">
						MORE CHARACTERS COMING SOON
					</p>
				</div>
			</div>
		</div>
	);
}
