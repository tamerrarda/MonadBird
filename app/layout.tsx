import type { Metadata } from "next";
import { Inter, Press_Start_2P, VT323 } from "next/font/google";
import "./globals.css";
import { MobileDetector } from "../components/MobileDetector";

const inter = Inter({ subsets: ["latin"] });

// Retro pixel display font (titles, labels, buttons).
const pixel = Press_Start_2P({
	weight: "400",
	subsets: ["latin"],
	variable: "--font-pixel",
});

// Readable pixel font for body / paragraph text.
const pixelBody = VT323({
	weight: "400",
	subsets: ["latin"],
	variable: "--font-pixelbody",
});

export const metadata: Metadata = {
	title: "Monad Bird Tournament",
	description:
		"Competitive Flappy Bird tournament on Monad Testnet — stake MONAD, play for 5 minutes, win the prize pool!",
};

export default function RootLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<html lang="en">
			<body className={`${inter.className} ${pixel.variable} ${pixelBody.variable}`}>
				<MobileDetector />
				{children}
			</body>
		</html>
	);
}
