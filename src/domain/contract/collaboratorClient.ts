import { createPublicClient, http } from "viem";

import { config } from "../../config";
import { chain } from "./viemClient";

export const collaboratorClient = createPublicClient({
  chain,
  transport: http(config.RPC_URL as string, { timeout: 5000, retryCount: 1 }),
});
