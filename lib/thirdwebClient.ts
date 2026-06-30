import { createThirdwebClient } from "thirdweb";

/**
 * Thirdweb Client for Monad integration
 */
export const client = createThirdwebClient({
    clientId: process.env.NEXT_PUBLIC_THIRDWEB_CLIENT_ID || "build-time-placeholder",
});
