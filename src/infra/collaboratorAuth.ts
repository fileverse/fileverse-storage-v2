import { Hex } from "viem";
import { logger } from "./logger";
import {
  getCollaboratorKeys,
  getCollaboratorProxy,
  getPortalOwner,
  markSeenWithoutProxy,
  readCollaboratorAccount,
} from "../domain/contract";
import {
  ValidationResult,
  extractClaimedRootIssuer,
  verifyUcanForContract,
} from "./ucanUtils";

export interface CollaboratorContract {
  contractAddress: Hex;
  proxy: Hex;
}

const denied: ValidationResult = Object.freeze({
  ok: false,
  actualContractAddress: null,
});

// Old routes: once a Portal has a Collaborator proxy, only the Portal owner authenticates there.
export async function isRefusedOnLegacyRoute(contractAddress: Hex, invokerAddress: string): Promise<boolean> {
  try {
    const proxy = await getCollaboratorProxy(contractAddress);
    if (!proxy) {
      markSeenWithoutProxy(contractAddress);
      return false;
    }
    const owner = await getPortalOwner(contractAddress);
    return !owner || owner.toLowerCase() !== invokerAddress.toLowerCase();
  } catch (err) {
    logger.error(err, "collaborator: legacy route check read failed (proxyOf or Portal owner)");
    return true;
  }
}

/** A live member or active agent whose address records the signing DID, or the Portal owner's DID. Never the shared DID. */
export async function verifyCollaboratorInvoker(
  token: string,
  { contractAddress, proxy }: CollaboratorContract,
  invokerAddress: Hex
): Promise<ValidationResult> {
  if (invokerAddress.toLowerCase() === proxy.toLowerCase()) return denied;
  const did = extractClaimedRootIssuer(token);
  if (!did) return denied;
  const verified = await verifyUcanForContract(token, contractAddress, did);
  if (!verified.ok) return denied;
  try {
    const account = await readCollaboratorAccount(proxy, invokerAddress);
    if (account.did === did && (account.member || account.agent?.active === true)) return verified;
  } catch (err) {
    logger.error(err, "collaborator: account read failed");
    return denied;
  }
  const owner = await getPortalOwner(contractAddress);
  if (!owner || owner.toLowerCase() !== invokerAddress.toLowerCase()) return denied;
  const ownerDid = await getCollaboratorKeys(owner, contractAddress, {
    bypassCache: true,
  });
  return ownerDid && ownerDid === did ? verified : denied;
}
