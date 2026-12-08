import { Hex, getAddress, isAddress, zeroAddress } from "viem";
import { collaboratorClient } from "./collaboratorClient";
import { collaboratorAbi, collaboratorFactoryAbi } from "./collaborator-abi";
import { DidHolder } from "./did-holder";
import { config } from "../../config";
import { cache } from "../../infra/cache";
import { logger } from "../../infra/logger";

const ACTIVE_TTL = 60;
const NEGATIVE_TTL = 30;
const NO_PROXY_FALLBACK_TTL = 24 * 60 * 60;

let loggedInvalidFactory = false;

const factoryAddress = (): Hex | null => {
  const factory = config.COLLABORATOR_FACTORY_ADDRESS;
  if (!factory) return null;
  if (!isAddress(factory)) {
    if (!loggedInvalidFactory) {
      loggedInvalidFactory = true;
      logger.error("COLLABORATOR_FACTORY_ADDRESS is set but is not a valid address; Collaborator mode stays off");
    }
    return null;
  }
  if (factory.toLowerCase() === zeroAddress) return null;
  return getAddress(factory);
};

const seenKeyOf = (portal: Hex) => `collaboratorNoProxySeen:${portal.toLowerCase()}`;

/** Records that a Portal without a proxy authenticated a caller, so it keeps today's path for a day if the chain is unreachable. Only a real zero read in the last 30 s counts, so the fallback never renews itself. */
export const markSeenWithoutProxy = (portal: Hex): void => {
  if (!factoryAddress()) return;
  if (cache.get<Hex>(`collaboratorProxy:${portal.toLowerCase()}`) !== zeroAddress) return;
  cache.set(seenKeyOf(portal), true, NO_PROXY_FALLBACK_TTL);
};

/** The Portal's Collaborator proxy, or null for a Portal on today's path. Throws when the read fails, unless the Portal was seen without a proxy in the last day. With `fresh`, a cached "no proxy" is not used. */
export const getCollaboratorProxy = async (
  portal: Hex,
  opts?: { fresh?: boolean }
): Promise<Hex | null> => {
  const factory = factoryAddress();
  if (!factory) return null;
  const key = `collaboratorProxy:${portal.toLowerCase()}`;
  const cached = cache.get<Hex>(key);
  if (cached !== undefined && !(opts?.fresh && cached === zeroAddress)) {
    return cached === zeroAddress ? null : cached;
  }
  const seenKey = seenKeyOf(portal);
  let proxy: Hex;
  try {
    proxy = (await collaboratorClient.readContract({
      address: factory,
      abi: collaboratorFactoryAbi,
      functionName: "proxyOf",
      args: [getAddress(portal)],
    })) as Hex;
  } catch (err) {
    // A Portal seen without a proxy in the last day keeps today's path while the chain is unreachable.
    if (cache.get(seenKey)) return null;
    throw err;
  }
  if (proxy === zeroAddress) {
    cache.set(key, zeroAddress, NEGATIVE_TTL);
    return null;
  }
  cache.del(seenKey);
  cache.set(key, proxy, 0);
  return proxy;
};

/** resolveDid on the proxy. Active answers are kept 60 s, inactive 30 s. Throws when the read fails. */
export const resolveCollaboratorDid = async (
  proxy: Hex,
  did: string,
  opts?: { fresh?: boolean }
): Promise<DidHolder> => {
  const key = `collaboratorDid:${proxy.toLowerCase()}:${did}`;
  if (!opts?.fresh) {
    const cached = cache.get<DidHolder>(key);
    if (cached) return cached;
  }
  const [member, agent, active] = (await collaboratorClient.readContract({
    address: proxy,
    abi: collaboratorAbi,
    functionName: "resolveDid",
    args: [did],
  })) as readonly [Hex, Hex, boolean];
  const holder: DidHolder = { member, agent, active };
  cache.set(key, holder, active ? ACTIVE_TTL : NEGATIVE_TTL);
  return holder;
};
