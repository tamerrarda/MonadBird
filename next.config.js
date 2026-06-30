/** @type {import('next').NextConfig} */
const nextConfig = {
	// Silence optional-dependency warnings pulled in transitively by
	// thirdweb / walletconnect (these are not used in the browser bundle).
	webpack: (config) => {
		config.externals.push("pino-pretty", "lokijs", "encoding");
		return config;
	},
};

module.exports = nextConfig;
