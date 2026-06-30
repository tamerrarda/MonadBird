import type { Config } from "tailwindcss";

const config: Config = {
	content: [
		"./pages/**/*.{js,ts,jsx,tsx,mdx}",
		"./components/**/*.{js,ts,jsx,tsx,mdx}",
		"./app/**/*.{js,ts,jsx,tsx,mdx}",
	],
	theme: {
		extend: {
			colors: {
				// Monad brand palette
				"monad-purple": "#836EF9",
				"monad-black": "#0E100F",
			},
			fontFamily: {
				pixel: ["var(--font-pixel)", "monospace"],
				pixelbody: ["var(--font-pixelbody)", "monospace"],
			},
			animation: {
				"bounce-slow": "bounce 2s infinite",
				"pulse-slow": "pulse 3s infinite",
				// Toast slide-in (keyframe `slideIn` defined in globals.css)
				"slide-in": "slideIn 0.3s ease-out",
			},
		},
	},
	plugins: [],
};
export default config;
