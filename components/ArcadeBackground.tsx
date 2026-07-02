/**
 * Decorative pixel-art arcade backdrop: starfield, corner pipes, clouds and a
 * neon reflective floor. Purely presentational (no interactivity).
 */
export function ArcadeBackground() {
	return (
		<div className="pointer-events-none absolute inset-0 overflow-hidden z-0">
			<div className="arcade-stars" />

			{/* Corner pipes */}
			<div className="pixel-pipe pixel-pipe--tl" />
			<div className="pixel-pipe pixel-pipe--tr" />
			<div className="pixel-pipe pixel-pipe--bl" />
			<div className="pixel-pipe pixel-pipe--br" />

			{/* Clouds */}
			<div className="pixel-cloud pixel-cloud--1" />
			<div className="pixel-cloud pixel-cloud--2" />

			{/* Neon floor */}
			<div className="arcade-floor" />
		</div>
	);
}
