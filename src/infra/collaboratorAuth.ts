import { Hex } from "viem";
import { logger } from "./logger";
import {
  getCollaboratorKeys,
  getCollaboratorProxy,
  getPortalOwner,
  holdsActiveDid,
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

/** Splits Portals by mode. A Portal whose proxy read throws is in neither list, so it is denied. */
export async function splitByCollaborator(
  contractAddresses: Hex[]
): Promise<{ proxied: CollaboratorContract[]; plain: Hex[] }> {
  const proxied: CollaboratorContract[] = [];
  const plain: Hex[] = [];
  for (const contractAddress of contractAddresses) {
    try {
      const proxy = await getCollaboratorProxy(contractAddress);
      if (proxy) proxied.push({ contractAddress, proxy });
      else plain.push(contractAddress);
    } catch (err) {
      logger.error(err, "collaborator: proxyOf read failed");
    }
  }
  return { proxied, plain };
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

export async function verifyCollaboratorContracts(
  token: string,
  proxied: CollaboratorContract[],
  invokerAddress: Hex
): Promise<ValidationResult> {
  for (const contract of proxied) {
    const result = await verifyCollaboratorInvoker(token, contract, invokerAddress);
    if (result.ok) return result;
  }
  return denied;
}
