"use client";

import { useEffect, useState } from "react";

/**
 * Renders an emoji as pixel art, to match the rest of the arcade UI.
 *
 * The system emoji font is smooth vector artwork and CSS can't pixelate it — `image-rendering`
 * applies to images, not text glyphs. So each emoji is rasterised once onto a tiny GRID×GRID
 * canvas and handed to the browser as an image; upscaling that bitmap with nearest-neighbour
 * is what produces the chunky, hand-placed look.
 *
 * Sizing follows the parent's font-size (1em), so existing text-* classes keep working.
 */

/** Logical pixel resolution of the emoji bitmap. Higher = more detail, less pixelated. */
const GRID = 16;
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

// One rasterisation per emoji for the life of the page — these are re-rendered constantly
// (score chips, leaderboard rows) and redrawing a canvas each time would be wasteful.
const cache = new Map<string, string>();

function rasterize(char: string): string | null {
	const cached = cache.get(char);
	if (cached) return cached;

	const canvas = document.createElement("canvas");
	canvas.width = GRID;
	canvas.height = GRID;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";

	// Measure the glyph and scale it to fit the canvas. Emoji don't honour the nominal font
	// size — several (🔒 among them) draw past their em box, so rendering at `GRID`px and
	// trusting it to fit clips the edges off.
	ctx.font = `${GRID}px ${EMOJI_FONT}`;
	const probe = ctx.measureText(char);
	const probeW = probe.actualBoundingBoxLeft + probe.actualBoundingBoxRight;
	const probeH = probe.actualBoundingBoxAscent + probe.actualBoundingBoxDescent;
	if (probeW > 0 && probeH > 0) {
		ctx.font = `${GRID * Math.min(GRID / probeW, GRID / probeH)}px ${EMOJI_FONT}`;
	}

	// Centre on the glyph's real ink box, not on its (unreliable) advance metrics.
	const m = ctx.measureText(char);
	const inkW = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
	const inkH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
	ctx.clearRect(0, 0, GRID, GRID);
	ctx.fillText(char, (GRID - inkW) / 2 + m.actualBoundingBoxLeft, (GRID - inkH) / 2 + m.actualBoundingBoxAscent);

	const url = canvas.toDataURL();
	cache.set(char, url);
	return url;
}

export function PixelEmoji({ char, className = "" }: { char: string; className?: string }) {
	const [url, setUrl] = useState<string | null>(null);

	// Canvas only exists in the browser, so the bitmap is produced after mount.
	useEffect(() => setUrl(rasterize(char)), [char]);

	if (!url) {
		// Pre-hydration: hold the exact same box so the layout doesn't jump once it appears.
		return <span className={`inline-block ${className}`} style={{ width: "1em", height: "1em" }} aria-hidden />;
	}

	return (
		// eslint-disable-next-line @next/next/no-img-element
		<img
			src={url}
			alt={char}
			role="img"
			draggable={false}
			className={`pixel-sprite inline-block ${className}`}
			style={{ width: "1em", height: "1em", verticalAlign: "-0.125em" }}
		/>
	);
}
