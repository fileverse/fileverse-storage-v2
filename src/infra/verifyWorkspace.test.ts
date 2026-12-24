jest.mock("../domain/contract", () => ({ getCollaboratorProxy: jest.fn() }));
jest.mock("./collaboratorAuth", () => {
  class ChainReadUnavailableError extends Error {}
  return { ChainReadUnavailableError, verifyCollaboratorInvoker: jest.fn() };
});
jest.mock("./logger", () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));

import { getAddress, Hex } from "viem";
import { getCollaboratorProxy } from "../domain/contract";
import { ChainReadUnavailableError, verifyCollaboratorInvoker } from "./collaboratorAuth";
import { verifyWorkspace } from "./verifyWorkspace";

const asMock = <T>(fn: T) => fn as unknown as jest.Mock;

const PORTAL: Hex = getAddress("0x1a592faf20dd976fcbb5fc829d504f2bfbe87e3b");
const OTHER: Hex = getAddress("0xbbb5fc829d504f2bfbe87e3b1a592faf20dd976f");
const PROXY: Hex = getAddress("0x0000000000000000000000000000000000000bb1");
const MEMBER_KEY: Hex = getAddress("0x0000000000000000000000000000000000000a11");
const OK = { ok: true, actualContractAddress: PORTAL };

const run = async (headers: Record<string, string>) => {
  const req = { headers } as any;
  const next = jest.fn();
  await verifyWorkspace(req, {} as any, next);
  return { req, next };
};

const v1 = (extra: Record<string, string> = {}) => ({
  contract: PORTAL,
  invoker: MEMBER_KEY,
  chain: "11155111",
  authorization: "Bearer t",
  ...extra,
});

beforeEach(() => {
  jest.resetAllMocks();
  asMock(getCollaboratorProxy).mockResolvedValue(PROXY);
  asMock(verifyCollaboratorInvoker).mockResolvedValue(OK);
});

describe("verifyWorkspace", () => {
  it("authenticates v1 headers for a Portal with a proxy", async () => {
    const { req, next } = await run(v1());
    expect(req.isAuthenticated).toBe(true);
    expect(req.contractAddress).toBe(PORTAL);
    expect(req.contractAddresses).toEqual([PORTAL]);
    expect(req.invokerAddress).toBe(MEMBER_KEY);
    expect(req.chainId).toBe("11155111");
    expect(next).toHaveBeenCalledTimes(1);
    expect(verifyCollaboratorInvoker).toHaveBeenCalledWith("t", { contractAddress: PORTAL, proxy: PROXY }, MEMBER_KEY);
    expect(getCollaboratorProxy).toHaveBeenCalledWith(PORTAL, { fresh: true });
  });

  it("reads v2 meta and the x-invoker-address header", async () => {
    const meta = [{ contractAddress: PORTAL, version: "v2" }];
    const { req, next } = await run({
      "x-contract-meta": Buffer.from(JSON.stringify(meta)).toString("base64"),
      "x-invoker-address": MEMBER_KEY,
      chain: "11155111",
      authorization: "Bearer t",
    });
    expect(req.contractMeta).toEqual(meta);
    expect(req.invokerAddress).toBe(MEMBER_KEY);
    expect(req.isAuthenticated).toBe(true);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("does not authenticate a Portal without a proxy", async () => {
    asMock(getCollaboratorProxy).mockResolvedValue(null);
    const { req, next } = await run(v1());
    expect(req.isAuthenticated).toBe(false);
    expect(req.authUnavailable).toBeUndefined();
    expect(verifyCollaboratorInvoker).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("does not authenticate two contracts and reads no chain", async () => {
    const { req } = await run(v1({ contract: `${PORTAL},${OTHER}` }));
    expect(req.isAuthenticated).toBe(false);
    expect(getCollaboratorProxy).not.toHaveBeenCalled();
  });

  it("marks the request unavailable, never authenticated, when the proxy read throws", async () => {
    asMock(getCollaboratorProxy).mockRejectedValue(new Error("rpc"));
    const { req, next } = await run(v1());
    expect(req.isAuthenticated).toBe(false);
    expect(req.authUnavailable).toBe(true);
    expect(verifyCollaboratorInvoker).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("marks the request unavailable, never authenticated, when the caller's read fails", async () => {
    asMock(verifyCollaboratorInvoker).mockRejectedValue(new ChainReadUnavailableError("rpc"));
    const { req, next } = await run(v1());
    expect(req.isAuthenticated).toBe(false);
    expect(req.authUnavailable).toBe(true);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("keeps a refused caller a refusal", async () => {
    asMock(verifyCollaboratorInvoker).mockResolvedValue({ ok: false, actualContractAddress: null });
    const { req } = await run(v1());
    expect(req.isAuthenticated).toBe(false);
    expect(req.authUnavailable).toBeUndefined();
  });

  it("refuses a malformed address without a chain read", async () => {
    const { req, next } = await run(v1({ invoker: "0xnot-an-address" }));
    expect(req.isAuthenticated).toBe(false);
    expect(req.authUnavailable).toBeUndefined();
    expect(getCollaboratorProxy).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("refuses a mis-checksummed address without a chain read", async () => {
    const flip = (c: string) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase());
    const at = PORTAL.slice(2).search(/[a-fA-F]/) + 2;
    const misChecksummed = PORTAL.slice(0, at) + flip(PORTAL[at]!) + PORTAL.slice(at + 1);
    const { req, next } = await run(v1({ contract: misChecksummed }));
    expect(req.isAuthenticated).toBe(false);
    expect(req.authUnavailable).toBeUndefined();
    expect(getCollaboratorProxy).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("does not authenticate without a token and reads no chain", async () => {
    const { authorization: _a, ...headers } = v1();
    const { req, next } = await run(headers);
    expect(req.isAuthenticated).toBe(false);
    expect(getCollaboratorProxy).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });
});
