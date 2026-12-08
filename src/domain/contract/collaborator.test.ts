const mockReadContract = jest.fn();
const mockConfig: { COLLABORATOR_FACTORY_ADDRESS?: string } = {};
jest.mock("./collaboratorClient", () => ({
  collaboratorClient: { readContract: (...a: unknown[]) => mockReadContract(...a) },
}));
jest.mock("../../config", () => ({ config: mockConfig }));
const mockLoggerError = jest.fn();
jest.mock("../../infra/logger", () => ({ logger: { error: (...a: unknown[]) => mockLoggerError(...a) } }));
jest.mock("../../infra/cache", () => {
  const NodeCache = jest.requireActual("node-cache");
  return { cache: new NodeCache() };
});

import { zeroAddress } from "viem";
import { cache } from "../../infra/cache";
import {
  getCollaboratorProxy,
  markSeenWithoutProxy,
  resolveCollaboratorDid,
} from "./collaborator";
import { holdsActiveDid } from "./did-holder";

const FACTORY = "0x00000000000000000000000000000000000000fa";
const PORTAL = "0x1A592FAf20Dd976fcbb5Fc829d504F2bfbE87E3B";
const PROXY = "0x0000000000000000000000000000000000000Bb1";
const MEMBER = "0x0000000000000000000000000000000000000A11";
const AGENT = "0x0000000000000000000000000000000000000A22";
const DID = "did:key:zMember";

beforeEach(() => {
  jest.useRealTimers();
  mockReadContract.mockReset();
  cache.flushAll();
  mockConfig.COLLABORATOR_FACTORY_ADDRESS = FACTORY;
});

describe("getCollaboratorProxy", () => {
  it("returns null without a read when the factory address is unset", async () => {
    delete mockConfig.COLLABORATOR_FACTORY_ADDRESS;
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBeNull();
    expect(mockReadContract).not.toHaveBeenCalled();
  });

  it("logs once and returns null when the factory address is set but invalid", async () => {
    mockConfig.COLLABORATOR_FACTORY_ADDRESS = "0xnot-an-address";
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBeNull();
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBeNull();
    expect(mockReadContract).not.toHaveBeenCalled();
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
  });

  it("keeps a found proxy without reading again", async () => {
    mockReadContract.mockResolvedValue(PROXY);
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBe(PROXY);
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBe(PROXY);
    expect(mockReadContract).toHaveBeenCalledTimes(1);
  });

  it("keeps 'no proxy' for 30 seconds, then reads again", async () => {
    jest.useFakeTimers({ now: 1_000_000 });
    mockReadContract.mockResolvedValue(zeroAddress);
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBeNull();
    await getCollaboratorProxy(PORTAL);
    expect(mockReadContract).toHaveBeenCalledTimes(1);
    jest.setSystemTime(1_000_000 + 31_000);
    mockReadContract.mockResolvedValue(PROXY);
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBe(PROXY);
  });

  it("throws on a failed read and caches nothing", async () => {
    mockReadContract.mockRejectedValueOnce(new Error("rpc down"));
    await expect(getCollaboratorProxy(PORTAL)).rejects.toThrow("rpc down");
    mockReadContract.mockResolvedValue(PROXY);
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBe(PROXY);
  });

  it("keeps today's path for a day when the read fails on a Portal marked as seen without a proxy", async () => {
    jest.useFakeTimers({ now: 1_000_000 });
    mockReadContract.mockResolvedValue(zeroAddress);
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBeNull();
    markSeenWithoutProxy(PORTAL);
    jest.setSystemTime(1_000_000 + 31_000);
    mockReadContract.mockRejectedValue(new Error("rpc down"));
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBeNull();
    jest.setSystemTime(1_000_000 + 86_401_000);
    await expect(getCollaboratorProxy(PORTAL)).rejects.toThrow("rpc down");
  });
});

