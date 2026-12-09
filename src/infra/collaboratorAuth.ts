import { Hex } from "viem";
import { logger } from "./logger";
import {
  getCollaboratorKeys,
  getCollaboratorProxy,
  getPortalOwner,
  holdsActiveDid,
  markSeenWithoutProxy,
  resolveCollaboratorDid,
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

// Old routes: a Portal's Collaborator proxy never authenticates there.
export async function isCollaboratorProxyInvoker(contractAddress: Hex, invokerAddress: string): Promise<boolean> {
  try {
    const proxy = await getCollaboratorProxy(contractAddress);
    if (!proxy) {
      markSeenWithoutProxy(contractAddress);
      return false;
    }
    return proxy.toLowerCase() === invokerAddress.toLowerCase();
  } catch (err) {
    logger.error(err, "collaborator: proxyOf read failed");
    return true;
  }
}

/** A member's or agent's own active DID, or the Portal owner's DID. Never the shared DID. */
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
    const holder = await resolveCollaboratorDid(proxy, did);
    if (holdsActiveDid(holder, invokerAddress)) return verified;
  } catch (err) {
    logger.error(err, "collaborator: resolveDid read failed");
    return denied;
  }
  const owner = await getPortalOwner(contractAddress);
  if (!owner || owner.toLowerCase() !== invokerAddress.toLowerCase()) return denied;
  const ownerDid = await getCollaboratorKeys(owner, contractAddress, {
    bypassCache: true,
  });
  return ownerDid && ownerDid === did ? verified : denied;
}
