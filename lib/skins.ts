/**
 * Character skins sold in the in-game Marketplace.
 *
 * To add a new sellable character later:
 *   1. Drop the image into /public/images/skins/<id>.png
 *   2. Add an entry below with `available: true` and a `priceMon`.
 * The selected skin replaces the in-game character automatically.
 */

export interface Skin {
	id: string;
	tokenId: number; // on-chain skin id used by buySkin()/ownsSkin()
	name: string;
	image: string; // path under /public ("" = placeholder / coming soon)
	priceMon: number | null; // 0 = free, >0 = buyable with MON, null = not yet for sale
	available: boolean; // true once the asset + price are ready
}

export const DEFAULT_SKIN_ID = "monad-og";

const ACTIVE_SKIN_KEY = "monadbird_active_skin";

export const SKINS: Skin[] = [
	{
		id: "monad-og",
		tokenId: 0,
		name: "Monad OG",
		image: "/images/character.png",
		priceMon: 0,
		available: true,
	},
	{
		id: "cowboy",
		tokenId: 1,
		name: "Kovboy Kuş",
		image: "/images/skins/cowboy.png",
		priceMon: 3000,
		available: true,
	},
	{
		id: "backpack",
		tokenId: 2,
		name: "Sırtçantalı Pepe",
		image: "/images/skins/backpack.png",
		priceMon: 5000,
		available: true,
	},
	{
		id: "fedora",
		tokenId: 3,
		name: "Şapkalı Pepe",
		image: "/images/skins/fedora.png",
		priceMon: 10000,
		available: true,
	},
];

export function getSkin(id: string): Skin {
	return SKINS.find((s) => s.id === id) || SKINS[0];
}

export function getActiveSkinId(): string {
	if (typeof window === "undefined") return DEFAULT_SKIN_ID;
	return window.localStorage.getItem(ACTIVE_SKIN_KEY) || DEFAULT_SKIN_ID;
}

export function setActiveSkinId(id: string): void {
	if (typeof window === "undefined") return;
	window.localStorage.setItem(ACTIVE_SKIN_KEY, id);
}