describe("seen-without-proxy marker", () => {
  it("is not written by a zero read alone", async () => {
    jest.useFakeTimers({ now: 1_000_000 });
    mockReadContract.mockResolvedValue(zeroAddress);
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBeNull();
    jest.setSystemTime(1_000_000 + 31_000);
    mockReadContract.mockRejectedValue(new Error("rpc down"));
    await expect(getCollaboratorProxy(PORTAL)).rejects.toThrow("rpc down");
  });

  it("is not written when the factory is unset", async () => {
    delete mockConfig.COLLABORATOR_FACTORY_ADDRESS;
    markSeenWithoutProxy(PORTAL);
    mockConfig.COLLABORATOR_FACTORY_ADDRESS = FACTORY;
    mockReadContract.mockRejectedValue(new Error("rpc down"));
    await expect(getCollaboratorProxy(PORTAL)).rejects.toThrow("rpc down");
  });

  it("is not written without a recent zero read", async () => {
    markSeenWithoutProxy(PORTAL);
    mockReadContract.mockRejectedValue(new Error("rpc down"));
    await expect(getCollaboratorProxy(PORTAL)).rejects.toThrow("rpc down");
  });

  it("is not extended by authentication that ran on the fallback", async () => {
    jest.useFakeTimers({ now: 1_000_000 });
    mockReadContract.mockResolvedValue(zeroAddress);
    await getCollaboratorProxy(PORTAL);
    markSeenWithoutProxy(PORTAL);
    mockReadContract.mockRejectedValue(new Error("rpc down"));
    jest.setSystemTime(1_000_000 + 40_000_000);
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBeNull();
    markSeenWithoutProxy(PORTAL);
    jest.setSystemTime(1_000_000 + 86_401_000);
    await expect(getCollaboratorProxy(PORTAL)).rejects.toThrow("rpc down");
  });

  it("is cleared when a proxy is found", async () => {
    jest.useFakeTimers({ now: 1_000_000 });
    mockReadContract.mockResolvedValue(zeroAddress);
    await getCollaboratorProxy(PORTAL);
    markSeenWithoutProxy(PORTAL);
    jest.setSystemTime(1_000_000 + 31_000);
    mockReadContract.mockResolvedValue(PROXY);
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBe(PROXY);
    cache.del(`collaboratorProxy:${PORTAL.toLowerCase()}`);
    mockReadContract.mockRejectedValue(new Error("rpc down"));
    await expect(getCollaboratorProxy(PORTAL)).rejects.toThrow("rpc down");
  });
});

describe("getCollaboratorProxy with fresh", () => {
  it("skips a cached 'no proxy' and finds a new proxy", async () => {
    mockReadContract.mockResolvedValue(zeroAddress);
    await expect(getCollaboratorProxy(PORTAL)).resolves.toBeNull();
    mockReadContract.mockResolvedValue(PROXY);
    await expect(getCollaboratorProxy(PORTAL, { fresh: true })).resolves.toBe(PROXY);
    expect(mockReadContract).toHaveBeenCalledTimes(2);
  });

  it("still falls back to the marker when the read fails", async () => {
    mockReadContract.mockResolvedValue(zeroAddress);
    await getCollaboratorProxy(PORTAL);
    markSeenWithoutProxy(PORTAL);
    mockReadContract.mockRejectedValue(new Error("rpc down"));
    await expect(getCollaboratorProxy(PORTAL, { fresh: true })).resolves.toBeNull();
  });

  it("still throws on a failed read for an unmarked Portal", async () => {
    mockReadContract.mockRejectedValue(new Error("rpc down"));
    await expect(getCollaboratorProxy(PORTAL, { fresh: true })).rejects.toThrow("rpc down");
  });
});

describe("resolveCollaboratorDid", () => {
  it("keeps an active answer for 60 seconds", async () => {
    jest.useFakeTimers({ now: 1_000_000 });
    mockReadContract.mockResolvedValue([MEMBER, zeroAddress, true]);
    await resolveCollaboratorDid(PROXY, DID);
    jest.setSystemTime(1_000_000 + 59_000);
    await resolveCollaboratorDid(PROXY, DID);
    expect(mockReadContract).toHaveBeenCalledTimes(1);
    jest.setSystemTime(1_000_000 + 61_000);
    await resolveCollaboratorDid(PROXY, DID);
    expect(mockReadContract).toHaveBeenCalledTimes(2);
  });

  it("keeps an inactive answer for 30 seconds", async () => {
    jest.useFakeTimers({ now: 1_000_000 });
    mockReadContract.mockResolvedValue([MEMBER, zeroAddress, false]);
    await resolveCollaboratorDid(PROXY, DID);
    jest.setSystemTime(1_000_000 + 31_000);
    await resolveCollaboratorDid(PROXY, DID);
    expect(mockReadContract).toHaveBeenCalledTimes(2);
  });

  it("reads again when asked for a fresh answer", async () => {
    mockReadContract.mockResolvedValue([MEMBER, zeroAddress, true]);
    await resolveCollaboratorDid(PROXY, DID);
    await resolveCollaboratorDid(PROXY, DID, { fresh: true });
    expect(mockReadContract).toHaveBeenCalledTimes(2);
  });
});

describe("holdsActiveDid", () => {
  it("matches a member's own DID to the member's key", () => {
    const holder = { member: MEMBER, agent: zeroAddress, active: true } as const;
    expect(holdsActiveDid(holder, MEMBER.toLowerCase())).toBe(true);
    expect(holdsActiveDid(holder, AGENT)).toBe(false);
  });

  it("matches an agent's DID to the agent's key only, never its member's", () => {
    const holder = { member: MEMBER, agent: AGENT, active: true } as const;
    expect(holdsActiveDid(holder, AGENT)).toBe(true);
    expect(holdsActiveDid(holder, MEMBER)).toBe(false);
  });

  it("refuses an inactive DID", () => {
    expect(holdsActiveDid({ member: MEMBER, agent: zeroAddress, active: false }, MEMBER)).toBe(false);
  });
});
