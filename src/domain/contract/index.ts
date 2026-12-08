import { publicClient } from "./viemClient";
import { portalAbi } from "./abi";
import { legacyPortalContractAbi } from "./legacy-portal-contract-abi";
import { Hex, zeroAddress } from "viem";
import { config } from "../../config";
import { cache } from "../../infra/cache";

const CACHE_TTL = 60 * 60 * 24; // 1 day

const getCollaboratorKeys = async (
  collaboratorAddress: Hex,
  portalAddress: Hex,
  opts?: { bypassCache?: boolean }
) => {
  try {
    const cacheKey = `collaboratorKeys:${collaboratorAddress}:${portalAddress}`;
    if (!opts?.bypassCache) {
      const cachedResult = await cache.get(cacheKey);
      if (cachedResult) {
        return cachedResult;
      }
    }

    const result = (await publicClient.readContract({
      address: portalAddress,
      abi: portalAbi,
      functionName: "collaboratorKeys",
      args: [collaboratorAddress],
    })) as string;

    if (result) cache.set(cacheKey, result, CACHE_TTL);

    return result;
  } catch (err) {
    console.error(err);
    return null;
  }
};

const getPortalOwner = async (portalAddress: Hex): Promise<Hex | null> => {
  try {
    return (await publicClient.readContract({
      address: portalAddress,
      abi: portalAbi,
      functionName: "owner",
    })) as Hex;
  } catch (err) {
    console.error(err);
    return null;
  }
};

const getLegacyCollaboratorKeys = async (
  collaboratorAddress: Hex,
  portalAddress: Hex,
  opts?: { bypassCache?: boolean }
) => {
  try {
    const cacheKey = `collaboratorKeys:${collaboratorAddress}:${portalAddress}`;
    if (!opts?.bypassCache) {
      const cachedResult = await cache.get(cacheKey);
      if (cachedResult) {
        console.log("did:cached result");
        return cachedResult;
      }
    }

    const result =
      ((await publicClient.readContract({
        address: portalAddress,
        abi: legacyPortalContractAbi,
        functionName: "collaboratorKeys",
        args: [collaboratorAddress],
      })) as [string, string]) || [];
    const did = result[1];
    if (did) cache.set(cacheKey, did, CACHE_TTL);
    return did;
  } catch (err) {
    console.error(err);
    return null;
  }
};

const getFileIdByAppFileId = async (appFileId: string, portalAddress: Hex) => {
  const result = (await publicClient.readContract({
    address: portalAddress,
    abi: portalAbi,
    functionName: "appFileIdToFileId",
    args: [appFileId],
  })) as bigint;

  return result.toString();
};

const isLegacyContract = async (contractAddress: Hex) => {
  const cacheKey = `isLegacyContract:${contractAddress}`;
  const cachedResult = await cache.get(cacheKey);
  if (cachedResult) {
    return cachedResult;
  }
  const result = await publicClient.readContract({
    address: config.LEGACY_PORTAL_REGISTRY_ADDRESS as Hex,
    abi: [
      {
        inputs: [
          {
            internalType: "address",
            name: "_portal",
            type: "address",
          },
        ],
        name: "ownerOf",
        outputs: [
          {
            internalType: "address",
            name: "",
            type: "address",
          },
        ],
        stateMutability: "view",
        type: "function",
      },
    ],
    functionName: "ownerOf",
    args: [contractAddress],
  });

  const actualResult = result.toLowerCase() !== zeroAddress.toLowerCase();
  if (actualResult) cache.set(cacheKey, actualResult, CACHE_TTL);

  return actualResult;
};

export {
  getCollaboratorKeys,
  getFileIdByAppFileId,
  getLegacyCollaboratorKeys,
  getPortalOwner,
  isLegacyContract,
};

export {
  getCollaboratorProxy,
  markSeenWithoutProxy,
  resolveCollaboratorDid,
} from "./collaborator";
export { holdsActiveDid } from "./did-holder";
export type { DidHolder } from "./did-holder";
